import express from 'express';
import crypto from 'crypto';
import rateLimit, { ipKeyGenerator } from 'express-rate-limit';
import Device from '../models/Device.js';
import SoilReading from '../models/SoilReading.js';
import Field from '../models/Field.js';
import { protect } from '../middleware/authMiddleware.js';
import { validateSensorData, analyzeSoil, generateAlertsIfNeeded } from '../services/soilAnalysisService.js';

const router = express.Router();

// Default ESP32 send interval is 60s; mark OFFLINE after 3x interval (3 minutes)
const DEVICE_OFFLINE_THRESHOLD_MS = 3 * 60 * 1000;

const computeDeviceStatus = (device) => {
  if (!device || !device.lastSeen) return 'INACTIVE';
  const elapsed = Date.now() - new Date(device.lastSeen).getTime();
  return elapsed > DEVICE_OFFLINE_THRESHOLD_MS ? 'OFFLINE' : 'ONLINE';
};

const iotReadingsLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 120,
  keyGenerator: (req) => req.body?.deviceId || ipKeyGenerator(req.ip),
  message: { success: false, message: 'Too many readings from this device, please slow down' },
  standardHeaders: true,
  legacyHeaders: false,
});

const latestReadingLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 300,
  keyGenerator: (req) => req.user?._id?.toString() || ipKeyGenerator(req.ip),
  message: { success: false, message: 'Too many polling requests, please try again later' },
  standardHeaders: true,
  legacyHeaders: false,
});

const hashDeviceKey = (key) => {
  return crypto.createHash('sha256').update(String(key)).digest('hex');
};

const verifyDeviceKey = (providedKey, storedHash) => {
  if (!providedKey || typeof providedKey !== 'string' || !storedHash) {
    return false;
  }
  const providedHash = hashDeviceKey(providedKey);
  const a = Buffer.from(providedHash, 'utf8');
  const b = Buffer.from(storedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
};

// Register a new device
router.post('/devices/register', protect, async (req, res) => {
  try {
    const { deviceId, deviceKey, name } = req.body;
    if (!deviceId || !deviceKey || typeof deviceId !== 'string' || typeof deviceKey !== 'string') {
      return res.status(400).json({ success: false, message: 'deviceId and deviceKey are required' });
    }

    const existing = await Device.findOne({ deviceId });
    if (existing) {
      return res.status(400).json({ success: false, message: 'Device ID already registered' });
    }

    const device = new Device({
      deviceId,
      deviceKey: hashDeviceKey(deviceKey),
      user: req.user._id,
      name,
    });

    await device.save();
    const deviceResponse = device.toObject();
    delete deviceResponse.deviceKey;

    res.status(201).json({ success: true, device: deviceResponse });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to register device' });
  }
});

// Pair device to field
router.post('/devices/pair', protect, async (req, res) => {
  try {
    const { deviceId, fieldId } = req.body;
    if (!deviceId || !fieldId) {
      return res.status(400).json({ success: false, message: 'deviceId and fieldId are required' });
    }

    const device = await Device.findOne({ deviceId, user: req.user._id }).select('-deviceKey');
    if (!device) {
      return res.status(404).json({ success: false, message: 'Device not found' });
    }

    const field = await Field.findOne({ _id: fieldId, user: req.user._id });
    if (!field) {
      return res.status(404).json({ success: false, message: 'Field not found' });
    }

    device.field = field._id;
    device.status = 'ONLINE';
    await device.save();

    res.json({ success: true, message: 'Device paired successfully' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to pair device' });
  }
});

// Receive Telemetry from ESP32 (Device-key authenticated)
router.post('/readings', iotReadingsLimiter, async (req, res) => {
  try {
    const { deviceId, readings } = req.body;
    const deviceKey = req.headers['x-device-key'];

    const device = deviceId ? await Device.findOne({ deviceId }) : null;
    if (!device || !verifyDeviceKey(deviceKey, device.deviceKey)) {
      return res.status(401).json({ success: false, message: 'Unauthorized device' });
    }

    if (!readings || typeof readings !== 'object') {
      return res.status(400).json({ success: false, message: 'readings payload is required' });
    }

    if (!device.field) {
      return res.status(400).json({ success: false, message: 'Device not assigned to a field' });
    }

    const field = await Field.findById(device.field);
    if (!field) {
      return res.status(404).json({ success: false, message: 'Assigned field no longer exists' });
    }

    // Validate sensor bounds
    const dataQuality = validateSensorData(readings);

    // Save reading with server-side timestamp
    const soilReading = new SoilReading({
      user: device.user,
      field: device.field,
      device: device._id,
      timestamp: new Date(),
      soilMoisture: readings.soilMoisture,
      soilTemperature: readings.soilTemperature,
      ph: readings.ph,
      nitrogen: readings.nitrogen,
      phosphorus: readings.phosphorus,
      potassium: readings.potassium,
      ec: readings.ec,
      dataQuality,
      rawData: req.body
    });

    await soilReading.save();

    // Update Device status
    device.lastSeen = new Date();
    device.status = 'ONLINE';
    await device.save();

    if (dataQuality === 'VALID') {
      const cropName = field.currentCrop;

      let previousAnalysis = null;
      if (field.latestSoilStatus && field.latestSoilStatus.lastUpdated) {
        previousAnalysis = analyzeSoil(
          {
            soilMoisture: field.latestSoilStatus.moisture,
            soilTemperature: field.latestSoilStatus.temperature,
            ph: field.latestSoilStatus.ph,
            nitrogen: field.latestSoilStatus.nitrogen,
            phosphorus: field.latestSoilStatus.phosphorus,
            potassium: field.latestSoilStatus.potassium,
            ec: field.latestSoilStatus.ec,
          },
          cropName
        ).analysis;
      }

      const { analysis, healthScore, overallStatus } = analyzeSoil(readings, cropName);

      field.latestSoilStatus = {
        healthScore,
        lastUpdated: new Date(),
        moisture: readings.soilMoisture,
        temperature: readings.soilTemperature,
        ph: readings.ph,
        nitrogen: readings.nitrogen,
        phosphorus: readings.phosphorus,
        potassium: readings.potassium,
        ec: readings.ec,
        status: overallStatus
      };

      await field.save();

      // Trigger alerts if needed
      await generateAlertsIfNeeded(field._id, device.user, device._id, analysis, previousAnalysis);
    }

    res.status(201).json({ success: true, message: 'Data accepted' });
  } catch (error) {
    console.error('Error processing reading:', error);
    res.status(500).json({ success: false, message: 'Internal server error' });
  }
});

// Get latest reading for a field (Polling endpoint for dashboard)
router.get('/fields/:fieldId/latest', protect, latestReadingLimiter, async (req, res) => {
  try {
    const field = await Field.findOne({ _id: req.params.fieldId, user: req.user._id });
    if (!field) return res.status(404).json({ success: false, message: 'Field not found' });

    const device = await Device.findOne({ field: field._id, user: req.user._id }).select('-deviceKey');
    const deviceStatus = device ? computeDeviceStatus(device) : 'UNPAIRED';

    if (!field.latestSoilStatus?.lastUpdated) {
      return res.json({ success: true, data: null, deviceStatus });
    }

    const latestObj = field.latestSoilStatus.toObject();
    const { analysis } = analyzeSoil(
      {
        soilMoisture: latestObj.moisture,
        soilTemperature: latestObj.temperature,
        ph: latestObj.ph,
        nitrogen: latestObj.nitrogen,
        phosphorus: latestObj.phosphorus,
        potassium: latestObj.potassium,
        ec: latestObj.ec,
      },
      field.currentCrop
    );

    res.json({
      success: true,
      data: { ...latestObj, parameterAnalysis: analysis },
      deviceStatus,
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch latest reading' });
  }
});

// Get history
router.get('/fields/:fieldId/readings', protect, async (req, res) => {
  try {
    const field = await Field.findOne({ _id: req.params.fieldId, user: req.user._id });
    if (!field) return res.status(404).json({ success: false, message: 'Field not found' });

    const readings = await SoilReading.find({ field: field._id, user: req.user._id })
      .sort({ timestamp: -1 })
      .limit(100);

    res.json({ success: true, data: readings });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch readings' });
  }
});

// Get all devices for a user
router.get('/devices', protect, async (req, res) => {
  try {
    const devices = await Device.find({ user: req.user._id })
      .select('-deviceKey')
      .populate('field');
    const devicesWithStatus = devices.map((device) => ({
      ...device.toObject(),
      status: computeDeviceStatus(device),
    }));
    res.json({ success: true, data: devicesWithStatus });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch devices' });
  }
});

// Get all fields
router.get('/fields', protect, async (req, res) => {
  try {
    const fields = await Field.find({ user: req.user._id });
    res.json({ success: true, data: fields });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to fetch fields' });
  }
});

// Create a new field
router.post('/fields', protect, async (req, res) => {
  try {
    const { fieldName, area, soilType, currentCrop } = req.body;
    const field = new Field({
      user: req.user._id,
      fieldName,
      area,
      soilType,
      currentCrop
    });
    await field.save();
    res.status(201).json({ success: true, data: field });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to create field' });
  }
});

// Delete a field
router.delete('/fields/:id', protect, async (req, res) => {
  try {
    const field = await Field.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    if (!field) return res.status(404).json({ success: false, message: 'Field not found' });
    res.json({ success: true, message: 'Field deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to delete field' });
  }
});

// Delete a device
router.delete('/devices/:id', protect, async (req, res) => {
  try {
    const device = await Device.findOneAndDelete({ _id: req.params.id, user: req.user._id });
    if (!device) return res.status(404).json({ success: false, message: 'Device not found' });
    res.json({ success: true, message: 'Device deleted' });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Failed to delete device' });
  }
});

export default router;

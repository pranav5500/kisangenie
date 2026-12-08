import { getCropRequirements } from '../utils/cropRequirements.js';
import Alert from '../models/Alert.js';

const isFiniteNumber = (val) => typeof val === 'number' && Number.isFinite(val);

export const validateSensorData = (readings) => {
  if (!readings || typeof readings !== 'object') {
    return 'SUSPICIOUS';
  }

  const validators = {
    soilMoisture: (v) => isFiniteNumber(v) && v >= 0 && v <= 100,
    soilTemperature: (v) => isFiniteNumber(v) && v >= -10 && v <= 70,
    ph: (v) => isFiniteNumber(v) && v >= 0 && v <= 14,
    nitrogen: (v) => isFiniteNumber(v) && v >= 0 && v < 1000,
    phosphorus: (v) => isFiniteNumber(v) && v >= 0 && v < 1000,
    potassium: (v) => isFiniteNumber(v) && v >= 0 && v < 1000,
    ec: (v) => isFiniteNumber(v) && v >= 0 && v < 10,
  };

  let presentCount = 0;
  for (const [key, checkFn] of Object.entries(validators)) {
    const val = readings[key];
    if (val !== undefined && val !== null) {
      presentCount += 1;
      if (!checkFn(val)) {
        return 'SUSPICIOUS';
      }
    }
  }

  return presentCount > 0 ? 'VALID' : 'SUSPICIOUS';
};

const evaluateParameter = (value, range) => {
  const span = range.max - range.min;
  if (value < range.min) {
    const distance = range.min - value;
    const severity = span > 0 && distance > span * 0.5 ? 'CRITICAL' : 'WARNING';
    return { status: 'LOW', severity, distance, span };
  }
  if (value > range.max) {
    const distance = value - range.max;
    const severity = span > 0 && distance > span * 0.5 ? 'CRITICAL' : 'WARNING';
    return { status: 'HIGH', severity, distance, span };
  }
  return { status: 'GOOD', severity: 'INFO', distance: 0, span };
};

// Health score formula (0-100):
// - Starts at 100.
// - Each out-of-range parameter incurs a base deduction of 15 points (default behaviour),
//   weighted upward by how far the value lies outside [min, max] relative to the range span:
//     deduction = min(25, round(15 * (1 + distance / span)))
//   where distance = max(0, min - value, value - max) and span = max - min.
// - Per-parameter deduction is capped at 25 points; total score is clamped to [0, 100].
const BASE_PARAM_DEDUCTION = 15;
const MAX_PARAM_DEDUCTION = 25;

const calculateParameterDeduction = (param) => {
  if (param.status === 'GOOD') return 0;
  if (!param.span || param.span <= 0) return BASE_PARAM_DEDUCTION;
  const weighted = Math.round(BASE_PARAM_DEDUCTION * (1 + param.distance / param.span));
  return Math.min(MAX_PARAM_DEDUCTION, Math.max(BASE_PARAM_DEDUCTION, weighted));
};

export const analyzeSoil = (readings, cropName) => {
  const requirements = getCropRequirements(cropName);
  const safeReadings = readings || {};

  const parameterMap = [
    ['moisture', safeReadings.soilMoisture, requirements.moistureRange],
    ['temperature', safeReadings.soilTemperature, requirements.temperatureRange],
    ['ph', safeReadings.ph, requirements.phRange],
    ['nitrogen', safeReadings.nitrogen, requirements.nitrogenRange],
    ['phosphorus', safeReadings.phosphorus, requirements.phosphorusRange],
    ['potassium', safeReadings.potassium, requirements.potassiumRange],
    ['ec', safeReadings.ec, requirements.ecRange],
  ];

  const analysis = {};
  let deductions = 0;

  for (const [key, value, range] of parameterMap) {
    if (isFiniteNumber(value)) {
      const evaluated = evaluateParameter(value, range);
      analysis[key] = {
        value,
        status: evaluated.status,
        severity: evaluated.severity,
      };
      deductions += calculateParameterDeduction(evaluated);
    }
  }

  const healthScore = Math.max(0, 100 - deductions);

  let overallStatus = 'GOOD';
  if (healthScore < 50) overallStatus = 'CRITICAL';
  else if (healthScore < 80) overallStatus = 'WARNING';

  return { analysis, healthScore, overallStatus };
};

export const generateAlertsIfNeeded = async (fieldId, userId, deviceId, currentAnalysis, previousAnalysis) => {
  const parametersToCheck = ['moisture', 'temperature', 'ph', 'nitrogen', 'phosphorus', 'potassium', 'ec'];

  for (const param of parametersToCheck) {
    const current = currentAnalysis?.[param];
    const previous = previousAnalysis?.[param];

    if (!current || current.status === 'GOOD') continue;

    // Alert on first valid reading if bad, or when parameter degrades from GOOD (or flips LOW <-> HIGH)
    const shouldAlert = !previous || previous.status === 'GOOD' || previous.status !== current.status;
    if (shouldAlert) {
      const type = current.status === 'HIGH' ? 'EXCESS' : 'DEFICIENCY';
      await Alert.create({
        user: userId,
        field: fieldId,
        device: deviceId,
        type,
        severity: current.severity,
        message: `${param.charAt(0).toUpperCase() + param.slice(1)} is currently ${current.status}.`,
        parameter: param
      });
    }
  }
};

import { describe, it, mock, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import Alert from '../models/Alert.js';
import {
  validateSensorData,
  analyzeSoil,
  generateAlertsIfNeeded,
} from '../services/soilAnalysisService.js';

describe('validateSensorData', () => {
  it('returns VALID when all sensor values are within physical limits', () => {
    const result = validateSensorData({
      soilMoisture: 65,
      soilTemperature: 24.5,
      ph: 6.4,
      nitrogen: 45,
      phosphorus: 50,
      potassium: 35,
      ec: 1.1,
    });
    assert.equal(result, 'VALID');
  });

  it('returns VALID for partial sensor readings when present fields are within bounds', () => {
    const result = validateSensorData({
      soilMoisture: 55,
      nitrogen: 40,
      phosphorus: 30,
      potassium: 35,
    });
    assert.equal(result, 'VALID');
  });

  it('returns SUSPICIOUS when soilTemperature is out of physical bounds (-10 to 70 °C)', () => {
    assert.equal(validateSensorData({ soilTemperature: -15 }), 'SUSPICIOUS');
    assert.equal(validateSensorData({ soilTemperature: 75 }), 'SUSPICIOUS');
    assert.equal(validateSensorData({ soilTemperature: -10 }), 'VALID');
    assert.equal(validateSensorData({ soilTemperature: 70 }), 'VALID');
  });

  it('returns SUSPICIOUS when moisture, pH, NPK, or EC is out of bounds or empty', () => {
    assert.equal(validateSensorData({ soilMoisture: 105 }), 'SUSPICIOUS');
    assert.equal(validateSensorData({ ph: 15 }), 'SUSPICIOUS');
    assert.equal(validateSensorData({ nitrogen: 1000 }), 'SUSPICIOUS');
    assert.equal(validateSensorData({ ec: 10 }), 'SUSPICIOUS');
    assert.equal(validateSensorData({}), 'SUSPICIOUS');
    assert.equal(validateSensorData(null), 'SUSPICIOUS');
  });
});

describe('analyzeSoil', () => {
  it('returns score 100 and GOOD overallStatus when all Tomato parameters are in range', () => {
    const result = analyzeSoil(
      {
        soilMoisture: 70,
        soilTemperature: 24,
        ph: 6.4,
        nitrogen: 40,
        phosphorus: 50,
        potassium: 35,
        ec: 1.0,
      },
      'Tomato'
    );

    assert.equal(result.healthScore, 100);
    assert.equal(result.overallStatus, 'GOOD');
    assert.equal(result.analysis.moisture.status, 'GOOD');
    assert.equal(result.analysis.temperature.status, 'GOOD');
  });

  it('weights deductions by distance from range and caps per-parameter deduction at 25', () => {
    // Tomato moistureRange is 60..80 (span = 20)
    // Mildly low: 59 (distance = 1 -> round(15 * 1.05) = 16 -> WARNING)
    const mild = analyzeSoil({ soilMoisture: 59 }, 'Tomato');
    assert.equal(mild.analysis.moisture.status, 'LOW');
    assert.equal(mild.analysis.moisture.severity, 'WARNING');
    assert.equal(mild.healthScore, 84);

    // Far below: 20 (distance = 40 -> > 0.5*span -> CRITICAL; capped at 25 deduction)
    const severe = analyzeSoil({ soilMoisture: 20 }, 'Tomato');
    assert.equal(severe.analysis.moisture.status, 'LOW');
    assert.equal(severe.analysis.moisture.severity, 'CRITICAL');
    assert.equal(severe.healthScore, 75);
  });

  it('evaluates only present parameters on partial readings', () => {
    const result = analyzeSoil({ soilMoisture: 70, nitrogen: 40 }, 'Tomato');
    assert.ok(result.analysis.moisture);
    assert.ok(result.analysis.nitrogen);
    assert.equal(result.analysis.ph, undefined);
    assert.equal(result.analysis.temperature, undefined);
    assert.equal(result.healthScore, 100);
  });
});

describe('generateAlertsIfNeeded', () => {
  afterEach(() => {
    mock.restoreAll();
  });

  it('creates alerts on first valid reading when parameters are bad, including temperature and EC', async () => {
    const created = [];
    mock.method(Alert, 'create', async (doc) => {
      created.push(doc);
      return doc;
    });

    const { analysis } = analyzeSoil(
      {
        soilMoisture: 40,      // LOW -> DEFICIENCY, CRITICAL
        soilTemperature: 35,   // HIGH -> EXCESS, CRITICAL
        ph: 6.4,               // GOOD
        nitrogen: 40,          // GOOD
        phosphorus: 50,        // GOOD
        potassium: 35,         // GOOD
        ec: 2.5,               // HIGH -> EXCESS, CRITICAL
      },
      'Tomato'
    );

    await generateAlertsIfNeeded('field1', 'user1', 'dev1', analysis, null);

    assert.equal(created.length, 3);
    const byParam = Object.fromEntries(created.map((a) => [a.parameter, a]));
    assert.equal(byParam.moisture.type, 'DEFICIENCY');
    assert.equal(byParam.moisture.severity, 'CRITICAL');
    assert.equal(byParam.temperature.type, 'EXCESS');
    assert.equal(byParam.ec.type, 'EXCESS');
  });

  it('does not create duplicate alerts while a parameter stays bad, and alerts when GOOD degrades', async () => {
    const created = [];
    mock.method(Alert, 'create', async (doc) => {
      created.push(doc);
      return doc;
    });

    const prev = analyzeSoil(
      {
        soilMoisture: 55, // LOW (already bad)
        ph: 6.4,          // GOOD
      },
      'Tomato'
    ).analysis;

    const curr = analyzeSoil(
      {
        soilMoisture: 52, // Still LOW
        ph: 7.5,          // Degraded GOOD -> HIGH
      },
      'Tomato'
    ).analysis;

    await generateAlertsIfNeeded('field1', 'user1', 'dev1', curr, prev);

    assert.equal(created.length, 1);
    assert.equal(created[0].parameter, 'ph');
    assert.equal(created[0].type, 'EXCESS');
  });
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  applyManualTelemetryOverride,
  applySimulationAction,
  calculateCropFinancials,
  calculateDeviceUptimePercent,
  calculateSolarEnergyMetrics,
  generateCsvReport,
  validatePasswordStrength,
} from './simulationRules';
import type { SimulationState } from './types';

const baseSimState: SimulationState = {
  deviceId: 1,
  pirStatus: 'ready',
  ledStatus: 'OFF',
  buzzerStatus: 'OFF',
  chargingStatus: 'charging',
  batteryPercentage: 84,
  batteryVoltage: 12.7,
  solarVoltage: 18.2,
  solarCurrentMa: 510,
  dailyDetections: 2,
  lastDetectionAt: null,
  updatedAt: '2026-12-12T08:00:00.000Z',
  isSimulated: true,
};

test('validatePasswordStrength enforces complexity rules', () => {
  assert.equal(validatePasswordStrength('weak').valid, false);
  assert.equal(validatePasswordStrength('alllowercase1').valid, false);
  assert.equal(validatePasswordStrength('NoNumbersHere').valid, false);
  assert.equal(validatePasswordStrength('Farmer@123').valid, true);
});

test('detect_motion activates PIR, LED, buzzer, increments dailyDetections, and logs alert', () => {
  const res = applySimulationAction(
    'online',
    baseSimState,
    'detect_motion',
    'SG-North-01',
    '2026-12-12T09:00:00.000Z'
  );
  assert.equal(res.ok, true);
  assert.equal(res.nextState.pirStatus, 'motion_detected');
  assert.equal(res.nextState.ledStatus, 'ON');
  assert.equal(res.nextState.buzzerStatus, 'ON');
  assert.equal(res.nextState.dailyDetections, 3);
  assert.equal(res.motionEvent?.eventType, 'motion_detected');
  assert.equal(res.alert?.alertType, 'Motion Detected');
});

test('detect_motion is blocked when device is offline or in sensor_error', () => {
  const offlineRes = applySimulationAction(
    'offline',
    baseSimState,
    'detect_motion',
    'SG-North-01',
    '2026-12-12T09:00:00.000Z'
  );
  assert.equal(offlineRes.ok, false);

  const errorRes = applySimulationAction(
    'sensor_error',
    baseSimState,
    'detect_motion',
    'SG-North-01',
    '2026-12-12T09:00:00.000Z'
  );
  assert.equal(errorRes.ok, false);
});

test('no_motion turns LED and buzzer OFF', () => {
  const activeState: SimulationState = {
    ...baseSimState,
    pirStatus: 'motion_detected',
    ledStatus: 'ON',
    buzzerStatus: 'ON',
  };
  const res = applySimulationAction(
    'online',
    activeState,
    'no_motion',
    'SG-North-01',
    '2026-12-12T09:01:00.000Z'
  );
  assert.equal(res.ok, true);
  assert.equal(res.nextState.pirStatus, 'no_motion');
  assert.equal(res.nextState.ledStatus, 'OFF');
  assert.equal(res.nextState.buzzerStatus, 'OFF');
});

test('low_battery and solar_charging update voltage, charging status, and logs', () => {
  const lowRes = applySimulationAction(
    'online',
    baseSimState,
    'low_battery',
    'SG-North-01',
    '2026-12-12T09:02:00.000Z'
  );
  assert.equal(lowRes.ok, true);
  assert.equal(lowRes.nextDeviceStatus, 'low_battery');
  assert.ok(lowRes.nextState.batteryPercentage <= 18);
  assert.equal(lowRes.alert?.alertType, 'Low Battery');
  assert.equal(lowRes.logBattery, true);

  const chargeRes = applySimulationAction(
    lowRes.nextDeviceStatus,
    lowRes.nextState,
    'solar_charging',
    'SG-North-01',
    '2026-12-12T09:03:00.000Z'
  );
  assert.equal(chargeRes.ok, true);
  assert.ok(chargeRes.nextState.batteryPercentage > lowRes.nextState.batteryPercentage);
  assert.equal(chargeRes.nextState.chargingStatus, 'charging');
  assert.equal(chargeRes.logBattery, true);
});

test('disconnect, reconnect, sensor_error, and reset transitions work accurately', () => {
  const disc = applySimulationAction('online', baseSimState, 'disconnect', 'SG-North-01', '2026-12-12T09:04:00.000Z');
  assert.equal(disc.nextDeviceStatus, 'offline');
  assert.equal(disc.nextState.pirStatus, 'offline');
  assert.equal(disc.alert?.alertType, 'Device Offline');

  const recon = applySimulationAction('offline', disc.nextState, 'reconnect', 'SG-North-01', '2026-12-12T09:05:00.000Z');
  assert.equal(recon.nextDeviceStatus, 'online');
  assert.equal(recon.nextState.pirStatus, 'ready');
  assert.equal(recon.alert?.alertType, 'Device Reconnected');

  const err = applySimulationAction('online', recon.nextState, 'sensor_error', 'SG-North-01', '2026-12-12T09:06:00.000Z');
  assert.equal(err.nextDeviceStatus, 'sensor_error');
  assert.equal(err.nextState.pirStatus, 'sensor_error');
  assert.equal(err.alert?.alertType, 'Sensor Error');

  const reset = applySimulationAction('sensor_error', err.nextState, 'reset', 'SG-North-01', '2026-12-12T09:07:00.000Z');
  assert.equal(reset.nextDeviceStatus, 'online');
  assert.equal(reset.nextState.batteryPercentage, 86);
  assert.equal(reset.nextState.dailyDetections, 0);
});

test('calculateDeviceUptimePercent and generateCsvReport produce deterministic outputs', () => {
  assert.equal(calculateDeviceUptimePercent('online', 0, 10), 100);
  assert.ok(calculateDeviceUptimePercent('offline', 2, 10) < 90);

  const csv = generateCsvReport(['Farm', 'Notes'], [['Green Valley, East', 'Line "1"']]);
  assert.equal(csv, 'Farm,Notes\r\n"Green Valley, East","Line ""1"""');
});

test('applyManualTelemetryOverride clamps values and updates device/LED/buzzer states', () => {
  const res = applyManualTelemetryOverride(
    'online',
    baseSimState,
    {
      pirStatus: 'motion_detected',
      ledStatus: 'ON',
      buzzerStatus: 'ON',
      batteryPercentage: 15,
      solarVoltage: 19.5,
      note: 'Manual patrol test',
    },
    'Manual Node A',
    '2026-12-12T10:00:00.000Z'
  );
  assert.equal(res.ok, true);
  assert.equal(res.nextDeviceStatus, 'low_battery');
  assert.equal(res.nextState.batteryPercentage, 15);
  assert.equal(res.nextState.solarVoltage, 19.5);
  assert.equal(res.nextState.ledStatus, 'ON');
  assert.equal(res.nextState.buzzerStatus, 'ON');
  assert.equal(res.nextState.dailyDetections, 3);
  assert.equal(res.alert?.alertType, 'Low Battery');
  assert.equal(res.logBattery, true);
});

test('calculateSolarEnergyMetrics computes solar power, daily yield, autonomy, and health', () => {
  const nominal = calculateSolarEnergyMetrics(18.0, 500, 80);
  assert.equal(nominal.solarPowerWatts, 9);
  assert.equal(nominal.estimatedDailyYieldWh, 46.8);
  assert.ok(nominal.batteryAutonomyHours > 30);
  assert.equal(nominal.controllerHealth, 'Nominal');

  const low = calculateSolarEnergyMetrics(11.5, 40, 15);
  assert.equal(low.controllerHealth, 'Under-Voltage Protection');
});

test('calculateCropFinancials calculates revenue, net profit, break-even, and protected value', () => {
  const fin = calculateCropFinancials({
    areaAcres: 4,
    yieldQuintals: 40,
    inputCostInr: 60000,
    sellPricePerQuintalInr: 3500,
    lossPreventedPercent: 18,
  });
  assert.equal(fin.totalRevenueInr, 140000);
  assert.equal(fin.netProfitInr, 80000);
  assert.equal(fin.profitMarginPercent, 57.1);
  assert.equal(fin.breakEvenPricePerQuintalInr, 1500);
  assert.equal(fin.profitPerAcreInr, 20000);
  assert.equal(fin.protectedValueInr, 25200);
});

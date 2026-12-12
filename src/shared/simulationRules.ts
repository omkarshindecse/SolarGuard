import type {
  AlertSeverity,
  AlertType,
  ChargingStatus,
  DeviceStatus,
  ManualOverrideInput,
  SimulationAction,
  SimulationState,
} from './types.ts';

export interface PasswordValidationResult {
  valid: boolean;
  errors: string[];
}

export function validatePasswordStrength(password: string): PasswordValidationResult {
  const errors: string[] = [];
  if (password.length < 8) {
    errors.push('Password must be at least 8 characters long.');
  }
  if (!/[A-Z]/.test(password)) {
    errors.push('Password must contain at least one uppercase letter.');
  }
  if (!/[a-z]/.test(password)) {
    errors.push('Password must contain at least one lowercase letter.');
  }
  if (!/[0-9]/.test(password)) {
    errors.push('Password must contain at least one number.');
  }
  return { valid: errors.length === 0, errors };
}

export interface SimulationTransitionResult {
  ok: boolean;
  error?: string;
  nextDeviceStatus: DeviceStatus;
  nextState: SimulationState;
  motionEvent?: {
    eventType: 'motion_detected' | 'no_motion' | 'sensor_error' | 'system_reset';
    description: string;
    ledTriggered: boolean;
    buzzerTriggered: boolean;
    status: 'active' | 'cleared' | 'attention';
  };
  alert?: {
    alertType: AlertType;
    severity: AlertSeverity;
    description: string;
  };
  logBattery: boolean;
}

export function applySimulationAction(
  currentStatus: DeviceStatus,
  currentState: SimulationState,
  action: SimulationAction,
  deviceName: string,
  nowIso: string,
  lowBatteryThreshold = 20
): SimulationTransitionResult {
  const baseState: SimulationState = { ...currentState, updatedAt: nowIso, isSimulated: true };

  switch (action) {
    case 'detect_motion': {
      if (currentStatus === 'offline') {
        return {
          ok: false,
          error: 'Cannot detect motion while device is offline. Reconnect the device first.',
          nextDeviceStatus: currentStatus,
          nextState: baseState,
          logBattery: false,
        };
      }
      if (currentStatus === 'sensor_error') {
        return {
          ok: false,
          error: 'Cannot detect motion while PIR sensor is in error state. Reset or clear error first.',
          nextDeviceStatus: currentStatus,
          nextState: baseState,
          logBattery: false,
        };
      }
      const nextState: SimulationState = {
        ...baseState,
        pirStatus: 'motion_detected',
        ledStatus: 'ON',
        buzzerStatus: 'ON',
        dailyDetections: currentState.dailyDetections + 1,
        lastDetectionAt: nowIso,
      };
      return {
        ok: true,
        nextDeviceStatus: currentState.batteryPercentage <= lowBatteryThreshold ? 'low_battery' : 'online',
        nextState,
        motionEvent: {
          eventType: 'motion_detected',
          description: `Simulated PIR motion detected near ${deviceName}; flashing LED and buzzer activated.`,
          ledTriggered: true,
          buzzerTriggered: true,
          status: 'active',
        },
        alert: {
          alertType: 'Motion Detected',
          severity: 'warning',
          description: `Simulated movement detected by ${deviceName}. Flashing LED and buzzer warning engaged.`,
        },
        logBattery: false,
      };
    }

    case 'no_motion': {
      if (currentStatus === 'offline') {
        return {
          ok: false,
          error: 'Device is offline. Reconnect before clearing motion.',
          nextDeviceStatus: currentStatus,
          nextState: baseState,
          logBattery: false,
        };
      }
      const nextStatus: DeviceStatus =
        currentState.batteryPercentage <= lowBatteryThreshold ? 'low_battery' : 'online';
      const nextState: SimulationState = {
        ...baseState,
        pirStatus: 'no_motion',
        ledStatus: 'OFF',
        buzzerStatus: 'OFF',
      };
      return {
        ok: true,
        nextDeviceStatus: nextStatus,
        nextState,
        motionEvent: {
          eventType: 'no_motion',
          description: `Area clear at ${deviceName}; simulated LED and buzzer returned to standby OFF.`,
          ledTriggered: false,
          buzzerTriggered: false,
          status: 'cleared',
        },
        logBattery: false,
      };
    }

    case 'low_battery': {
      const loweredPct = Math.max(8, Math.min(18, currentState.batteryPercentage - 35));
      const loweredVoltage = Number((11.0 + (loweredPct / 100) * 1.8).toFixed(2));
      const nextState: SimulationState = {
        ...baseState,
        batteryPercentage: loweredPct,
        batteryVoltage: loweredVoltage,
        solarVoltage: 4.2,
        solarCurrentMa: 0,
        chargingStatus: 'low_battery',
      };
      return {
        ok: true,
        nextDeviceStatus: currentStatus === 'offline' ? 'offline' : 'low_battery',
        nextState,
        alert: {
          alertType: 'Low Battery',
          severity: 'critical',
          description: `Simulated battery dropped to ${loweredPct}% (${loweredVoltage}V) on ${deviceName}. Solar recharge needed.`,
        },
        logBattery: true,
      };
    }

    case 'solar_charging': {
      const chargedPct = Math.min(100, currentState.batteryPercentage + 16);
      const chargedVoltage = Number((11.6 + (chargedPct / 100) * 1.4).toFixed(2));
      const nextState: SimulationState = {
        ...baseState,
        batteryPercentage: chargedPct,
        batteryVoltage: chargedVoltage,
        solarVoltage: 18.4,
        solarCurrentMa: 640,
        chargingStatus: 'charging',
      };
      const restoredStatus: DeviceStatus =
        currentStatus === 'offline'
          ? 'offline'
          : currentStatus === 'sensor_error'
            ? 'sensor_error'
            : chargedPct <= lowBatteryThreshold
              ? 'low_battery'
              : 'online';
      return {
        ok: true,
        nextDeviceStatus: restoredStatus,
        nextState,
        alert:
          chargedPct >= 95
            ? {
                alertType: 'Solar Charging Status',
                severity: 'info',
                description: `Simulated solar charging raised ${deviceName} battery to ${chargedPct}% (18.4V solar input).`,
              }
            : undefined,
        logBattery: true,
      };
    }

    case 'disconnect': {
      const nextState: SimulationState = {
        ...baseState,
        pirStatus: 'offline',
        ledStatus: 'OFF',
        buzzerStatus: 'OFF',
        chargingStatus: 'not_charging',
        solarCurrentMa: 0,
      };
      return {
        ok: true,
        nextDeviceStatus: 'offline',
        nextState,
        alert: {
          alertType: 'Device Offline',
          severity: 'critical',
          description: `Simulated connection lost with ${deviceName}. Last known battery was ${currentState.batteryPercentage}%.`,
        },
        logBattery: false,
      };
    }

    case 'reconnect': {
      const nextStatus: DeviceStatus =
        currentState.batteryPercentage <= lowBatteryThreshold ? 'low_battery' : 'online';
      const nextState: SimulationState = {
        ...baseState,
        pirStatus: 'ready',
        chargingStatus:
          currentState.batteryPercentage <= lowBatteryThreshold ? 'low_battery' : 'charging',
        solarVoltage: 18.1,
        solarCurrentMa: 520,
      };
      return {
        ok: true,
        nextDeviceStatus: nextStatus,
        nextState,
        alert: {
          alertType: 'Device Reconnected',
          severity: 'info',
          description: `${deviceName} simulated link restored. PIR sensor ready.`,
        },
        logBattery: false,
      };
    }

    case 'sensor_error': {
      const nextState: SimulationState = {
        ...baseState,
        pirStatus: 'sensor_error',
        ledStatus: 'OFF',
        buzzerStatus: 'OFF',
      };
      return {
        ok: true,
        nextDeviceStatus: 'sensor_error',
        nextState,
        motionEvent: {
          eventType: 'sensor_error',
          description: `Simulated PIR sensor signal fault on ${deviceName}; maintenance inspection flagged.`,
          ledTriggered: false,
          buzzerTriggered: false,
          status: 'attention',
        },
        alert: {
          alertType: 'Sensor Error',
          severity: 'critical',
          description: `Simulated PIR motion sensor error detected on ${deviceName}. Inspection required.`,
        },
        logBattery: false,
      };
    }

    case 'reset': {
      const nextState: SimulationState = {
        deviceId: currentState.deviceId,
        pirStatus: 'ready',
        ledStatus: 'OFF',
        buzzerStatus: 'OFF',
        chargingStatus: 'charging',
        batteryPercentage: 86,
        batteryVoltage: 12.8,
        solarVoltage: 18.2,
        solarCurrentMa: 540,
        dailyDetections: 0,
        lastDetectionAt: null,
        updatedAt: nowIso,
        isSimulated: true,
      };
      return {
        ok: true,
        nextDeviceStatus: 'online',
        nextState,
        motionEvent: {
          eventType: 'system_reset',
          description: `Simulation state restored to calibrated demo defaults for ${deviceName}.`,
          ledTriggered: false,
          buzzerTriggered: false,
          status: 'cleared',
        },
        logBattery: true,
      };
    }
  }
}

export function calculateDeviceUptimePercent(
  status: DeviceStatus,
  offlineOrErrorEventsCount: number,
  totalEventsCount: number
): number {
  if (totalEventsCount <= 0) {
    return status === 'offline' ? 75 : status === 'sensor_error' ? 85 : 99.2;
  }
  const penalty = (offlineOrErrorEventsCount / Math.max(1, totalEventsCount)) * 28;
  const currentPenalty = status === 'offline' ? 15 : status === 'sensor_error' ? 8 : 0;
  return Number(Math.max(40, Math.min(100, 100 - penalty - currentPenalty)).toFixed(1));
}

export function escapeCsvCell(value: string | number | boolean | null | undefined): string {
  const str = value === null || value === undefined ? '' : String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function generateCsvReport(headers: string[], rows: (string | number | boolean | null | undefined)[][]): string {
  const lines = [headers.map(escapeCsvCell).join(',')];
  for (const row of rows) {
    lines.push(row.map(escapeCsvCell).join(','));
  }
  return lines.join('\r\n');
}

export function applyManualTelemetryOverride(
  currentStatus: DeviceStatus,
  currentState: SimulationState,
  input: ManualOverrideInput,
  deviceName: string,
  nowIso: string,
  lowBatteryThreshold = 20
): SimulationTransitionResult {
  const pct =
    input.batteryPercentage !== undefined && Number.isFinite(input.batteryPercentage)
      ? Math.round(Math.max(0, Math.min(100, input.batteryPercentage)))
      : currentState.batteryPercentage;
  const solarV =
    input.solarVoltage !== undefined && Number.isFinite(input.solarVoltage)
      ? Number(Math.max(0, Math.min(25, input.solarVoltage)).toFixed(1))
      : currentState.solarVoltage;
  const solarMa =
    input.solarCurrentMa !== undefined && Number.isFinite(input.solarCurrentMa)
      ? Math.round(Math.max(0, Math.min(1500, input.solarCurrentMa)))
      : Math.round(solarV >= 14 ? Math.min(900, (solarV - 10) * 68) : solarV * 12);

  const batteryVoltage = Number((11.0 + (pct / 100) * 1.95).toFixed(2));
  const pirStatus = input.pirStatus ?? currentState.pirStatus;
  const ledStatus = input.ledStatus ?? currentState.ledStatus;
  const buzzerStatus = input.buzzerStatus ?? currentState.buzzerStatus;
  const chargingStatus: ChargingStatus =
    input.chargingStatus ??
    (pct <= lowBatteryThreshold ? 'low_battery' : solarV >= 13.5 ? 'charging' : 'not_charging');

  let nextDeviceStatus: DeviceStatus = currentStatus;
  if (pirStatus === 'offline') {
    nextDeviceStatus = 'offline';
  } else if (pirStatus === 'sensor_error') {
    nextDeviceStatus = 'sensor_error';
  } else if (pct <= lowBatteryThreshold) {
    nextDeviceStatus = 'low_battery';
  } else {
    nextDeviceStatus = 'online';
  }

  const triggeredDeterrent =
    pirStatus === 'motion_detected' || ledStatus === 'ON' || buzzerStatus === 'ON';

  const nextState: SimulationState = {
    ...currentState,
    pirStatus,
    ledStatus: pirStatus === 'offline' || pirStatus === 'sensor_error' ? 'OFF' : ledStatus,
    buzzerStatus: pirStatus === 'offline' || pirStatus === 'sensor_error' ? 'OFF' : buzzerStatus,
    chargingStatus,
    batteryPercentage: pct,
    batteryVoltage,
    solarVoltage: solarV,
    solarCurrentMa: solarMa,
    dailyDetections:
      pirStatus === 'motion_detected' && currentState.pirStatus !== 'motion_detected'
        ? currentState.dailyDetections + 1
        : currentState.dailyDetections,
    lastDetectionAt:
      pirStatus === 'motion_detected' ? nowIso : currentState.lastDetectionAt,
    updatedAt: nowIso,
    isSimulated: true,
  };

  const noteSuffix = input.note ? ` Note: ${input.note}` : '';
  const eventType =
    pirStatus === 'sensor_error'
      ? 'sensor_error'
      : pirStatus === 'motion_detected' || (ledStatus === 'ON' && buzzerStatus === 'ON')
        ? 'motion_detected'
        : 'no_motion';

  return {
    ok: true,
    nextDeviceStatus,
    nextState,
    motionEvent: {
      eventType,
      description: `Manual override on ${deviceName} — PIR: ${pirStatus.replace('_', ' ')}, LED: ${nextState.ledStatus}, Buzzer: ${nextState.buzzerStatus}, Bat: ${pct}% (${solarV}V PV).${noteSuffix}`,
      ledTriggered: nextState.ledStatus === 'ON',
      buzzerTriggered: nextState.buzzerStatus === 'ON',
      status:
        pirStatus === 'sensor_error'
          ? 'attention'
          : triggeredDeterrent
            ? 'active'
            : 'cleared',
    },
    alert:
      nextDeviceStatus === 'low_battery'
        ? {
            alertType: 'Low Battery',
            severity: 'critical',
            description: `Manual telemetry check: ${deviceName} battery at ${pct}% (${batteryVoltage}V).`,
          }
        : pirStatus === 'motion_detected'
          ? {
              alertType: 'Motion Detected',
              severity: 'warning',
              description: `Manual motion/warning trigger applied to ${deviceName}.${noteSuffix}`,
            }
          : undefined,
    logBattery: true,
  };
}

export interface SolarEnergyMetrics {
  solarPowerWatts: number;
  estimatedDailyYieldWh: number;
  batteryAutonomyHours: number;
  controllerHealth: 'Nominal' | 'Low Input' | 'Under-Voltage Protection';
}

export function calculateSolarEnergyMetrics(
  solarVoltage: number,
  solarCurrentMa: number,
  batteryPercentage: number,
  batteryCapacityAh = 7.2
): SolarEnergyMetrics {
  const solarPowerWatts = Number(((solarVoltage * solarCurrentMa) / 1000).toFixed(2));
  const estimatedDailyYieldWh = Number((solarPowerWatts * 5.2).toFixed(1));
  // Nominal standby draw ~140mA at 12V (~1.68W)
  const usableAh = (Math.max(0, batteryPercentage - 10) / 100) * batteryCapacityAh;
  const batteryAutonomyHours = Number(Math.max(0, usableAh / 0.14).toFixed(1));
  const controllerHealth =
    batteryPercentage <= 20
      ? 'Under-Voltage Protection'
      : solarVoltage < 13.0
        ? 'Low Input'
        : 'Nominal';

  return {
    solarPowerWatts,
    estimatedDailyYieldWh,
    batteryAutonomyHours,
    controllerHealth,
  };
}

export interface CropFinancialInput {
  areaAcres: number;
  yieldQuintals: number;
  inputCostInr: number;
  sellPricePerQuintalInr: number;
  lossPreventedPercent: number;
}

export interface CropFinancialOutput {
  totalRevenueInr: number;
  netProfitInr: number;
  profitMarginPercent: number;
  breakEvenPricePerQuintalInr: number;
  profitPerAcreInr: number;
  protectedValueInr: number;
}

export function calculateCropFinancials(input: CropFinancialInput): CropFinancialOutput {
  const yieldQ = Math.max(0, input.yieldQuintals);
  const price = Math.max(0, input.sellPricePerQuintalInr);
  const cost = Math.max(0, input.inputCostInr);
  const acres = Math.max(0.1, input.areaAcres);
  const savedPct = Math.max(0, Math.min(60, input.lossPreventedPercent));

  const totalRevenueInr = Math.round(yieldQ * price);
  const netProfitInr = Math.round(totalRevenueInr - cost);
  const profitMarginPercent =
    totalRevenueInr > 0 ? Number(((netProfitInr / totalRevenueInr) * 100).toFixed(1)) : 0;
  const breakEvenPricePerQuintalInr = yieldQ > 0 ? Math.round(cost / yieldQ) : 0;
  const profitPerAcreInr = Math.round(netProfitInr / acres);
  const protectedValueInr = Math.round(totalRevenueInr * (savedPct / 100));

  return {
    totalRevenueInr,
    netProfitInr,
    profitMarginPercent,
    breakEvenPricePerQuintalInr,
    profitPerAcreInr,
    protectedValueInr,
  };
}

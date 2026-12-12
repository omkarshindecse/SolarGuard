export type UserRole = 'admin' | 'farmer';

export type DeviceStatus =
  | 'online'
  | 'offline'
  | 'low_battery'
  | 'sensor_error'
  | 'maintenance_required';

export type PirStatus = 'ready' | 'motion_detected' | 'no_motion' | 'sensor_error' | 'offline';

export type ChargingStatus = 'charging' | 'not_charging' | 'low_battery';

export type AlertType =
  | 'Motion Detected'
  | 'Low Battery'
  | 'Device Offline'
  | 'Device Reconnected'
  | 'Sensor Error'
  | 'Solar Charging Status'
  | 'Maintenance Required';

export type AlertSeverity = 'info' | 'warning' | 'critical';

export type SimulationAction =
  | 'detect_motion'
  | 'no_motion'
  | 'low_battery'
  | 'solar_charging'
  | 'disconnect'
  | 'reconnect'
  | 'sensor_error'
  | 'reset';

export type LanguageCode = 'en' | 'mr' | 'hi';
export type ThemeMode = 'light' | 'dark';
export type DeviceControlMode = 'auto_sim' | 'manual';
export type PirSensitivity = 'low' | 'medium' | 'high';

export interface User {
  id: number;
  fullName: string;
  email: string;
  phone: string;
  role: UserRole;
  isActive: boolean;
  emailVerified: boolean;
  avatarUrl: string | null;
  createdAt: string;
}

export interface UserSettings {
  userId: number;
  theme: ThemeMode;
  language: LanguageCode;
  browserNotifications: boolean;
  soundAlerts: boolean;
  lowBatteryThreshold: number;
  pollingIntervalSec: number;
  showWeatherWidget: boolean;
  showSolarWidget: boolean;
  showAnalyticsWidget: boolean;
}

export interface Farm {
  id: number;
  userId: number;
  farmerName?: string;
  name: string;
  location: string;
  cropType: string;
  sizeAcres: number;
  description: string;
  status: 'active' | 'inactive';
  latitude: number;
  longitude: number;
  createdAt: string;
  deviceCount?: number;
  unreadAlertCount?: number;
  avgBattery?: number;
}

export interface Device {
  id: number;
  deviceCode: string;
  name: string;
  farmId: number;
  farmName?: string;
  farmerName?: string;
  userId: number;
  hardwareType: string;
  controlMode?: DeviceControlMode;
  solarWattage?: number;
  pirSensitivity?: PirSensitivity;
  installationDate: string;
  status: DeviceStatus;
  batteryPercentage: number;
  lastCommunication: string;
  description: string;
  createdAt: string;
  simulationState?: SimulationState;
}

export interface SimulationState {
  deviceId: number;
  pirStatus: PirStatus;
  ledStatus: 'ON' | 'OFF';
  buzzerStatus: 'ON' | 'OFF';
  chargingStatus: ChargingStatus;
  batteryPercentage: number;
  batteryVoltage: number;
  solarVoltage: number;
  solarCurrentMa: number;
  dailyDetections: number;
  lastDetectionAt: string | null;
  updatedAt: string;
  isSimulated: true;
}

export interface MotionEvent {
  id: number;
  deviceId: number;
  deviceName?: string;
  deviceCode?: string;
  farmId: number;
  farmName?: string;
  eventType: 'motion_detected' | 'no_motion' | 'sensor_error' | 'system_reset';
  description: string;
  ledTriggered: boolean;
  buzzerTriggered: boolean;
  status: 'active' | 'cleared' | 'attention';
  isSimulated: boolean;
  createdAt: string;
}

export interface Alert {
  id: number;
  userId: number;
  farmId: number | null;
  farmName?: string;
  deviceId: number | null;
  deviceName?: string;
  deviceCode?: string;
  alertType: AlertType;
  severity: AlertSeverity;
  description: string;
  isRead: boolean;
  isResolved: boolean;
  resolutionNote: string | null;
  isSimulated: boolean;
  createdAt: string;
  resolvedAt: string | null;
}

export interface BatteryLog {
  id: number;
  deviceId: number;
  deviceName?: string;
  farmName?: string;
  batteryPercentage: number;
  batteryVoltage: number;
  solarVoltage: number;
  chargingStatus: ChargingStatus;
  isSimulated: boolean;
  recordedAt: string;
}

export interface ActivityLog {
  id: number;
  userId: number | null;
  userName?: string;
  userEmail?: string;
  action: string;
  entityType: string;
  entityId: number | null;
  details: string;
  createdAt: string;
}

export interface DashboardSummary {
  totalFarms: number;
  totalDevices: number;
  motionEventsToday: number;
  unreadAlerts: number;
  avgBatteryLevel: number;
  connectedDevices: number;
  offlineDevices?: number;
  totalFarmers?: number;
  totalMotionEvents?: number;
  totalAlerts?: number;
  latestMotionEvent: MotionEvent | null;
  overallStatus: 'protected' | 'alert' | 'attention' | 'offline';
  lastActivityAt: string | null;
  recentActivity: MotionEvent[];
}

export interface AnalyticsSeriesPoint {
  label: string;
  count: number;
}

export interface BatteryChartPoint {
  label: string;
  batteryPercentage: number;
  solarVoltage: number;
}

export interface AlertDistributionPoint {
  alertType: string;
  count: number;
}

export interface AnalyticsPayload {
  dailyMotion: AnalyticsSeriesPoint[];
  weeklyMotion: AnalyticsSeriesPoint[];
  monthlyMotion: AnalyticsSeriesPoint[];
  batteryHistory: BatteryChartPoint[];
  solarHistory: BatteryChartPoint[];
  alertDistribution: AlertDistributionPoint[];
  farmActivity: { farmName: string; motionCount: number; alertCount: number }[];
  deviceActivity: {
    deviceId: number;
    deviceName: string;
    deviceCode: string;
    motionCount: number;
    uptimePercent: number;
    batteryPercentage: number;
  }[];
  summary: {
    totalMotionEvents: number;
    totalAlerts: number;
    resolvedAlerts: number;
    averageBattery: number;
    averageUptimePercent: number;
  };
}

export interface WeatherSnapshot {
  locationName: string;
  temperatureC: number;
  humidityPercent: number;
  windSpeedKmh: number;
  solarRadiationWm2: number;
  condition: string;
  fetchedAt: string;
  isSupplementary: true;
  source: 'open-meteo' | 'fallback';
}

export interface ManualOverrideInput {
  pirStatus?: PirStatus;
  ledStatus?: 'ON' | 'OFF';
  buzzerStatus?: 'ON' | 'OFF';
  batteryPercentage?: number;
  solarVoltage?: number;
  solarCurrentMa?: number;
  chargingStatus?: ChargingStatus;
  note?: string;
}

export type CropSeason = 'Kharif' | 'Rabi' | 'Zaid' | 'Perennial';
export type CropStatus = 'growing' | 'harvested' | 'sold';

export interface CropCycle {
  id: number;
  userId: number;
  farmId: number;
  farmName?: string;
  cropName: string;
  variety: string;
  season: CropSeason;
  sowingDate: string;
  harvestDate: string | null;
  areaAcres: number;
  yieldQuintals: number;
  inputCostInr: number;
  sellPricePerQuintalInr: number;
  totalRevenueInr: number;
  netProfitInr: number;
  lossPreventedPercent: number;
  protectedValueInr: number;
  mandiName: string;
  status: CropStatus;
  notes: string;
  createdAt: string;
}

export interface MarketPriceRecord {
  id: number;
  cropName: string;
  mandiName: string;
  minPriceInr: number;
  modalPriceInr: number;
  maxPriceInr: number;
  recordedDate: string;
  sourceType: 'reference' | 'user';
}

export interface CropAnalyticsPayload {
  summary: {
    totalCycles: number;
    soldCycles: number;
    totalYieldQuintals: number;
    totalRevenueInr: number;
    totalInputCostInr: number;
    totalNetProfitInr: number;
    avgSellPriceInr: number;
    totalProtectedValueInr: number;
  };
  revenueByCrop: { cropName: string; revenueInr: number; costInr: number; profitInr: number }[];
  priceTrend: { label: string; value: number; cropName: string }[];
  cycles: CropCycle[];
  marketPrices: MarketPriceRecord[];
}

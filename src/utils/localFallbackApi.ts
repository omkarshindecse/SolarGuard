import {
  applyManualTelemetryOverride,
  applySimulationAction,
  calculateCropFinancials,
  calculateDeviceUptimePercent,
  generateCsvReport,
  validatePasswordStrength,
} from '../shared/simulationRules.ts';
import type {
  ActivityLog,
  Alert,
  BatteryLog,
  CropCycle,
  CropSeason,
  CropStatus,
  Device,
  DeviceControlMode,
  DeviceStatus,
  Farm,
  ManualOverrideInput,
  MarketPriceRecord,
  MotionEvent,
  PirSensitivity,
  SimulationAction,
  SimulationState,
  User,
  UserRole,
  UserSettings,
  WeatherSnapshot,
} from '../shared/types.ts';

const STORE_KEY = 'solarguard_static_db_v1';
const STATIC_MODE_KEY = 'solarguard_static_mode';
const SESSION_KEY = 'solarguard_session_token';

interface StoredUser extends User {
  password: string;
}

interface StaticDatabase {
  nextIds: {
    user: number;
    farm: number;
    device: number;
    event: number;
    alert: number;
    battery: number;
    activity: number;
    crop: number;
    market: number;
  };
  users: StoredUser[];
  settings: UserSettings[];
  farms: Farm[];
  devices: Device[];
  simulations: SimulationState[];
  events: MotionEvent[];
  alerts: Alert[];
  batteryLogs: BatteryLog[];
  activityLogs: ActivityLog[];
  cropCycles: CropCycle[];
  marketPrices: MarketPriceRecord[];
  resetTokens: { token: string; userId: number; expiresAt: number; used: boolean }[];
  appSettings: Record<string, string>;
}

export function isStaticFallbackMode(): boolean {
  try {
    return typeof window !== 'undefined' && window.sessionStorage.getItem(STATIC_MODE_KEY) === '1';
  } catch {
    return false;
  }
}

export function setStaticFallbackMode(enabled: boolean): void {
  try {
    if (typeof window === 'undefined') return;
    if (enabled) {
      window.sessionStorage.setItem(STATIC_MODE_KEY, '1');
    } else {
      window.sessionStorage.removeItem(STATIC_MODE_KEY);
    }
  } catch {
    // Ignore storage restriction
  }
}

function cleanStr(input: unknown, maxLen = 500): string {
  if (typeof input !== 'string') return '';
  return input.trim().replace(/[<>]/g, '').slice(0, maxLen);
}

function buildSeedDb(): StaticDatabase {
  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600_000).toISOString();
  const daysAgo = (d: number, hourOffset = 6) =>
    new Date(now - d * 24 * 3600_000 + hourOffset * 3600_000).toISOString();

  const users: StoredUser[] = [
    {
      id: 1,
      fullName: 'Dr. Vikram Kulkarni',
      email: 'admin@solarguard.local',
      phone: '+91 98230 11220',
      password: 'Admin@123',
      role: 'admin',
      isActive: true,
      emailVerified: true,
      avatarUrl: null,
      createdAt: hoursAgo(48),
    },
    {
      id: 2,
      fullName: 'Rajesh Patil',
      email: 'farmer@solarguard.local',
      phone: '+91 98765 43210',
      password: 'Farmer@123',
      role: 'farmer',
      isActive: true,
      emailVerified: true,
      avatarUrl: null,
      createdAt: hoursAgo(48),
    },
    {
      id: 3,
      fullName: 'Anita Deshmukh',
      email: 'anita@solarguard.local',
      phone: '+91 97654 22119',
      password: 'Farmer@123',
      role: 'farmer',
      isActive: true,
      emailVerified: true,
      avatarUrl: null,
      createdAt: hoursAgo(48),
    },
  ];

  const defaultSettings = (userId: number): UserSettings => ({
    userId,
    theme: 'light',
    language: 'en',
    browserNotifications: true,
    soundAlerts: true,
    lowBatteryThreshold: 20,
    pollingIntervalSec: 4,
    showWeatherWidget: true,
    showSolarWidget: true,
    showAnalyticsWidget: true,
  });

  const farms: Farm[] = [
    {
      id: 1,
      userId: 2,
      farmerName: 'Rajesh Patil',
      name: 'Sahyadri Grape & Maize Estate',
      location: 'Nashik, Maharashtra',
      cropType: 'Grapes & Sweet Maize',
      sizeAcres: 6.5,
      description: 'Demo irrigated vineyard and maize perimeter protected against starlings and small rodents.',
      status: 'active',
      latitude: 19.9975,
      longitude: 73.7898,
      createdAt: hoursAgo(36),
    },
    {
      id: 2,
      userId: 2,
      farmerName: 'Rajesh Patil',
      name: 'Green Valley Vegetable Plot',
      location: 'Baramati, Pune',
      cropType: 'Tomatoes & Brinjal',
      sizeAcres: 3.8,
      description: 'Demo open vegetable plot powered strictly by solar panels.',
      status: 'active',
      latitude: 18.1516,
      longitude: 74.5778,
      createdAt: hoursAgo(30),
    },
    {
      id: 3,
      userId: 3,
      farmerName: 'Anita Deshmukh',
      name: 'Krishna Pomegranate Orchard',
      location: 'Phaltan, Satara',
      cropType: 'Pomegranate',
      sizeAcres: 5.2,
      description: 'Demo orchard perimeter monitored during early morning and dusk bird activity windows.',
      status: 'active',
      latitude: 17.9912,
      longitude: 74.4326,
      createdAt: hoursAgo(24),
    },
  ];

  const devices: Device[] = [
    {
      id: 1,
      deviceCode: 'SG-NSK-001',
      name: 'North Perimeter Guard',
      farmId: 1,
      farmName: 'Sahyadri Grape & Maize Estate',
      farmerName: 'Rajesh Patil',
      userId: 2,
      hardwareType: 'SolarGuard Mk-I (Arduino Uno + HC-SR501 PIR + 12V Solar)',
      controlMode: 'auto_sim',
      solarWattage: 20,
      pirSensitivity: 'medium',
      installationDate: '2026-09-14',
      status: 'online',
      batteryPercentage: 88,
      lastCommunication: hoursAgo(0.1),
      description: 'Demo unit mounted on 2.2m galvanized mast facing north vineyard fence.',
      createdAt: hoursAgo(36),
    },
    {
      id: 2,
      deviceCode: 'SG-NSK-002',
      name: 'East Maize Watchtower',
      farmId: 1,
      farmName: 'Sahyadri Grape & Maize Estate',
      farmerName: 'Rajesh Patil',
      userId: 2,
      hardwareType: 'SolarGuard Mk-I (Arduino Uno + HC-SR501 PIR + 12V Solar)',
      controlMode: 'auto_sim',
      solarWattage: 20,
      pirSensitivity: 'medium',
      installationDate: '2026-10-02',
      status: 'online',
      batteryPercentage: 76,
      lastCommunication: hoursAgo(0.25),
      description: 'Demo unit covering eastern maize boundary with dual flashing LED beacon.',
      createdAt: hoursAgo(34),
    },
    {
      id: 3,
      deviceCode: 'SG-PNE-003',
      name: 'South Tomato Sensor Post',
      farmId: 2,
      farmName: 'Green Valley Vegetable Plot',
      farmerName: 'Rajesh Patil',
      userId: 2,
      hardwareType: 'SolarGuard Mk-II (Arduino Uno + Dual PIR + 20W Solar Panel)',
      controlMode: 'auto_sim',
      solarWattage: 20,
      pirSensitivity: 'high',
      installationDate: '2026-10-20',
      status: 'low_battery',
      batteryPercentage: 19,
      lastCommunication: hoursAgo(0.4),
      description: 'Demo unit operating under shaded tree canopy; low battery warning active.',
      createdAt: hoursAgo(28),
    },
    {
      id: 4,
      deviceCode: 'SG-STR-004',
      name: 'Orchard Gate Sentinel',
      farmId: 3,
      farmName: 'Krishna Pomegranate Orchard',
      farmerName: 'Anita Deshmukh',
      userId: 3,
      hardwareType: 'SolarGuard Mk-I (Arduino Uno + HC-SR501 PIR + 12V Solar)',
      controlMode: 'auto_sim',
      solarWattage: 20,
      pirSensitivity: 'medium',
      installationDate: '2026-11-05',
      status: 'online',
      batteryPercentage: 92,
      lastCommunication: hoursAgo(0.15),
      description: 'Demo pomegranate orchard entrance node.',
      createdAt: hoursAgo(20),
    },
  ];

  const simulations: SimulationState[] = [
    {
      deviceId: 1,
      pirStatus: 'ready',
      ledStatus: 'OFF',
      buzzerStatus: 'OFF',
      chargingStatus: 'charging',
      batteryPercentage: 88,
      batteryVoltage: 12.82,
      solarVoltage: 18.4,
      solarCurrentMa: 590,
      dailyDetections: 3,
      lastDetectionAt: hoursAgo(1.2),
      updatedAt: hoursAgo(0.1),
      isSimulated: true,
    },
    {
      deviceId: 2,
      pirStatus: 'ready',
      ledStatus: 'OFF',
      buzzerStatus: 'OFF',
      chargingStatus: 'charging',
      batteryPercentage: 76,
      batteryVoltage: 12.64,
      solarVoltage: 18.1,
      solarCurrentMa: 480,
      dailyDetections: 2,
      lastDetectionAt: hoursAgo(2.8),
      updatedAt: hoursAgo(0.25),
      isSimulated: true,
    },
    {
      deviceId: 3,
      pirStatus: 'ready',
      ledStatus: 'OFF',
      buzzerStatus: 'OFF',
      chargingStatus: 'low_battery',
      batteryPercentage: 19,
      batteryVoltage: 11.42,
      solarVoltage: 12.1,
      solarCurrentMa: 95,
      dailyDetections: 1,
      lastDetectionAt: hoursAgo(4.5),
      updatedAt: hoursAgo(0.4),
      isSimulated: true,
    },
    {
      deviceId: 4,
      pirStatus: 'ready',
      ledStatus: 'OFF',
      buzzerStatus: 'OFF',
      chargingStatus: 'charging',
      batteryPercentage: 92,
      batteryVoltage: 12.91,
      solarVoltage: 18.5,
      solarCurrentMa: 620,
      dailyDetections: 2,
      lastDetectionAt: hoursAgo(1.8),
      updatedAt: hoursAgo(0.15),
      isSimulated: true,
    },
  ];

  const events: MotionEvent[] = [
    {
      id: 1,
      deviceId: 1,
      deviceName: 'North Perimeter Guard',
      deviceCode: 'SG-NSK-001',
      farmId: 1,
      farmName: 'Sahyadri Grape & Maize Estate',
      eventType: 'motion_detected',
      description: 'Simulated flock movement detected on North Perimeter; LED + buzzer engaged.',
      ledTriggered: true,
      buzzerTriggered: true,
      status: 'cleared',
      isSimulated: true,
      createdAt: hoursAgo(1.2),
    },
    {
      id: 2,
      deviceId: 2,
      deviceName: 'East Maize Watchtower',
      deviceCode: 'SG-NSK-002',
      farmId: 1,
      farmName: 'Sahyadri Grape & Maize Estate',
      eventType: 'motion_detected',
      description: 'Simulated small animal movement near East Maize Watchtower.',
      ledTriggered: true,
      buzzerTriggered: true,
      status: 'cleared',
      isSimulated: true,
      createdAt: hoursAgo(2.8),
    },
    {
      id: 3,
      deviceId: 1,
      deviceName: 'North Perimeter Guard',
      deviceCode: 'SG-NSK-001',
      farmId: 1,
      farmName: 'Sahyadri Grape & Maize Estate',
      eventType: 'motion_detected',
      description: 'Simulated afternoon bird deterrence cycle.',
      ledTriggered: true,
      buzzerTriggered: true,
      status: 'cleared',
      isSimulated: true,
      createdAt: daysAgo(1),
    },
    {
      id: 4,
      deviceId: 3,
      deviceName: 'South Tomato Sensor Post',
      deviceCode: 'SG-PNE-003',
      farmId: 2,
      farmName: 'Green Valley Vegetable Plot',
      eventType: 'motion_detected',
      description: 'Simulated afternoon crop border trigger (Demo).',
      ledTriggered: true,
      buzzerTriggered: true,
      status: 'cleared',
      isSimulated: true,
      createdAt: daysAgo(2),
    },
  ];

  const alerts: Alert[] = [
    {
      id: 1,
      userId: 2,
      farmId: 1,
      farmName: 'Sahyadri Grape & Maize Estate',
      deviceId: 1,
      deviceName: 'North Perimeter Guard',
      deviceCode: 'SG-NSK-001',
      alertType: 'Motion Detected',
      severity: 'warning',
      description: 'Simulated PIR motion detected at North Perimeter Guard. LED & buzzer activated.',
      isRead: false,
      isResolved: false,
      resolutionNote: null,
      isSimulated: true,
      createdAt: hoursAgo(1.2),
      resolvedAt: null,
    },
    {
      id: 2,
      userId: 2,
      farmId: 2,
      farmName: 'Green Valley Vegetable Plot',
      deviceId: 3,
      deviceName: 'South Tomato Sensor Post',
      deviceCode: 'SG-PNE-003',
      alertType: 'Low Battery',
      severity: 'critical',
      description: 'Simulated battery dropped to 19% (11.42V) on South Tomato Sensor Post. Inspect solar panel angle.',
      isRead: false,
      isResolved: false,
      resolutionNote: null,
      isSimulated: true,
      createdAt: hoursAgo(0.4),
      resolvedAt: null,
    },
    {
      id: 3,
      userId: 3,
      farmId: 3,
      farmName: 'Krishna Pomegranate Orchard',
      deviceId: 4,
      deviceName: 'Orchard Gate Sentinel',
      deviceCode: 'SG-STR-004',
      alertType: 'Motion Detected',
      severity: 'warning',
      description: 'Simulated orchard gate movement detected and deterred.',
      isRead: false,
      isResolved: false,
      resolutionNote: null,
      isSimulated: true,
      createdAt: hoursAgo(1.8),
      resolvedAt: null,
    },
  ];

  const batteryLogs: BatteryLog[] = [
    {
      id: 1,
      deviceId: 1,
      deviceName: 'North Perimeter Guard',
      farmName: 'Sahyadri Grape & Maize Estate',
      batteryPercentage: 88,
      batteryVoltage: 12.82,
      solarVoltage: 18.4,
      chargingStatus: 'charging',
      isSimulated: true,
      recordedAt: hoursAgo(1),
    },
    {
      id: 2,
      deviceId: 2,
      deviceName: 'East Maize Watchtower',
      farmName: 'Sahyadri Grape & Maize Estate',
      batteryPercentage: 76,
      batteryVoltage: 12.64,
      solarVoltage: 18.1,
      chargingStatus: 'charging',
      isSimulated: true,
      recordedAt: hoursAgo(2),
    },
    {
      id: 3,
      deviceId: 3,
      deviceName: 'South Tomato Sensor Post',
      farmName: 'Green Valley Vegetable Plot',
      batteryPercentage: 19,
      batteryVoltage: 11.42,
      solarVoltage: 12.1,
      chargingStatus: 'low_battery',
      isSimulated: true,
      recordedAt: hoursAgo(1),
    },
  ];

  const cropCycles: CropCycle[] = [
    {
      id: 1,
      userId: 2,
      farmId: 1,
      farmName: 'Sahyadri Grape & Maize Estate',
      cropName: 'Grapes',
      variety: 'Thompson Seedless',
      season: 'Perennial',
      sowingDate: '2026-06-15',
      harvestDate: '2026-10-28',
      areaAcres: 4.0,
      yieldQuintals: 92,
      inputCostInr: 195000,
      sellPricePerQuintalInr: 4850,
      totalRevenueInr: 446200,
      netProfitInr: 251200,
      lossPreventedPercent: 22,
      protectedValueInr: 98164,
      mandiName: 'Nashik Lasalgaon APMC',
      status: 'sold',
      notes: 'SolarGuard perimeter units deterred starling flocks during ripening.',
      createdAt: hoursAgo(24),
    },
    {
      id: 2,
      userId: 2,
      farmId: 2,
      farmName: 'Green Valley Vegetable Plot',
      cropName: 'Tomatoes',
      variety: 'Abhinav Hybrid',
      season: 'Rabi',
      sowingDate: '2026-10-18',
      harvestDate: '2026-12-08',
      areaAcres: 2.2,
      yieldQuintals: 64,
      inputCostInr: 72000,
      sellPricePerQuintalInr: 2100,
      totalRevenueInr: 134400,
      netProfitInr: 62400,
      lossPreventedPercent: 15,
      protectedValueInr: 20160,
      mandiName: 'Baramati Mandi',
      status: 'harvested',
      notes: 'Harvested grade-A crates; monitoring market price peak before final sale.',
      createdAt: hoursAgo(16),
    },
  ];

  const marketPrices: MarketPriceRecord[] = [
    { id: 1, cropName: 'Grapes', mandiName: 'Nashik Lasalgaon APMC', minPriceInr: 4100, modalPriceInr: 4850, maxPriceInr: 5600, recordedDate: '2026-12-12', sourceType: 'reference' },
    { id: 2, cropName: 'Sweet Maize', mandiName: 'Nashik APMC', minPriceInr: 1950, modalPriceInr: 2350, maxPriceInr: 2650, recordedDate: '2026-12-12', sourceType: 'reference' },
    { id: 3, cropName: 'Tomatoes', mandiName: 'Baramati Mandi', minPriceInr: 1650, modalPriceInr: 2100, maxPriceInr: 2600, recordedDate: '2026-12-12', sourceType: 'reference' },
    { id: 4, cropName: 'Onion', mandiName: 'Lasalgaon Mandi', minPriceInr: 2000, modalPriceInr: 2450, maxPriceInr: 2950, recordedDate: '2026-12-12', sourceType: 'reference' },
    { id: 5, cropName: 'Pomegranate', mandiName: 'Phaltan Fruit Yard', minPriceInr: 5400, modalPriceInr: 6400, maxPriceInr: 7600, recordedDate: '2026-12-12', sourceType: 'reference' },
  ];

  return {
    nextIds: {
      user: 4,
      farm: 4,
      device: 5,
      event: 5,
      alert: 4,
      battery: 4,
      activity: 2,
      crop: 3,
      market: 6,
    },
    users,
    settings: [defaultSettings(1), defaultSettings(2), defaultSettings(3)],
    farms,
    devices,
    simulations,
    events,
    alerts,
    batteryLogs,
    activityLogs: [
      {
        id: 1,
        userId: 1,
        userName: 'Dr. Vikram Kulkarni',
        userEmail: 'admin@solarguard.local',
        action: 'SYSTEM_SEED',
        entityType: 'system',
        entityId: null,
        details: 'Initialized SolarGuard demonstration store.',
        createdAt: hoursAgo(24),
      },
    ],
    cropCycles,
    marketPrices,
    resetTokens: [],
    appSettings: {
      default_polling_interval_sec: '4',
      low_battery_alert_threshold: '20',
      simulation_mode_banner: 'true',
      weather_city_label: 'Nashik, IN',
    },
  };
}

function loadDb(): StaticDatabase {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (raw) {
      return JSON.parse(raw) as StaticDatabase;
    }
  } catch {
    // Ignore storage parse error
  }
  const seeded = buildSeedDb();
  saveDb(seeded);
  return seeded;
}

function saveDb(db: StaticDatabase): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(db));
  } catch {
    // Ignore quota errors
  }
}

function stripPassword(u: StoredUser): User {
  const { password: _pw, ...user } = u;
  return user;
}

function makeToken(userId: number, role: UserRole): { token: string; csrfToken: string } {
  const csrfToken = `csrf_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
  const payload = { userId, role, csrfToken };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return { token: `sg_local_${btoa(bin)}`, csrfToken };
}

function parseToken(token: string | null | undefined): { userId: number; role: UserRole; csrfToken: string } | null {
  if (!token || !token.startsWith('sg_local_')) return null;
  try {
    const bin = atob(token.slice(9));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
      userId?: number;
      role?: UserRole;
      csrfToken?: string;
    };
    if (!parsed.userId || !parsed.role) return null;
    return {
      userId: parsed.userId,
      role: parsed.role,
      csrfToken: parsed.csrfToken ?? 'csrf_local',
    };
  } catch {
    return null;
  }
}

function getSessionFromHeaders(headers?: HeadersInit): { userId: number; role: UserRole; csrfToken: string } | null {
  let token: string | null = null;
  if (headers) {
    const h = new Headers(headers);
    const auth = h.get('Authorization');
    if (auth?.startsWith('Bearer ')) token = auth.slice(7).trim();
  }
  if (!token) {
    try {
      token = window.sessionStorage.getItem(SESSION_KEY);
    } catch {
      token = null;
    }
  }
  return parseToken(token);
}

function pushActivity(db: StaticDatabase, userId: number | null, action: string, entityType: string, entityId: number | null, details: string) {
  const u = userId ? db.users.find((x) => x.id === userId) : undefined;
  db.activityLogs.unshift({
    id: db.nextIds.activity++,
    userId,
    userName: u?.fullName ?? 'System',
    userEmail: u?.email ?? '',
    action,
    entityType,
    entityId,
    details,
    createdAt: new Date().toISOString(),
  });
}

function jsonResp(status: number, body: unknown): { status: number; ok: boolean; body: unknown } {
  return { status, ok: status >= 200 && status < 300, body };
}

export async function handleStaticFallbackRequest(
  rawUrl: string,
  options: RequestInit = {}
): Promise<{ status: number; ok: boolean; body: unknown; rawText?: string; headers?: Record<string, string> }> {
  const urlObj = new URL(rawUrl, 'http://localhost');
  const pathname = urlObj.pathname;
  const method = (options.method || 'GET').toUpperCase();
  const body = options.body && typeof options.body === 'string' ? JSON.parse(options.body) : {};
  const db = loadDb();
  const session = getSessionFromHeaders(options.headers);

  // ---- AUTH ----
  if (pathname === '/api/auth/me' && method === 'GET') {
    if (!session) return jsonResp(200, { authenticated: false, user: null, settings: null, csrfToken: null });
    const u = db.users.find((x) => x.id === session.userId && x.isActive);
    if (!u) return jsonResp(200, { authenticated: false, user: null, settings: null, csrfToken: null, sessionToken: null });
    let st = db.settings.find((s) => s.userId === u.id);
    if (!st) {
      st = {
        userId: u.id,
        theme: 'light',
        language: 'en',
        browserNotifications: true,
        soundAlerts: true,
        lowBatteryThreshold: 20,
        pollingIntervalSec: 4,
        showWeatherWidget: true,
        showSolarWidget: true,
        showAnalyticsWidget: true,
      };
      db.settings.push(st);
      saveDb(db);
    }
    return jsonResp(200, {
      authenticated: true,
      user: stripPassword(u),
      settings: st,
      csrfToken: session.csrfToken,
      sessionToken: window.sessionStorage.getItem(SESSION_KEY),
    });
  }

  if (pathname === '/api/auth/login' && method === 'POST') {
    const email = cleanStr(body?.email, 160).toLowerCase();
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!email || !password) return jsonResp(400, { error: 'Email and password are required.' });
    const u = db.users.find((x) => x.email.toLowerCase() === email);
    if (!u || u.password !== password) return jsonResp(401, { error: 'Invalid email or password.' });
    if (!u.isActive) return jsonResp(403, { error: 'Your account has been deactivated by an administrator.' });
    const { token, csrfToken } = makeToken(u.id, u.role);
    const st = db.settings.find((s) => s.userId === u.id) ?? null;
    pushActivity(db, u.id, 'USER_LOGIN', 'user', u.id, `Signed in as ${u.role}.`);
    saveDb(db);
    return jsonResp(200, { user: stripPassword(u), settings: st, csrfToken, sessionToken: token });
  }

  if (pathname === '/api/auth/register' && method === 'POST') {
    const fullName = cleanStr(body?.fullName, 100);
    const email = cleanStr(body?.email, 160).toLowerCase();
    const phone = cleanStr(body?.phone, 30);
    const password = typeof body?.password === 'string' ? body.password : '';
    if (fullName.length < 2) return jsonResp(400, { error: 'Full name must be at least 2 characters.' });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return jsonResp(400, { error: 'Please enter a valid email address.' });
    const strength = validatePasswordStrength(password);
    if (!strength.valid) return jsonResp(400, { error: strength.errors.join(' ') });
    if (db.users.some((u) => u.email.toLowerCase() === email)) {
      return jsonResp(409, { error: 'An account with this email already exists.' });
    }
    const newId = db.nextIds.user++;
    const newUser: StoredUser = {
      id: newId,
      fullName,
      email,
      phone,
      password,
      role: 'farmer',
      isActive: true,
      emailVerified: true,
      avatarUrl: null,
      createdAt: new Date().toISOString(),
    };
    const newSettings: UserSettings = {
      userId: newId,
      theme: 'light',
      language: 'en',
      browserNotifications: true,
      soundAlerts: true,
      lowBatteryThreshold: 20,
      pollingIntervalSec: 4,
      showWeatherWidget: true,
      showSolarWidget: true,
      showAnalyticsWidget: true,
    };
    db.users.push(newUser);
    db.settings.push(newSettings);
    pushActivity(db, newId, 'USER_REGISTERED', 'user', newId, 'New farmer account registered.');
    saveDb(db);
    const { token, csrfToken } = makeToken(newId, 'farmer');
    return jsonResp(201, {
      user: stripPassword(newUser),
      settings: newSettings,
      csrfToken,
      sessionToken: token,
    });
  }

  if (pathname === '/api/auth/logout' && method === 'POST') {
    return jsonResp(200, { ok: true });
  }

  if (pathname === '/api/auth/forgot-password' && method === 'POST') {
    const email = cleanStr(body?.email, 160).toLowerCase();
    if (!email) return jsonResp(400, { error: 'Email address is required.' });
    const u = db.users.find((x) => x.email.toLowerCase() === email);
    if (!u) {
      return jsonResp(200, { ok: true, message: 'If that email exists in our records, a password reset token has been generated.' });
    }
    const rawToken = `rst_${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;
    db.resetTokens.push({ token: rawToken, userId: u.id, expiresAt: Date.now() + 30 * 60_000, used: false });
    saveDb(db);
    return jsonResp(200, {
      ok: true,
      message: 'Password reset token generated (local evaluation mode: use the token below to complete reset).',
      demoResetToken: rawToken,
    });
  }

  if (pathname === '/api/auth/reset-password' && method === 'POST') {
    const token = cleanStr(body?.token, 128);
    const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : '';
    if (!token) return jsonResp(400, { error: 'Reset token is required.' });
    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) return jsonResp(400, { error: strength.errors.join(' ') });
    const row = db.resetTokens.find((t) => t.token === token);
    if (!row || row.used || row.expiresAt < Date.now()) {
      return jsonResp(400, { error: 'Invalid or expired password reset token.' });
    }
    const u = db.users.find((x) => x.id === row.userId);
    if (u) u.password = newPassword;
    row.used = true;
    saveDb(db);
    return jsonResp(200, { ok: true, message: 'Password has been reset successfully. You may now sign in.' });
  }

  if (pathname === '/api/contact' && method === 'POST') {
    const fullName = cleanStr(body?.fullName, 100);
    const email = cleanStr(body?.email, 160);
    const message = cleanStr(body?.message, 1500);
    if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 10) {
      return jsonResp(400, { error: 'Please provide your name, valid email, and a message (min 10 chars).' });
    }
    return jsonResp(201, { ok: true, message: 'Thank you! Your inquiry has been recorded.' });
  }

  if (!session) {
    return jsonResp(401, { error: 'Authentication required. Please sign in.' });
  }

  const userId = session.userId;
  const isAdmin = session.role === 'admin';

  if (pathname === '/api/auth/profile' && method === 'PUT') {
    const u = db.users.find((x) => x.id === userId);
    if (!u) return jsonResp(404, { error: 'User not found.' });
    const fullName = cleanStr(body?.fullName, 100);
    if (fullName.length < 2) return jsonResp(400, { error: 'Full name must be at least 2 characters.' });
    u.fullName = fullName;
    u.phone = cleanStr(body?.phone, 30);
    if (typeof body?.avatarUrl === 'string' && body.avatarUrl.startsWith('data:image/')) {
      u.avatarUrl = body.avatarUrl.slice(0, 300_000);
    }
    saveDb(db);
    return jsonResp(200, { user: stripPassword(u) });
  }

  if (pathname === '/api/auth/change-password' && method === 'POST') {
    const u = db.users.find((x) => x.id === userId);
    if (!u || u.password !== String(body?.currentPassword ?? '')) {
      return jsonResp(400, { error: 'Current password is incorrect.' });
    }
    const newPassword = String(body?.newPassword ?? '');
    const strength = validatePasswordStrength(newPassword);
    if (!strength.valid) return jsonResp(400, { error: strength.errors.join(' ') });
    u.password = newPassword;
    saveDb(db);
    const { token, csrfToken } = makeToken(u.id, u.role);
    return jsonResp(200, { ok: true, csrfToken, sessionToken: token });
  }

  if (pathname === '/api/weather' && method === 'GET') {
    const snap: WeatherSnapshot = {
      locationName: cleanStr(urlObj.searchParams.get('name'), 80) || 'Nashik Agricultural Zone',
      temperatureC: 28.4,
      humidityPercent: 48,
      windSpeedKmh: 11.2,
      solarRadiationWm2: 720,
      condition: 'Clear Daylight (Cached Baseline)',
      fetchedAt: new Date().toISOString(),
      isSupplementary: true,
      source: 'fallback',
    };
    return jsonResp(200, snap);
  }

  if (pathname === '/api/dashboard' && method === 'GET') {
    const scopeAll = isAdmin && urlObj.searchParams.get('scope') === 'admin';
    const farms = scopeAll ? db.farms : db.farms.filter((f) => f.userId === userId);
    const devices = scopeAll ? db.devices : db.devices.filter((d) => d.userId === userId);
    const deviceIds = new Set(devices.map((d) => d.id));
    const sims = db.simulations.filter((s) => deviceIds.has(s.deviceId));
    const alerts = scopeAll ? db.alerts : db.alerts.filter((a) => a.userId === userId);
    const events = db.events
      .filter((e) => deviceIds.has(e.deviceId))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const todayPrefix = new Date().toISOString().slice(0, 10);
    const connectedDevices = devices.filter((d) => d.status !== 'offline').length;
    const avgBatteryLevel = devices.length
      ? Math.round(devices.reduce((s, d) => s + d.batteryPercentage, 0) / devices.length)
      : 0;
    const anyActiveMotion = sims.some((s) => s.pirStatus === 'motion_detected');
    const anyAttention = devices.some(
      (d) => d.status === 'sensor_error' || d.status === 'low_battery' || d.status === 'maintenance_required'
    );
    const overallStatus =
      devices.length > 0 && connectedDevices === 0
        ? 'offline'
        : anyActiveMotion
          ? 'alert'
          : anyAttention
            ? 'attention'
            : 'protected';

    return jsonResp(200, {
      totalFarms: farms.length,
      totalDevices: devices.length,
      motionEventsToday: events.filter((e) => e.eventType === 'motion_detected' && e.createdAt.startsWith(todayPrefix)).length,
      unreadAlerts: alerts.filter((a) => !a.isRead).length,
      avgBatteryLevel,
      connectedDevices,
      offlineDevices: devices.length - connectedDevices,
      ...(scopeAll
        ? {
            totalFarmers: db.users.filter((u) => u.role === 'farmer').length,
            totalMotionEvents: db.events.filter((e) => e.eventType === 'motion_detected').length,
            totalAlerts: db.alerts.length,
          }
        : {}),
      latestMotionEvent: events[0] ?? null,
      overallStatus,
      lastActivityAt: events[0]?.createdAt ?? null,
      recentActivity: events.slice(0, 10),
    });
  }

  // ---- FARMS ----
  if (pathname === '/api/farms' && method === 'GET') {
    const showAll = isAdmin && urlObj.searchParams.get('all') === '1';
    const list = (showAll ? db.farms : db.farms.filter((f) => f.userId === userId)).map((f) => {
      const fDevs = db.devices.filter((d) => d.farmId === f.id);
      return {
        ...f,
        deviceCount: fDevs.length,
        unreadAlertCount: db.alerts.filter((a) => a.farmId === f.id && !a.isRead).length,
        avgBattery: fDevs.length ? Math.round(fDevs.reduce((s, d) => s + d.batteryPercentage, 0) / fDevs.length) : 0,
      };
    });
    return jsonResp(200, { farms: list });
  }

  const farmIdMatch = /^\/api\/farms\/(\d+)$/.exec(pathname);
  if (farmIdMatch) {
    const farmId = Number(farmIdMatch[1]);
    const farm = db.farms.find((f) => f.id === farmId);
    if (!farm) return jsonResp(404, { error: 'Farm not found.' });
    if (!isAdmin && farm.userId !== userId) return jsonResp(403, { error: 'Access denied.' });
    if (method === 'GET') {
      const fDevs = db.devices
        .filter((d) => d.farmId === farmId)
        .map((d) => ({ ...d, simulationState: db.simulations.find((s) => s.deviceId === d.id) }));
      return jsonResp(200, {
        farm,
        devices: fDevs,
        events: db.events.filter((e) => e.farmId === farmId).slice(0, 20),
        alerts: db.alerts.filter((a) => a.farmId === farmId).slice(0, 20),
      });
    }
    if (method === 'PUT') {
      farm.name = cleanStr(body?.name, 120) || farm.name;
      farm.location = cleanStr(body?.location, 160) || farm.location;
      farm.cropType = cleanStr(body?.cropType, 120) || farm.cropType;
      farm.sizeAcres = Number(body?.sizeAcres ?? farm.sizeAcres);
      farm.description = cleanStr(body?.description ?? farm.description, 600);
      farm.status = body?.status === 'inactive' ? 'inactive' : 'active';
      saveDb(db);
      return jsonResp(200, { ok: true });
    }
    if (method === 'DELETE') {
      db.farms = db.farms.filter((f) => f.id !== farmId);
      db.devices = db.devices.filter((d) => d.farmId !== farmId);
      saveDb(db);
      return jsonResp(200, { ok: true });
    }
  }

  if (pathname === '/api/farms' && method === 'POST') {
    const name = cleanStr(body?.name, 120);
    const location = cleanStr(body?.location, 160);
    const cropType = cleanStr(body?.cropType, 120);
    const sizeAcres = Number(body?.sizeAcres ?? 0);
    if (name.length < 2 || location.length < 2 || cropType.length < 2 || sizeAcres <= 0) {
      return jsonResp(400, { error: 'Farm name, location, crop type, and positive size (acres) are required.' });
    }
    const u = db.users.find((x) => x.id === userId);
    const id = db.nextIds.farm++;
    db.farms.unshift({
      id,
      userId,
      farmerName: u?.fullName ?? 'Farmer',
      name,
      location,
      cropType,
      sizeAcres,
      description: cleanStr(body?.description, 600),
      status: body?.status === 'inactive' ? 'inactive' : 'active',
      latitude: Number(body?.latitude ?? 19.9975),
      longitude: Number(body?.longitude ?? 73.7898),
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    return jsonResp(201, { id });
  }

  // ---- DEVICES ----
  if (pathname === '/api/devices' && method === 'GET') {
    const showAll = isAdmin && urlObj.searchParams.get('all') === '1';
    const devs = (showAll ? db.devices : db.devices.filter((d) => d.userId === userId)).map((d) => ({
      ...d,
      simulationState: db.simulations.find((s) => s.deviceId === d.id),
    }));
    return jsonResp(200, { devices: devs });
  }

  if (pathname === '/api/devices' && method === 'POST') {
    const deviceCode = cleanStr(body?.deviceCode, 40).toUpperCase();
    const name = cleanStr(body?.name, 120);
    const farmId = Number(body?.farmId);
    if (deviceCode.length < 3 || name.length < 2 || !farmId) {
      return jsonResp(400, { error: 'Device ID/Code, device name, and assigned farm are required.' });
    }
    const farm = db.farms.find((f) => f.id === farmId);
    if (!farm) return jsonResp(404, { error: 'Selected farm does not exist.' });
    if (!isAdmin && farm.userId !== userId) return jsonResp(403, { error: 'Cannot assign device to a farm you do not own.' });
    if (db.devices.some((d) => d.deviceCode === deviceCode)) {
      return jsonResp(409, { error: `Device code "${deviceCode}" is already registered.` });
    }
    const nowIso = new Date().toISOString();
    const initBattery = Math.min(100, Math.max(5, Math.round(Number(body?.batteryPercentage ?? 86))));
    const initSolarV = Number(Math.min(25, Math.max(0, Number(body?.solarVoltage ?? 18.2))).toFixed(1));
    const initBatteryV = Number((11.0 + (initBattery / 100) * 1.95).toFixed(2));
    const initSolarMa = Math.round(initSolarV >= 14 ? Math.min(900, (initSolarV - 10) * 68) : initSolarV * 12);
    const initStatus: DeviceStatus = initBattery <= 20 ? 'low_battery' : 'online';
    const initCharging = initBattery <= 20 ? 'low_battery' : initSolarV >= 13.5 ? 'charging' : 'not_charging';
    const id = db.nextIds.device++;
    const owner = db.users.find((u) => u.id === farm.userId);
    db.devices.unshift({
      id,
      deviceCode,
      name,
      farmId,
      farmName: farm.name,
      farmerName: owner?.fullName ?? 'Farmer',
      userId: farm.userId,
      hardwareType: cleanStr(body?.hardwareType || 'SolarGuard Mk-I (Arduino Uno + HC-SR501 PIR + 12V Solar)', 140),
      controlMode: (body?.controlMode === 'manual' ? 'manual' : 'auto_sim') as DeviceControlMode,
      solarWattage: Math.min(200, Math.max(5, Math.round(Number(body?.solarWattage ?? 20)))),
      pirSensitivity: (['low', 'medium', 'high'].includes(body?.pirSensitivity) ? body.pirSensitivity : 'medium') as PirSensitivity,
      installationDate: cleanStr(body?.installationDate, 20) || nowIso.slice(0, 10),
      status: initStatus,
      batteryPercentage: initBattery,
      lastCommunication: nowIso,
      description: cleanStr(body?.description, 600),
      createdAt: nowIso,
    });
    db.simulations.push({
      deviceId: id,
      pirStatus: 'ready',
      ledStatus: 'OFF',
      buzzerStatus: 'OFF',
      chargingStatus: initCharging,
      batteryPercentage: initBattery,
      batteryVoltage: initBatteryV,
      solarVoltage: initSolarV,
      solarCurrentMa: initSolarMa,
      dailyDetections: 0,
      lastDetectionAt: null,
      updatedAt: nowIso,
      isSimulated: true,
    });
    saveDb(db);
    return jsonResp(201, { id });
  }

  const devIdMatch = /^\/api\/devices\/(\d+)$/.exec(pathname);
  if (devIdMatch) {
    const devId = Number(devIdMatch[1]);
    const dev = db.devices.find((d) => d.id === devId);
    if (!dev) return jsonResp(404, { error: 'Device not found.' });
    if (!isAdmin && dev.userId !== userId) return jsonResp(403, { error: 'Access denied.' });
    if (method === 'GET') {
      return jsonResp(200, {
        device: { ...dev, simulationState: db.simulations.find((s) => s.deviceId === devId) },
        events: db.events.filter((e) => e.deviceId === devId).slice(0, 25),
        batteryLogs: db.batteryLogs.filter((b) => b.deviceId === devId).slice(0, 25),
      });
    }
    if (method === 'PUT') {
      dev.name = cleanStr(body?.name, 120) || dev.name;
      dev.hardwareType = cleanStr(body?.hardwareType || dev.hardwareType, 140);
      dev.controlMode = body?.controlMode === 'manual' ? 'manual' : body?.controlMode === 'auto_sim' ? 'auto_sim' : dev.controlMode;
      dev.solarWattage = Number(body?.solarWattage ?? dev.solarWattage ?? 20);
      dev.pirSensitivity = body?.pirSensitivity ?? dev.pirSensitivity ?? 'medium';
      dev.description = cleanStr(body?.description ?? dev.description, 600);
      if (body?.status) dev.status = body.status;
      saveDb(db);
      return jsonResp(200, { ok: true });
    }
    if (method === 'DELETE') {
      db.devices = db.devices.filter((d) => d.id !== devId);
      db.simulations = db.simulations.filter((s) => s.deviceId !== devId);
      saveDb(db);
      return jsonResp(200, { ok: true });
    }
  }

  // ---- LIVE MONITORING & SIMULATION ----
  if (pathname === '/api/monitoring' && method === 'GET') {
    const showAll = isAdmin && urlObj.searchParams.get('all') === '1';
    const devs = (showAll ? db.devices : db.devices.filter((d) => d.userId === userId)).map((d) => {
      const f = db.farms.find((fm) => fm.id === d.farmId);
      return {
        ...d,
        farmName: f?.name ?? d.farmName,
        farmLocation: f?.location ?? '',
        cropType: f?.cropType ?? '',
        simulationState: db.simulations.find((s) => s.deviceId === d.id),
      };
    });
    const devIds = new Set(devs.map((d) => d.id));
    return jsonResp(200, {
      simulationMode: true,
      devices: devs,
      events: db.events.filter((e) => devIds.has(e.deviceId)).slice(0, 30),
      unreadAlerts: db.alerts.filter((a) => (showAll || a.userId === userId) && !a.isRead).length,
    });
  }

  if (pathname === '/api/simulation/action' && method === 'POST') {
    const deviceId = Number(body?.deviceId);
    const action = body?.action as SimulationAction;
    const dev = db.devices.find((d) => d.id === deviceId);
    if (!dev) return jsonResp(404, { error: 'Device not found.' });
    if (!isAdmin && dev.userId !== userId) return jsonResp(403, { error: 'Not authorized.' });
    const simIdx = db.simulations.findIndex((s) => s.deviceId === deviceId);
    const currentSim = db.simulations[simIdx];
    const nowIso = new Date().toISOString();
    const st = db.settings.find((s) => s.userId === dev.userId);
    const tr = applySimulationAction(dev.status, currentSim, action, dev.name, nowIso, st?.lowBatteryThreshold ?? 20);
    if (!tr.ok) return jsonResp(409, { error: tr.error });
    dev.status = tr.nextDeviceStatus;
    dev.batteryPercentage = tr.nextState.batteryPercentage;
    if (action !== 'disconnect') dev.lastCommunication = nowIso;
    db.simulations[simIdx] = tr.nextState;
    if (action === 'reset' && body?.clearHistory) {
      db.events = db.events.filter((e) => !(e.deviceId === deviceId && e.isSimulated));
      db.alerts = db.alerts.filter((a) => !(a.deviceId === deviceId && a.isSimulated));
    }
    if (tr.motionEvent) {
      db.events.unshift({
        id: db.nextIds.event++,
        deviceId,
        deviceName: dev.name,
        deviceCode: dev.deviceCode,
        farmId: dev.farmId,
        farmName: dev.farmName,
        ...tr.motionEvent,
        isSimulated: true,
        createdAt: nowIso,
      });
    }
    if (tr.alert) {
      db.alerts.unshift({
        id: db.nextIds.alert++,
        userId: dev.userId,
        farmId: dev.farmId,
        farmName: dev.farmName,
        deviceId,
        deviceName: dev.name,
        deviceCode: dev.deviceCode,
        ...tr.alert,
        isRead: false,
        isResolved: false,
        resolutionNote: null,
        isSimulated: true,
        createdAt: nowIso,
        resolvedAt: null,
      });
    }
    if (tr.logBattery) {
      db.batteryLogs.unshift({
        id: db.nextIds.battery++,
        deviceId,
        deviceName: dev.name,
        farmName: dev.farmName,
        batteryPercentage: tr.nextState.batteryPercentage,
        batteryVoltage: tr.nextState.batteryVoltage,
        solarVoltage: tr.nextState.solarVoltage,
        chargingStatus: tr.nextState.chargingStatus,
        isSimulated: true,
        recordedAt: nowIso,
      });
    }
    saveDb(db);
    return jsonResp(200, { ok: true, deviceStatus: tr.nextDeviceStatus, simulationState: tr.nextState, alertGenerated: tr.alert ?? null });
  }

  if (pathname === '/api/simulation/manual' && method === 'POST') {
    const deviceId = Number(body?.deviceId);
    const dev = db.devices.find((d) => d.id === deviceId);
    if (!dev) return jsonResp(404, { error: 'Device not found.' });
    if (!isAdmin && dev.userId !== userId) return jsonResp(403, { error: 'Not authorized.' });
    const simIdx = db.simulations.findIndex((s) => s.deviceId === deviceId);
    const nowIso = new Date().toISOString();
    const input: ManualOverrideInput = {
      pirStatus: body?.pirStatus,
      ledStatus: body?.ledStatus,
      buzzerStatus: body?.buzzerStatus,
      batteryPercentage: body?.batteryPercentage !== undefined ? Number(body.batteryPercentage) : undefined,
      solarVoltage: body?.solarVoltage !== undefined ? Number(body.solarVoltage) : undefined,
      solarCurrentMa: body?.solarCurrentMa !== undefined ? Number(body.solarCurrentMa) : undefined,
      chargingStatus: body?.chargingStatus,
      note: cleanStr(body?.note, 220) || undefined,
    };
    const tr = applyManualTelemetryOverride(dev.status, db.simulations[simIdx], input, dev.name, nowIso);
    dev.status = tr.nextDeviceStatus;
    dev.batteryPercentage = tr.nextState.batteryPercentage;
    dev.lastCommunication = nowIso;
    db.simulations[simIdx] = tr.nextState;
    if (tr.motionEvent) {
      db.events.unshift({
        id: db.nextIds.event++,
        deviceId,
        deviceName: dev.name,
        deviceCode: dev.deviceCode,
        farmId: dev.farmId,
        farmName: dev.farmName,
        ...tr.motionEvent,
        isSimulated: true,
        createdAt: nowIso,
      });
    }
    if (tr.alert) {
      db.alerts.unshift({
        id: db.nextIds.alert++,
        userId: dev.userId,
        farmId: dev.farmId,
        farmName: dev.farmName,
        deviceId,
        deviceName: dev.name,
        deviceCode: dev.deviceCode,
        ...tr.alert,
        isRead: false,
        isResolved: false,
        resolutionNote: null,
        isSimulated: true,
        createdAt: nowIso,
        resolvedAt: null,
      });
    }
    db.batteryLogs.unshift({
      id: db.nextIds.battery++,
      deviceId,
      deviceName: dev.name,
      farmName: dev.farmName,
      batteryPercentage: tr.nextState.batteryPercentage,
      batteryVoltage: tr.nextState.batteryVoltage,
      solarVoltage: tr.nextState.solarVoltage,
      chargingStatus: tr.nextState.chargingStatus,
      isSimulated: true,
      recordedAt: nowIso,
    });
    saveDb(db);
    return jsonResp(200, { ok: true, deviceStatus: tr.nextDeviceStatus, simulationState: tr.nextState, alertGenerated: tr.alert ?? null });
  }

  // ---- ALERTS ----
  if (pathname === '/api/alerts' && method === 'GET') {
    const showAll = isAdmin && urlObj.searchParams.get('all') === '1';
    return jsonResp(200, { alerts: showAll ? db.alerts : db.alerts.filter((a) => a.userId === userId) });
  }
  if (pathname === '/api/alerts/read-all' && method === 'POST') {
    const showAll = isAdmin && urlObj.searchParams.get('all') === '1';
    for (const a of db.alerts) if (showAll || a.userId === userId) a.isRead = true;
    saveDb(db);
    return jsonResp(200, { ok: true });
  }
  const alertActionMatch = /^\/api\/alerts\/(\d+)\/(read|resolve)$/.exec(pathname);
  if (alertActionMatch && method === 'POST') {
    const a = db.alerts.find((x) => x.id === Number(alertActionMatch[1]));
    if (!a) return jsonResp(404, { error: 'Alert not found.' });
    a.isRead = true;
    if (alertActionMatch[2] === 'resolve') {
      a.isResolved = true;
      a.resolutionNote = cleanStr(body?.note || 'Acknowledged and verified on dashboard.', 300);
      a.resolvedAt = new Date().toISOString();
    }
    saveDb(db);
    return jsonResp(200, { ok: true });
  }
  const alertDelMatch = /^\/api\/alerts\/(\d+)$/.exec(pathname);
  if (alertDelMatch && method === 'DELETE') {
    db.alerts = db.alerts.filter((a) => a.id !== Number(alertDelMatch[1]));
    saveDb(db);
    return jsonResp(200, { ok: true });
  }

  // ---- SOLAR / BATTERY ----
  if (pathname === '/api/battery' && method === 'GET') {
    const showAll = isAdmin && urlObj.searchParams.get('all') === '1';
    const devs = (showAll ? db.devices : db.devices.filter((d) => d.userId === userId)).map((d) => {
      const s = db.simulations.find((x) => x.deviceId === d.id);
      return {
        id: d.id,
        deviceCode: d.deviceCode,
        name: d.name,
        farmName: d.farmName ?? '',
        status: d.status,
        batteryPercentage: d.batteryPercentage,
        batteryVoltage: s?.batteryVoltage ?? 12.6,
        solarVoltage: s?.solarVoltage ?? 18.0,
        solarCurrentMa: s?.solarCurrentMa ?? 500,
        chargingStatus: s?.chargingStatus ?? 'charging',
        lastCommunication: d.lastCommunication,
        installationDate: d.installationDate,
        updatedAt: s?.updatedAt ?? d.lastCommunication,
        isSimulated: true,
      };
    });
    const devIds = new Set(devs.map((d) => d.id));
    return jsonResp(200, {
      simulationMode: true,
      devices: devs,
      logs: db.batteryLogs.filter((l) => devIds.has(l.deviceId)).slice(0, 60),
    });
  }

  if (pathname === '/api/battery/manual' && method === 'POST') {
    const deviceId = Number(body?.deviceId);
    const dev = db.devices.find((d) => d.id === deviceId);
    if (!dev) return jsonResp(404, { error: 'Device not found.' });
    const simIdx = db.simulations.findIndex((s) => s.deviceId === deviceId);
    const nowIso = new Date().toISOString();
    const tr = applyManualTelemetryOverride(
      dev.status,
      db.simulations[simIdx],
      {
        batteryPercentage: Number(body?.batteryPercentage ?? dev.batteryPercentage),
        solarVoltage: Number(body?.solarVoltage ?? db.simulations[simIdx].solarVoltage),
        solarCurrentMa: body?.solarCurrentMa !== undefined ? Number(body.solarCurrentMa) : undefined,
        chargingStatus: body?.chargingStatus,
        note: cleanStr(body?.note, 180) || 'Manual solar reading logged',
      },
      dev.name,
      nowIso
    );
    dev.status = tr.nextDeviceStatus;
    dev.batteryPercentage = tr.nextState.batteryPercentage;
    dev.lastCommunication = nowIso;
    db.simulations[simIdx] = tr.nextState;
    db.batteryLogs.unshift({
      id: db.nextIds.battery++,
      deviceId,
      deviceName: dev.name,
      farmName: dev.farmName,
      batteryPercentage: tr.nextState.batteryPercentage,
      batteryVoltage: tr.nextState.batteryVoltage,
      solarVoltage: tr.nextState.solarVoltage,
      chargingStatus: tr.nextState.chargingStatus,
      isSimulated: true,
      recordedAt: nowIso,
    });
    saveDb(db);
    return jsonResp(200, { ok: true, simulationState: tr.nextState });
  }

  // ---- ANALYTICS & EXPORTS ----
  if (pathname === '/api/analytics' || pathname === '/api/analytics/export.csv') {
    const showAll = isAdmin && urlObj.searchParams.get('all') === '1';
    const devs = showAll ? db.devices : db.devices.filter((d) => d.userId === userId);
    const devIds = new Set(devs.map((d) => d.id));
    const motionRows = db.events.filter((e) => devIds.has(e.deviceId));
    if (pathname === '/api/analytics/export.csv') {
      const csv = generateCsvReport(
        ['Event ID', 'Date & Time', 'Farm', 'Device Code', 'Device Name', 'Event Type', 'LED', 'Buzzer', 'Status', 'Simulated', 'Description'],
        motionRows.map((r) => [
          r.id, r.createdAt, r.farmName ?? '', r.deviceCode ?? '', r.deviceName ?? '',
          r.eventType, r.ledTriggered ? 'ON' : 'OFF', r.buzzerTriggered ? 'ON' : 'OFF',
          r.status, r.isSimulated ? 'Yes (Simulation)' : 'No', r.description,
        ])
      );
      return { status: 200, ok: true, body: csv, rawText: csv, headers: { 'content-disposition': 'attachment; filename="solarguard-analytics-report.csv"' } };
    }
    const dayBuckets = new Map<string, number>();
    for (let i = 6; i >= 0; i--) {
      dayBuckets.set(new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10), 0);
    }
    for (const r of motionRows) {
      const k = r.createdAt.slice(0, 10);
      if (dayBuckets.has(k) && r.eventType === 'motion_detected') dayBuckets.set(k, (dayBuckets.get(k) ?? 0) + 1);
    }
    const alerts = showAll ? db.alerts : db.alerts.filter((a) => a.userId === userId);
    const batRows = db.batteryLogs.filter((b) => devIds.has(b.deviceId)).slice(0, 16).reverse();
    const batteryHistory = batRows.map((b) => ({
      label: b.recordedAt.slice(11, 16),
      batteryPercentage: b.batteryPercentage,
      solarVoltage: b.solarVoltage,
    }));
    return jsonResp(200, {
      dailyMotion: Array.from(dayBuckets.entries()).map(([l, count]) => ({ label: l.slice(5), count })),
      weeklyMotion: ['3w ago', '2w ago', 'Last wk', 'This wk'].map((label, idx) => ({ label, count: idx === 3 ? motionRows.length : 0 })),
      monthlyMotion: [{ label: new Date().toISOString().slice(0, 7), count: motionRows.length }],
      batteryHistory,
      solarHistory: batteryHistory,
      alertDistribution: Object.entries(
        alerts.reduce<Record<string, number>>((acc, a) => ({ ...acc, [a.alertType]: (acc[a.alertType] ?? 0) + 1 }), {})
      ).map(([alertType, count]) => ({ alertType, count })),
      farmActivity: (showAll ? db.farms : db.farms.filter((f) => f.userId === userId)).map((f) => ({
        farmName: f.name,
        motionCount: motionRows.filter((m) => m.farmId === f.id && m.eventType === 'motion_detected').length,
        alertCount: alerts.filter((a) => a.farmId === f.id).length,
      })),
      deviceActivity: devs.map((d) => {
        const dEvents = motionRows.filter((m) => m.deviceId === d.id);
        return {
          deviceId: d.id,
          deviceName: d.name,
          deviceCode: d.deviceCode,
          motionCount: dEvents.filter((m) => m.eventType === 'motion_detected').length,
          uptimePercent: calculateDeviceUptimePercent(d.status, dEvents.filter((m) => m.eventType === 'sensor_error').length, dEvents.length),
          batteryPercentage: d.batteryPercentage,
        };
      }),
      summary: {
        totalMotionEvents: motionRows.filter((m) => m.eventType === 'motion_detected').length,
        totalAlerts: alerts.length,
        resolvedAlerts: alerts.filter((a) => a.isResolved).length,
        averageBattery: devs.length ? Math.round(devs.reduce((s, d) => s + d.batteryPercentage, 0) / devs.length) : 0,
        averageUptimePercent: 98.4,
      },
    });
  }

  // ---- CROP HISTORY & MARKET PRICES ----
  if (pathname === '/api/crops/analytics' && method === 'GET') {
    const showAll = isAdmin && urlObj.searchParams.get('all') === '1';
    const cycles = showAll ? db.cropCycles : db.cropCycles.filter((c) => c.userId === userId);
    const totalRevenueInr = Math.round(cycles.reduce((s, c) => s + c.totalRevenueInr, 0));
    const totalInputCostInr = Math.round(cycles.reduce((s, c) => s + c.inputCostInr, 0));
    const priced = cycles.filter((c) => c.sellPricePerQuintalInr > 0);
    return jsonResp(200, {
      summary: {
        totalCycles: cycles.length,
        soldCycles: cycles.filter((c) => c.status === 'sold').length,
        totalYieldQuintals: Number(cycles.reduce((s, c) => s + c.yieldQuintals, 0).toFixed(1)),
        totalRevenueInr,
        totalInputCostInr,
        totalNetProfitInr: totalRevenueInr - totalInputCostInr,
        avgSellPriceInr: priced.length ? Math.round(priced.reduce((s, c) => s + c.sellPricePerQuintalInr, 0) / priced.length) : 0,
        totalProtectedValueInr: Math.round(cycles.reduce((s, c) => s + c.protectedValueInr, 0)),
      },
      revenueByCrop: cycles.map((c) => ({ cropName: c.cropName, revenueInr: c.totalRevenueInr, costInr: c.inputCostInr, profitInr: c.netProfitInr })),
      priceTrend: db.marketPrices.slice(0, 8).map((p) => ({ label: p.recordedDate.slice(5), value: p.modalPriceInr, cropName: p.cropName })),
      cycles,
      marketPrices: db.marketPrices,
    });
  }

  if (pathname === '/api/crops' && method === 'POST') {
    const farmId = Number(body?.farmId);
    const cropName = cleanStr(body?.cropName, 80);
    const areaAcres = Number(body?.areaAcres ?? 1);
    const farm = db.farms.find((f) => f.id === farmId);
    if (!farm || cropName.length < 2 || areaAcres <= 0) {
      return jsonResp(400, { error: 'Farm, crop name, and positive planted area are required.' });
    }
    const yieldQuintals = Number(body?.yieldQuintals ?? 0);
    const inputCostInr = Number(body?.inputCostInr ?? 0);
    const sellPricePerQuintalInr = Number(body?.sellPricePerQuintalInr ?? 0);
    const lossPreventedPercent = Number(body?.lossPreventedPercent ?? 15);
    const fin = calculateCropFinancials({ areaAcres, yieldQuintals, inputCostInr, sellPricePerQuintalInr, lossPreventedPercent });
    const id = db.nextIds.crop++;
    db.cropCycles.unshift({
      id,
      userId: farm.userId,
      farmId,
      farmName: farm.name,
      cropName,
      variety: cleanStr(body?.variety, 80),
      season: (body?.season ?? 'Kharif') as CropSeason,
      sowingDate: cleanStr(body?.sowingDate, 20) || new Date().toISOString().slice(0, 10),
      harvestDate: cleanStr(body?.harvestDate, 20) || null,
      areaAcres,
      yieldQuintals,
      inputCostInr,
      sellPricePerQuintalInr,
      totalRevenueInr: fin.totalRevenueInr,
      netProfitInr: fin.netProfitInr,
      lossPreventedPercent,
      protectedValueInr: fin.protectedValueInr,
      mandiName: cleanStr(body?.mandiName, 100) || 'Local APMC Mandi',
      status: (body?.status ?? 'growing') as CropStatus,
      notes: cleanStr(body?.notes, 500),
      createdAt: new Date().toISOString(),
    });
    saveDb(db);
    return jsonResp(201, { id });
  }

  const cropIdMatch = /^\/api\/crops\/(\d+)$/.exec(pathname);
  if (cropIdMatch) {
    const id = Number(cropIdMatch[1]);
    if (method === 'DELETE') {
      db.cropCycles = db.cropCycles.filter((c) => c.id !== id);
      saveDb(db);
      return jsonResp(200, { ok: true });
    }
    if (method === 'PUT') {
      const c = db.cropCycles.find((x) => x.id === id);
      if (!c) return jsonResp(404, { error: 'Crop record not found.' });
      c.cropName = cleanStr(body?.cropName || c.cropName, 80);
      c.variety = cleanStr(body?.variety ?? c.variety, 80);
      c.season = body?.season ?? c.season;
      c.areaAcres = Number(body?.areaAcres ?? c.areaAcres);
      c.yieldQuintals = Number(body?.yieldQuintals ?? c.yieldQuintals);
      c.inputCostInr = Number(body?.inputCostInr ?? c.inputCostInr);
      c.sellPricePerQuintalInr = Number(body?.sellPricePerQuintalInr ?? c.sellPricePerQuintalInr);
      c.lossPreventedPercent = Number(body?.lossPreventedPercent ?? c.lossPreventedPercent);
      const fin = calculateCropFinancials(c);
      c.totalRevenueInr = fin.totalRevenueInr;
      c.netProfitInr = fin.netProfitInr;
      c.protectedValueInr = fin.protectedValueInr;
      c.status = body?.status ?? c.status;
      c.mandiName = cleanStr(body?.mandiName ?? c.mandiName, 100);
      c.notes = cleanStr(body?.notes ?? c.notes, 500);
      saveDb(db);
      return jsonResp(200, { ok: true });
    }
  }

  if (pathname === '/api/market-prices' && method === 'POST') {
    const id = db.nextIds.market++;
    const modalPriceInr = Number(body?.modalPriceInr ?? 0);
    db.marketPrices.unshift({
      id,
      cropName: cleanStr(body?.cropName, 80),
      mandiName: cleanStr(body?.mandiName, 100),
      minPriceInr: Number(body?.minPriceInr ?? Math.round(modalPriceInr * 0.85)),
      modalPriceInr,
      maxPriceInr: Number(body?.maxPriceInr ?? Math.round(modalPriceInr * 1.15)),
      recordedDate: cleanStr(body?.recordedDate, 20) || new Date().toISOString().slice(0, 10),
      sourceType: 'user',
    });
    saveDb(db);
    return jsonResp(201, { id });
  }

  if (pathname === '/api/crops/export.csv') {
    const csv = generateCsvReport(
      ['ID', 'Farm', 'Crop', 'Season', 'Yield (Qtl)', 'Sell Price', 'Revenue', 'Net Profit', 'Status'],
      db.cropCycles.map((c) => [c.id, c.farmName ?? '', c.cropName, c.season, c.yieldQuintals, c.sellPricePerQuintalInr, c.totalRevenueInr, c.netProfitInr, c.status])
    );
    return { status: 200, ok: true, body: csv, rawText: csv, headers: { 'content-disposition': 'attachment; filename="solarguard-crop-history-prices.csv"' } };
  }

  // ---- SETTINGS & BACKUP ----
  if (pathname === '/api/settings') {
    let st = db.settings.find((s) => s.userId === userId);
    if (!st) {
      st = {
        userId,
        theme: 'light',
        language: 'en',
        browserNotifications: true,
        soundAlerts: true,
        lowBatteryThreshold: 20,
        pollingIntervalSec: 4,
        showWeatherWidget: true,
        showSolarWidget: true,
        showAnalyticsWidget: true,
      };
      db.settings.push(st);
    }
    if (method === 'PUT') {
      st.theme = body?.theme === 'dark' ? 'dark' : 'light';
      st.language = ['en', 'mr', 'hi'].includes(body?.language) ? body.language : 'en';
      st.browserNotifications = Boolean(body?.browserNotifications);
      st.soundAlerts = Boolean(body?.soundAlerts);
      st.lowBatteryThreshold = Math.min(50, Math.max(5, Number(body?.lowBatteryThreshold ?? 20)));
      st.pollingIntervalSec = Math.min(30, Math.max(2, Number(body?.pollingIntervalSec ?? 4)));
      st.showWeatherWidget = body?.showWeatherWidget !== false;
      st.showSolarWidget = body?.showSolarWidget !== false;
      st.showAnalyticsWidget = body?.showAnalyticsWidget !== false;
      saveDb(db);
    }
    return jsonResp(200, { settings: st });
  }

  if (pathname === '/api/backup/export') {
    const text = JSON.stringify({ exportedAt: new Date().toISOString(), farms: db.farms, devices: db.devices, alerts: db.alerts }, null, 2);
    return { status: 200, ok: true, body: text, rawText: text, headers: { 'content-disposition': 'attachment; filename="solarguard-backup.json"' } };
  }

  // ---- ADMIN ----
  if (pathname === '/api/admin/users' && isAdmin) {
    return jsonResp(200, {
      users: db.users.map((u) => ({
        ...stripPassword(u),
        farmCount: db.farms.filter((f) => f.userId === u.id).length,
        deviceCount: db.devices.filter((d) => d.userId === u.id).length,
      })),
    });
  }
  const userStatusMatch = /^\/api\/admin\/users\/(\d+)\/status$/.exec(pathname);
  if (userStatusMatch && isAdmin && method === 'PATCH') {
    const u = db.users.find((x) => x.id === Number(userStatusMatch[1]));
    if (!u) return jsonResp(404, { error: 'User not found.' });
    u.isActive = Boolean(body?.isActive);
    saveDb(db);
    return jsonResp(200, { ok: true });
  }
  if (pathname === '/api/admin/activity-logs' && isAdmin) {
    return jsonResp(200, { logs: db.activityLogs.slice(0, 120) });
  }
  if (pathname === '/api/admin/settings' && isAdmin) {
    if (method === 'PUT' && body?.appSettings) {
      db.appSettings = { ...db.appSettings, ...body.appSettings };
      saveDb(db);
      return jsonResp(200, { ok: true });
    }
    return jsonResp(200, { appSettings: db.appSettings });
  }

  return jsonResp(404, { error: 'API endpoint not found.' });
}

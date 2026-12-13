import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { db, initDatabase } from './server/db.ts';
import {
  attachSession,
  checkRateLimit,
  cleanText,
  clearSessionCookie,
  createSessionToken,
  extractSessionToken,
  hashPassword,
  requireAdmin,
  requireAuth,
  setSessionCookie,
  verifyPassword,
  type AuthenticatedRequest,
} from './server/security.ts';
import {
  applyManualTelemetryOverride,
  applySimulationAction,
  calculateCropFinancials,
  calculateDeviceUptimePercent,
  generateCsvReport,
  validatePasswordStrength,
} from './src/shared/simulationRules.ts';
import type {
  CropSeason,
  CropStatus,
  DeviceControlMode,
  DeviceStatus,
  ManualOverrideInput,
  PirSensitivity,
  SimulationAction,
  SimulationState,
  UserRole,
  WeatherSnapshot,
} from './src/shared/types.ts';

initDatabase();

const app = express();
const PORT = 3000;

app.set('trust proxy', 1);
app.use(cookieParser());
app.use(express.json({ limit: '2mb' }));

// Reconstruct original /api/... path when Vercel rewrites /api/(.*) -> /api/index?__sg_path=$1
app.use((req, _res, next) => {
  const sgPath = req.query?.__sg_path;
  if (typeof sgPath === 'string') {
    const cleanPath = sgPath.replace(/^\/+/, '');
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(req.query)) {
      if (k === '__sg_path') continue;
      if (Array.isArray(v)) {
        for (const item of v) params.append(k, String(item));
      } else if (v !== undefined) {
        params.append(k, String(v));
      }
    }
    const qs = params.toString();
    req.url = `/api/${cleanPath}${qs ? `?${qs}` : ''}`;
  }
  next();
});

app.use(attachSession);

// Basic security headers
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  next();
});

function logActivity(
  userId: number | null,
  action: string,
  entityType: string,
  entityId: number | null,
  details: string
): void {
  db.prepare(
    `INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details) VALUES (?, ?, ?, ?, ?)`
  ).run(userId, action, entityType, entityId, details);
}

function mapUserRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    fullName: String(row.full_name),
    email: String(row.email),
    phone: String(row.phone ?? ''),
    role: row.role as UserRole,
    isActive: Boolean(row.is_active),
    emailVerified: Boolean(row.email_verified),
    avatarUrl: row.avatar_url ? String(row.avatar_url) : null,
    createdAt: String(row.created_at),
  };
}

function mapSettingsRow(row: Record<string, unknown>) {
  return {
    userId: Number(row.user_id),
    theme: (row.theme === 'dark' ? 'dark' : 'light') as 'light' | 'dark',
    language: (['en', 'mr', 'hi'].includes(String(row.language))
      ? String(row.language)
      : 'en') as 'en' | 'mr' | 'hi',
    browserNotifications: Boolean(row.browser_notifications),
    soundAlerts: Boolean(row.sound_alerts),
    lowBatteryThreshold: Number(row.low_battery_threshold ?? 20),
    pollingIntervalSec: Number(row.polling_interval_sec ?? 4),
    showWeatherWidget: Boolean(row.show_weather_widget),
    showSolarWidget: Boolean(row.show_solar_widget),
    showAnalyticsWidget: Boolean(row.show_analytics_widget),
  };
}

function mapSimRow(row: Record<string, unknown>): SimulationState {
  return {
    deviceId: Number(row.device_id),
    pirStatus: row.pir_status as SimulationState['pirStatus'],
    ledStatus: row.led_status as 'ON' | 'OFF',
    buzzerStatus: row.buzzer_status as 'ON' | 'OFF',
    chargingStatus: row.charging_status as SimulationState['chargingStatus'],
    batteryPercentage: Number(row.battery_percentage),
    batteryVoltage: Number(row.battery_voltage),
    solarVoltage: Number(row.solar_voltage),
    solarCurrentMa: Number(row.solar_current_ma),
    dailyDetections: Number(row.daily_detections),
    lastDetectionAt: row.last_detection_at ? String(row.last_detection_at) : null,
    updatedAt: String(row.updated_at),
    isSimulated: true,
  };
}

// ======================= AUTH ROUTES =======================

app.get('/api/auth/me', (req: AuthenticatedRequest, res) => {
  if (!req.session) {
    res.json({ authenticated: false, user: null, settings: null, csrfToken: null });
    return;
  }
  const userRow = db
    .prepare(
      `SELECT id, full_name, email, phone, role, is_active, email_verified, avatar_url, created_at
       FROM users WHERE id = ?`
    )
    .get(req.session.userId) as Record<string, unknown> | undefined;

  if (!userRow || !userRow.is_active) {
    clearSessionCookie(req, res);
    res.json({ authenticated: false, user: null, settings: null, csrfToken: null, sessionToken: null });
    return;
  }

  let settingsRow = db
    .prepare(`SELECT * FROM user_settings WHERE user_id = ?`)
    .get(req.session.userId) as Record<string, unknown> | undefined;

  if (!settingsRow) {
    db.prepare(`INSERT INTO user_settings (user_id) VALUES (?)`).run(req.session.userId);
    settingsRow = db
      .prepare(`SELECT * FROM user_settings WHERE user_id = ?`)
      .get(req.session.userId) as Record<string, unknown>;
  }

  res.json({
    authenticated: true,
    user: mapUserRow(userRow),
    settings: mapSettingsRow(settingsRow),
    csrfToken: req.session.csrfToken,
    sessionToken: extractSessionToken(req) ?? null,
  });
});

app.post('/api/auth/login', (req, res) => {
  const ipKey = `login:${req.ip}`;
  if (!checkRateLimit(ipKey, 25, 60_000)) {
    res.status(429).json({ error: 'Too many login attempts. Please wait a minute and try again.' });
    return;
  }

  const email = cleanText(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!email || !password) {
    res.status(400).json({ error: 'Email and password are required.' });
    return;
  }

  const userRow = db
    .prepare(`SELECT * FROM users WHERE LOWER(email) = ?`)
    .get(email) as Record<string, unknown> | undefined;

  if (!userRow || !verifyPassword(password, String(userRow.password_hash))) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  if (!userRow.is_active) {
    res.status(403).json({ error: 'Your account has been deactivated by an administrator.' });
    return;
  }

  const userId = Number(userRow.id);
  const role = userRow.role as UserRole;
  const { token, payload } = createSessionToken(userId, role);
  setSessionCookie(req, res, token);

  logActivity(userId, 'USER_LOGIN', 'user', userId, `Signed in as ${role}.`);

  const settingsRow = db
    .prepare(`SELECT * FROM user_settings WHERE user_id = ?`)
    .get(userId) as Record<string, unknown>;

  res.json({
    user: mapUserRow(userRow),
    settings: settingsRow ? mapSettingsRow(settingsRow) : null,
    csrfToken: payload.csrfToken,
    sessionToken: token,
  });
});

app.post('/api/auth/register', (req, res) => {
  const ipKey = `register:${req.ip}`;
  if (!checkRateLimit(ipKey, 15, 60_000)) {
    res.status(429).json({ error: 'Too many registration requests. Please try again shortly.' });
    return;
  }

  const fullName = cleanText(req.body?.fullName, 100);
  const email = cleanText(req.body?.email, 160).toLowerCase();
  const phone = cleanText(req.body?.phone, 30);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }

  const strength = validatePasswordStrength(password);
  if (!strength.valid) {
    res.status(400).json({ error: strength.errors.join(' ') });
    return;
  }

  const exists = db.prepare(`SELECT id FROM users WHERE LOWER(email) = ?`).get(email);
  if (exists) {
    res.status(409).json({ error: 'An account with this email already exists.' });
    return;
  }

  // Strictly enforce farmer role on public registration regardless of client payload
  const passwordHash = hashPassword(password);
  let newUserId = 0;

  db.exec('BEGIN');
  try {
    const info = db
      .prepare(
        `INSERT INTO users (full_name, email, phone, password_hash, role, is_active, email_verified)
         VALUES (?, ?, ?, ?, 'farmer', 1, 1)`
      )
      .run(fullName, email, phone, passwordHash);
    newUserId = Number(info.lastInsertRowid);
    db.prepare(`INSERT INTO user_settings (user_id) VALUES (?)`).run(newUserId);
    logActivity(newUserId, 'USER_REGISTERED', 'user', newUserId, 'New farmer account registered.');
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  const { token, payload } = createSessionToken(newUserId, 'farmer');
  setSessionCookie(req, res, token);

  const userRow = db
    .prepare(
      `SELECT id, full_name, email, phone, role, is_active, email_verified, avatar_url, created_at
       FROM users WHERE id = ?`
    )
    .get(newUserId) as Record<string, unknown>;
  const settingsRow = db
    .prepare(`SELECT * FROM user_settings WHERE user_id = ?`)
    .get(newUserId) as Record<string, unknown>;

  res.status(201).json({
    user: mapUserRow(userRow),
    settings: mapSettingsRow(settingsRow),
    csrfToken: payload.csrfToken,
    sessionToken: token,
  });
});

app.post('/api/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  logActivity(req.session!.userId, 'USER_LOGOUT', 'user', req.session!.userId, 'Signed out.');
  clearSessionCookie(req, res);
  res.json({ ok: true });
});

app.post('/api/auth/forgot-password', (req, res) => {
  const email = cleanText(req.body?.email, 160).toLowerCase();
  if (!email) {
    res.status(400).json({ error: 'Email address is required.' });
    return;
  }
  const userRow = db
    .prepare(`SELECT id, email FROM users WHERE LOWER(email) = ?`)
    .get(email) as { id: number; email: string } | undefined;

  if (!userRow) {
    res.json({
      ok: true,
      message: 'If that email exists in our records, a password reset token has been generated.',
    });
    return;
  }

  const rawToken = crypto.randomBytes(24).toString('hex');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 30 * 60 * 1000).toISOString();

  db.prepare(
    `INSERT INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)`
  ).run(userRow.id, tokenHash, expiresAt);
  logActivity(userRow.id, 'PASSWORD_RESET_REQUESTED', 'user', userRow.id, 'Generated password reset token.');

  res.json({
    ok: true,
    message:
      'Password reset token generated (local evaluation mode: use the token below to complete reset).',
    demoResetToken: rawToken,
  });
});

app.post('/api/auth/reset-password', (req, res) => {
  const rawToken = cleanText(req.body?.token, 128);
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';
  if (!rawToken) {
    res.status(400).json({ error: 'Reset token is required.' });
    return;
  }
  const strength = validatePasswordStrength(newPassword);
  if (!strength.valid) {
    res.status(400).json({ error: strength.errors.join(' ') });
    return;
  }

  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const resetRow = db
    .prepare(
      `SELECT id, user_id, expires_at, used FROM password_resets WHERE token_hash = ?`
    )
    .get(tokenHash) as { id: number; user_id: number; expires_at: string; used: number } | undefined;

  if (!resetRow || resetRow.used || new Date(resetRow.expires_at).getTime() < Date.now()) {
    res.status(400).json({ error: 'Invalid or expired password reset token.' });
    return;
  }

  const newHash = hashPassword(newPassword);
  db.exec('BEGIN');
  try {
    db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(newHash, resetRow.user_id);
    db.prepare(`UPDATE password_resets SET used = 1 WHERE id = ?`).run(resetRow.id);
    logActivity(resetRow.user_id, 'PASSWORD_RESET_COMPLETED', 'user', resetRow.user_id, 'Password updated via reset token.');
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ ok: true, message: 'Password has been reset successfully. You may now sign in.' });
});

app.put('/api/auth/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const fullName = cleanText(req.body?.fullName, 100);
  const phone = cleanText(req.body?.phone, 30);
  const avatarUrl =
    typeof req.body?.avatarUrl === 'string' && req.body.avatarUrl.startsWith('data:image/')
      ? req.body.avatarUrl.slice(0, 300_000)
      : undefined;

  if (fullName.length < 2) {
    res.status(400).json({ error: 'Full name must be at least 2 characters.' });
    return;
  }

  if (avatarUrl !== undefined) {
    db.prepare(`UPDATE users SET full_name = ?, phone = ?, avatar_url = ? WHERE id = ?`).run(
      fullName,
      phone,
      avatarUrl,
      userId
    );
  } else {
    db.prepare(`UPDATE users SET full_name = ?, phone = ? WHERE id = ?`).run(
      fullName,
      phone,
      userId
    );
  }

  logActivity(userId, 'PROFILE_UPDATED', 'user', userId, 'Updated profile details.');
  const updated = db
    .prepare(
      `SELECT id, full_name, email, phone, role, is_active, email_verified, avatar_url, created_at FROM users WHERE id = ?`
    )
    .get(userId) as Record<string, unknown>;
  res.json({ user: mapUserRow(updated) });
});

app.post('/api/auth/change-password', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const currentPassword = typeof req.body?.currentPassword === 'string' ? req.body.currentPassword : '';
  const newPassword = typeof req.body?.newPassword === 'string' ? req.body.newPassword : '';

  const userRow = db
    .prepare(`SELECT id, role, password_hash FROM users WHERE id = ?`)
    .get(userId) as { id: number; role: UserRole; password_hash: string } | undefined;

  if (!userRow || !verifyPassword(currentPassword, userRow.password_hash)) {
    res.status(400).json({ error: 'Current password is incorrect.' });
    return;
  }
  const strength = validatePasswordStrength(newPassword);
  if (!strength.valid) {
    res.status(400).json({ error: strength.errors.join(' ') });
    return;
  }

  db.prepare(`UPDATE users SET password_hash = ? WHERE id = ?`).run(hashPassword(newPassword), userId);
  logActivity(userId, 'PASSWORD_CHANGED', 'user', userId, 'Changed account password.');

  // Regenerate session token after password change
  const { token, payload } = createSessionToken(userId, userRow.role);
  setSessionCookie(req, res, token);

  res.json({ ok: true, csrfToken: payload.csrfToken, sessionToken: token });
});

// ======================= PUBLIC CONTACT & WEATHER =======================

app.post('/api/contact', (req, res) => {
  const fullName = cleanText(req.body?.fullName, 100);
  const email = cleanText(req.body?.email, 160);
  const subject = cleanText(req.body?.subject, 160);
  const message = cleanText(req.body?.message, 1500);

  if (fullName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || message.length < 10) {
    res.status(400).json({ error: 'Please provide your name, valid email, and a message (min 10 chars).' });
    return;
  }

  db.prepare(
    `INSERT INTO contact_inquiries (full_name, email, subject, message) VALUES (?, ?, ?, ?)`
  ).run(fullName, email, subject || 'General Inquiry', message);

  res.status(201).json({ ok: true, message: 'Thank you! Your inquiry has been recorded.' });
});

app.get('/api/weather', requireAuth, async (req: AuthenticatedRequest, res) => {
  const lat = Number(req.query.lat ?? 19.9975);
  const lon = Number(req.query.lon ?? 73.7898);
  const locationName = cleanText(req.query.name, 80) || 'Nashik Agricultural Zone';

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3500);
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,shortwave_radiation,weather_code&timezone=auto`;
    const resp = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (resp.ok) {
      const json = (await resp.json()) as {
        current?: {
          temperature_2m?: number;
          relative_humidity_2m?: number;
          wind_speed_10m?: number;
          shortwave_radiation?: number;
          weather_code?: number;
        };
      };
      const cur = json.current;
      if (cur && typeof cur.temperature_2m === 'number') {
        const code = cur.weather_code ?? 0;
        const condition =
          code === 0
            ? 'Clear Sky'
            : code <= 3
              ? 'Partly Cloudy'
              : code <= 48
                ? 'Mist / Fog'
                : code <= 67
                  ? 'Light Rain'
                  : 'Showers / Storm';
        const payload: WeatherSnapshot = {
          locationName,
          temperatureC: Number(cur.temperature_2m.toFixed(1)),
          humidityPercent: Math.round(cur.relative_humidity_2m ?? 52),
          windSpeedKmh: Number((cur.wind_speed_10m ?? 9.5).toFixed(1)),
          solarRadiationWm2: Math.round(cur.shortwave_radiation ?? 680),
          condition,
          fetchedAt: new Date().toISOString(),
          isSupplementary: true,
          source: 'open-meteo',
        };
        res.json(payload);
        return;
      }
    }
  } catch {
    // Graceful offline fallback below
  }

  const fallback: WeatherSnapshot = {
    locationName,
    temperatureC: 28.4,
    humidityPercent: 48,
    windSpeedKmh: 11.2,
    solarRadiationWm2: 720,
    condition: 'Clear Daylight (Cached Baseline)',
    fetchedAt: new Date().toISOString(),
    isSupplementary: true,
    source: 'fallback',
  };
  res.json(fallback);
});

// ======================= DASHBOARD =======================

app.get('/api/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const scopeAll = isAdmin && req.query.scope === 'admin';

  const farmFilter = scopeAll ? '' : 'WHERE user_id = ?';
  const farmParams = scopeAll ? [] : [userId];

  const totalFarms = Number(
    (db.prepare(`SELECT COUNT(*) as c FROM farms ${farmFilter}`).get(...farmParams) as { c: number }).c
  );

  const devicesRows = db
    .prepare(
      `SELECT d.id, d.status, d.battery_percentage, d.last_communication, s.pir_status
       FROM devices d
       LEFT JOIN simulation_states s ON s.device_id = d.id
       ${scopeAll ? '' : 'WHERE d.user_id = ?'}`
    )
    .all(...farmParams) as Record<string, unknown>[];

  const totalDevices = devicesRows.length;
  const connectedDevices = devicesRows.filter((d) => d.status !== 'offline').length;
  const offlineDevices = devicesRows.filter((d) => d.status === 'offline').length;
  const avgBatteryLevel =
    totalDevices > 0
      ? Math.round(
          devicesRows.reduce((acc, d) => acc + Number(d.battery_percentage ?? 0), 0) / totalDevices
        )
      : 0;

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const motionEventsToday = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM motion_events m
           JOIN devices d ON d.id = m.device_id
           WHERE m.event_type = 'motion_detected'
             AND substr(m.created_at, 1, 10) = ?
             ${scopeAll ? '' : 'AND d.user_id = ?'}`
        )
        .get(...(scopeAll ? [todayPrefix] : [todayPrefix, userId])) as { c: number }
    ).c
  );

  const unreadAlerts = Number(
    (
      db
        .prepare(
          `SELECT COUNT(*) as c FROM alerts WHERE is_read = 0 ${scopeAll ? '' : 'AND user_id = ?'}`
        )
        .get(...farmParams) as { c: number }
    ).c
  );

  const recentRows = db
    .prepare(
      `SELECT m.*, d.name as device_name, d.device_code, f.name as farm_name
       FROM motion_events m
       JOIN devices d ON d.id = m.device_id
       JOIN farms f ON f.id = m.farm_id
       ${scopeAll ? '' : 'WHERE d.user_id = ?'}
       ORDER BY m.created_at DESC
       LIMIT 10`
    )
    .all(...farmParams) as Record<string, unknown>[];

  const recentActivity = recentRows.map((r) => ({
    id: Number(r.id),
    deviceId: Number(r.device_id),
    deviceName: String(r.device_name),
    deviceCode: String(r.device_code),
    farmId: Number(r.farm_id),
    farmName: String(r.farm_name),
    eventType: r.event_type as 'motion_detected' | 'no_motion' | 'sensor_error' | 'system_reset',
    description: String(r.description),
    ledTriggered: Boolean(r.led_triggered),
    buzzerTriggered: Boolean(r.buzzer_triggered),
    status: r.status as 'active' | 'cleared' | 'attention',
    isSimulated: Boolean(r.is_simulated),
    createdAt: String(r.created_at),
  }));

  const anyActiveMotion = devicesRows.some((d) => d.pir_status === 'motion_detected');
  const anyAttention = devicesRows.some(
    (d) => d.status === 'sensor_error' || d.status === 'low_battery' || d.status === 'maintenance_required'
  );
  const overallStatus =
    totalDevices > 0 && connectedDevices === 0
      ? 'offline'
      : anyActiveMotion
        ? 'alert'
        : anyAttention
          ? 'attention'
          : 'protected';

  const extraAdmin = scopeAll
    ? {
        totalFarmers: Number(
          (db.prepare(`SELECT COUNT(*) as c FROM users WHERE role = 'farmer'`).get() as { c: number }).c
        ),
        totalMotionEvents: Number(
          (
            db
              .prepare(`SELECT COUNT(*) as c FROM motion_events WHERE event_type = 'motion_detected'`)
              .get() as { c: number }
          ).c
        ),
        totalAlerts: Number((db.prepare(`SELECT COUNT(*) as c FROM alerts`).get() as { c: number }).c),
      }
    : {};

  res.json({
    totalFarms,
    totalDevices,
    motionEventsToday,
    unreadAlerts,
    avgBatteryLevel,
    connectedDevices,
    offlineDevices,
    ...extraAdmin,
    latestMotionEvent: recentActivity[0] ?? null,
    overallStatus,
    lastActivityAt: recentActivity[0]?.createdAt ?? null,
    recentActivity,
  });
});

// ======================= FARMS CRUD =======================

app.get('/api/farms', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const showAll = isAdmin && req.query.all === '1';

  const rows = db
    .prepare(
      `SELECT f.*, u.full_name as farmer_name,
        (SELECT COUNT(*) FROM devices d WHERE d.farm_id = f.id) as device_count,
        (SELECT COUNT(*) FROM alerts a WHERE a.farm_id = f.id AND a.is_read = 0) as unread_alert_count,
        (SELECT COALESCE(ROUND(AVG(d.battery_percentage)), 0) FROM devices d WHERE d.farm_id = f.id) as avg_battery
       FROM farms f
       JOIN users u ON u.id = f.user_id
       ${showAll ? '' : 'WHERE f.user_id = ?'}
       ORDER BY f.created_at DESC`
    )
    .all(...(showAll ? [] : [userId])) as Record<string, unknown>[];

  res.json({
    farms: rows.map((r) => ({
      id: Number(r.id),
      userId: Number(r.user_id),
      farmerName: String(r.farmer_name),
      name: String(r.name),
      location: String(r.location),
      cropType: String(r.crop_type),
      sizeAcres: Number(r.size_acres),
      description: String(r.description),
      status: r.status as 'active' | 'inactive',
      latitude: Number(r.latitude),
      longitude: Number(r.longitude),
      createdAt: String(r.created_at),
      deviceCount: Number(r.device_count ?? 0),
      unreadAlertCount: Number(r.unread_alert_count ?? 0),
      avgBattery: Number(r.avg_battery ?? 0),
    })),
  });
});

app.get('/api/farms/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const farmId = Number(req.params.id);
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';

  const farmRow = db
    .prepare(
      `SELECT f.*, u.full_name as farmer_name FROM farms f JOIN users u ON u.id = f.user_id WHERE f.id = ?`
    )
    .get(farmId) as Record<string, unknown> | undefined;

  if (!farmRow) {
    res.status(404).json({ error: 'Farm not found.' });
    return;
  }
  if (!isAdmin && Number(farmRow.user_id) !== userId) {
    res.status(403).json({ error: 'Access denied to this farm record.' });
    return;
  }

  const devicesRows = db
    .prepare(
      `SELECT d.*, s.pir_status, s.led_status, s.buzzer_status, s.charging_status, s.battery_voltage, s.solar_voltage, s.solar_current_ma, s.daily_detections, s.last_detection_at, s.updated_at as sim_updated_at
       FROM devices d
       LEFT JOIN simulation_states s ON s.device_id = d.id
       WHERE d.farm_id = ?
       ORDER BY d.id ASC`
    )
    .all(farmId) as Record<string, unknown>[];

  const eventsRows = db
    .prepare(
      `SELECT m.*, d.name as device_name, d.device_code
       FROM motion_events m
       JOIN devices d ON d.id = m.device_id
       WHERE m.farm_id = ?
       ORDER BY m.created_at DESC
       LIMIT 20`
    )
    .all(farmId) as Record<string, unknown>[];

  const alertsRows = db
    .prepare(
      `SELECT a.*, d.name as device_name, d.device_code
       FROM alerts a
       LEFT JOIN devices d ON d.id = a.device_id
       WHERE a.farm_id = ?
       ORDER BY a.created_at DESC
       LIMIT 20`
    )
    .all(farmId) as Record<string, unknown>[];

  res.json({
    farm: {
      id: Number(farmRow.id),
      userId: Number(farmRow.user_id),
      farmerName: String(farmRow.farmer_name),
      name: String(farmRow.name),
      location: String(farmRow.location),
      cropType: String(farmRow.crop_type),
      sizeAcres: Number(farmRow.size_acres),
      description: String(farmRow.description),
      status: farmRow.status as 'active' | 'inactive',
      latitude: Number(farmRow.latitude),
      longitude: Number(farmRow.longitude),
      createdAt: String(farmRow.created_at),
    },
    devices: devicesRows.map((d) => ({
      id: Number(d.id),
      deviceCode: String(d.device_code),
      name: String(d.name),
      farmId: Number(d.farm_id),
      userId: Number(d.user_id),
      hardwareType: String(d.hardware_type),
      installationDate: String(d.installation_date),
      status: d.status as DeviceStatus,
      batteryPercentage: Number(d.battery_percentage),
      lastCommunication: String(d.last_communication),
      description: String(d.description),
      createdAt: String(d.created_at),
      simulationState: d.pir_status
        ? {
            deviceId: Number(d.id),
            pirStatus: d.pir_status,
            ledStatus: d.led_status,
            buzzerStatus: d.buzzer_status,
            chargingStatus: d.charging_status,
            batteryPercentage: Number(d.battery_percentage),
            batteryVoltage: Number(d.battery_voltage),
            solarVoltage: Number(d.solar_voltage),
            solarCurrentMa: Number(d.solar_current_ma),
            dailyDetections: Number(d.daily_detections),
            lastDetectionAt: d.last_detection_at ? String(d.last_detection_at) : null,
            updatedAt: String(d.sim_updated_at),
            isSimulated: true,
          }
        : undefined,
    })),
    events: eventsRows.map((r) => ({
      id: Number(r.id),
      deviceId: Number(r.device_id),
      deviceName: String(r.device_name),
      deviceCode: String(r.device_code),
      farmId: Number(r.farm_id),
      eventType: r.event_type,
      description: String(r.description),
      ledTriggered: Boolean(r.led_triggered),
      buzzerTriggered: Boolean(r.buzzer_triggered),
      status: r.status,
      isSimulated: Boolean(r.is_simulated),
      createdAt: String(r.created_at),
    })),
    alerts: alertsRows.map((a) => ({
      id: Number(a.id),
      userId: Number(a.user_id),
      farmId: a.farm_id ? Number(a.farm_id) : null,
      deviceId: a.device_id ? Number(a.device_id) : null,
      deviceName: a.device_name ? String(a.device_name) : undefined,
      alertType: String(a.alert_type),
      severity: a.severity,
      description: String(a.description),
      isRead: Boolean(a.is_read),
      isResolved: Boolean(a.is_resolved),
      resolutionNote: a.resolution_note ? String(a.resolution_note) : null,
      isSimulated: Boolean(a.is_simulated),
      createdAt: String(a.created_at),
      resolvedAt: a.resolved_at ? String(a.resolved_at) : null,
    })),
  });
});

app.post('/api/farms', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const name = cleanText(req.body?.name, 120);
  const location = cleanText(req.body?.location, 160);
  const cropType = cleanText(req.body?.cropType, 120);
  const sizeAcres = Number(req.body?.sizeAcres ?? 0);
  const description = cleanText(req.body?.description, 600);
  const status = req.body?.status === 'inactive' ? 'inactive' : 'active';
  const latitude = Number(req.body?.latitude ?? 19.9975);
  const longitude = Number(req.body?.longitude ?? 73.7898);

  if (name.length < 2 || location.length < 2 || cropType.length < 2 || sizeAcres <= 0) {
    res.status(400).json({ error: 'Farm name, location, crop type, and positive size (acres) are required.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO farms (user_id, name, location, crop_type, size_acres, description, status, latitude, longitude)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(userId, name, location, cropType, sizeAcres, description, status, latitude, longitude);

  const newId = Number(info.lastInsertRowid);
  logActivity(userId, 'FARM_CREATED', 'farm', newId, `Added farm "${name}" (${cropType}).`);
  res.status(201).json({ id: newId });
});

app.put('/api/farms/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const farmId = Number(req.params.id);
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';

  const existing = db.prepare(`SELECT id, user_id FROM farms WHERE id = ?`).get(farmId) as
    | { id: number; user_id: number }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Farm not found.' });
    return;
  }
  if (!isAdmin && existing.user_id !== userId) {
    res.status(403).json({ error: 'You do not have permission to edit this farm.' });
    return;
  }

  const name = cleanText(req.body?.name, 120);
  const location = cleanText(req.body?.location, 160);
  const cropType = cleanText(req.body?.cropType, 120);
  const sizeAcres = Number(req.body?.sizeAcres ?? 0);
  const description = cleanText(req.body?.description, 600);
  const status = req.body?.status === 'inactive' ? 'inactive' : 'active';

  if (name.length < 2 || location.length < 2 || cropType.length < 2 || sizeAcres <= 0) {
    res.status(400).json({ error: 'Farm name, location, crop type, and positive size are required.' });
    return;
  }

  db.prepare(
    `UPDATE farms SET name = ?, location = ?, crop_type = ?, size_acres = ?, description = ?, status = ? WHERE id = ?`
  ).run(name, location, cropType, sizeAcres, description, status, farmId);

  logActivity(userId, 'FARM_UPDATED', 'farm', farmId, `Updated farm "${name}".`);
  res.json({ ok: true });
});

app.delete('/api/farms/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const farmId = Number(req.params.id);
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';

  const existing = db.prepare(`SELECT id, user_id, name FROM farms WHERE id = ?`).get(farmId) as
    | { id: number; user_id: number; name: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Farm not found.' });
    return;
  }
  if (!isAdmin && existing.user_id !== userId) {
    res.status(403).json({ error: 'You do not have permission to delete this farm.' });
    return;
  }

  db.prepare(`DELETE FROM farms WHERE id = ?`).run(farmId);
  logActivity(userId, 'FARM_DELETED', 'farm', farmId, `Deleted farm "${existing.name}".`);
  res.json({ ok: true });
});

// ======================= DEVICES CRUD =======================

app.get('/api/devices', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const showAll = isAdmin && req.query.all === '1';

  const rows = db
    .prepare(
      `SELECT d.*, f.name as farm_name, u.full_name as farmer_name,
        s.pir_status, s.led_status, s.buzzer_status, s.charging_status, s.battery_voltage, s.solar_voltage, s.solar_current_ma, s.daily_detections, s.last_detection_at, s.updated_at as sim_updated_at
       FROM devices d
       JOIN farms f ON f.id = d.farm_id
       JOIN users u ON u.id = d.user_id
       LEFT JOIN simulation_states s ON s.device_id = d.id
       ${showAll ? '' : 'WHERE d.user_id = ?'}
       ORDER BY d.created_at DESC`
    )
    .all(...(showAll ? [] : [userId])) as Record<string, unknown>[];

  res.json({
    devices: rows.map((d) => ({
      id: Number(d.id),
      deviceCode: String(d.device_code),
      name: String(d.name),
      farmId: Number(d.farm_id),
      farmName: String(d.farm_name),
      farmerName: String(d.farmer_name),
      userId: Number(d.user_id),
      hardwareType: String(d.hardware_type),
      controlMode: (d.control_mode === 'manual' ? 'manual' : 'auto_sim') as DeviceControlMode,
      solarWattage: Number(d.solar_wattage ?? 20),
      pirSensitivity: (['low', 'medium', 'high'].includes(String(d.pir_sensitivity))
        ? String(d.pir_sensitivity)
        : 'medium') as PirSensitivity,
      installationDate: String(d.installation_date),
      status: d.status as DeviceStatus,
      batteryPercentage: Number(d.battery_percentage),
      lastCommunication: String(d.last_communication),
      description: String(d.description),
      createdAt: String(d.created_at),
      simulationState: d.pir_status
        ? {
            deviceId: Number(d.id),
            pirStatus: d.pir_status,
            ledStatus: d.led_status,
            buzzerStatus: d.buzzer_status,
            chargingStatus: d.charging_status,
            batteryPercentage: Number(d.battery_percentage),
            batteryVoltage: Number(d.battery_voltage),
            solarVoltage: Number(d.solar_voltage),
            solarCurrentMa: Number(d.solar_current_ma),
            dailyDetections: Number(d.daily_detections),
            lastDetectionAt: d.last_detection_at ? String(d.last_detection_at) : null,
            updatedAt: String(d.sim_updated_at),
            isSimulated: true,
          }
        : undefined,
    })),
  });
});

app.get('/api/devices/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const deviceId = Number(req.params.id);
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';

  const d = db
    .prepare(
      `SELECT d.*, f.name as farm_name, u.full_name as farmer_name,
        s.pir_status, s.led_status, s.buzzer_status, s.charging_status, s.battery_voltage, s.solar_voltage, s.solar_current_ma, s.daily_detections, s.last_detection_at, s.updated_at as sim_updated_at
       FROM devices d
       JOIN farms f ON f.id = d.farm_id
       JOIN users u ON u.id = d.user_id
       LEFT JOIN simulation_states s ON s.device_id = d.id
       WHERE d.id = ?`
    )
    .get(deviceId) as Record<string, unknown> | undefined;

  if (!d) {
    res.status(404).json({ error: 'Device not found.' });
    return;
  }
  if (!isAdmin && Number(d.user_id) !== userId) {
    res.status(403).json({ error: 'Access denied to this device.' });
    return;
  }

  const events = db
    .prepare(`SELECT * FROM motion_events WHERE device_id = ? ORDER BY created_at DESC LIMIT 25`)
    .all(deviceId) as Record<string, unknown>[];

  const batteryLogs = db
    .prepare(`SELECT * FROM battery_logs WHERE device_id = ? ORDER BY recorded_at DESC LIMIT 25`)
    .all(deviceId) as Record<string, unknown>[];

  res.json({
    device: {
      id: Number(d.id),
      deviceCode: String(d.device_code),
      name: String(d.name),
      farmId: Number(d.farm_id),
      farmName: String(d.farm_name),
      farmerName: String(d.farmer_name),
      userId: Number(d.user_id),
      hardwareType: String(d.hardware_type),
      controlMode: (d.control_mode === 'manual' ? 'manual' : 'auto_sim') as DeviceControlMode,
      solarWattage: Number(d.solar_wattage ?? 20),
      pirSensitivity: (['low', 'medium', 'high'].includes(String(d.pir_sensitivity))
        ? String(d.pir_sensitivity)
        : 'medium') as PirSensitivity,
      installationDate: String(d.installation_date),
      status: d.status as DeviceStatus,
      batteryPercentage: Number(d.battery_percentage),
      lastCommunication: String(d.last_communication),
      description: String(d.description),
      createdAt: String(d.created_at),
      simulationState: d.pir_status
        ? {
            deviceId: Number(d.id),
            pirStatus: d.pir_status,
            ledStatus: d.led_status,
            buzzerStatus: d.buzzer_status,
            chargingStatus: d.charging_status,
            batteryPercentage: Number(d.battery_percentage),
            batteryVoltage: Number(d.battery_voltage),
            solarVoltage: Number(d.solar_voltage),
            solarCurrentMa: Number(d.solar_current_ma),
            dailyDetections: Number(d.daily_detections),
            lastDetectionAt: d.last_detection_at ? String(d.last_detection_at) : null,
            updatedAt: String(d.sim_updated_at),
            isSimulated: true,
          }
        : undefined,
    },
    events: events.map((r) => ({
      id: Number(r.id),
      deviceId: Number(r.device_id),
      farmId: Number(r.farm_id),
      eventType: r.event_type,
      description: String(r.description),
      ledTriggered: Boolean(r.led_triggered),
      buzzerTriggered: Boolean(r.buzzer_triggered),
      status: r.status,
      isSimulated: Boolean(r.is_simulated),
      createdAt: String(r.created_at),
    })),
    batteryLogs: batteryLogs.map((b) => ({
      id: Number(b.id),
      deviceId: Number(b.device_id),
      batteryPercentage: Number(b.battery_percentage),
      batteryVoltage: Number(b.battery_voltage),
      solarVoltage: Number(b.solar_voltage),
      chargingStatus: b.charging_status,
      isSimulated: Boolean(b.is_simulated),
      recordedAt: String(b.recorded_at),
    })),
  });
});

app.post('/api/devices', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';

  const deviceCode = cleanText(req.body?.deviceCode, 40).toUpperCase();
  const name = cleanText(req.body?.name, 120);
  const farmId = Number(req.body?.farmId);
  const hardwareType = cleanText(
    req.body?.hardwareType || 'SolarGuard Mk-I (Arduino Uno + HC-SR501 PIR + 12V Solar)',
    140
  );
  const controlMode: DeviceControlMode =
    req.body?.controlMode === 'manual' ? 'manual' : 'auto_sim';
  const solarWattage = Math.min(200, Math.max(5, Math.round(Number(req.body?.solarWattage ?? 20))));
  const pirSensitivity: PirSensitivity = ['low', 'medium', 'high'].includes(
    req.body?.pirSensitivity
  )
    ? req.body.pirSensitivity
    : 'medium';
  const initBattery = Math.min(
    100,
    Math.max(5, Math.round(Number(req.body?.batteryPercentage ?? 86)))
  );
  const initSolarV = Number(
    Math.min(25, Math.max(0, Number(req.body?.solarVoltage ?? 18.2))).toFixed(1)
  );
  const initBatteryV = Number((11.0 + (initBattery / 100) * 1.95).toFixed(2));
  const initSolarMa = Math.round(initSolarV >= 14 ? Math.min(900, (initSolarV - 10) * 68) : initSolarV * 12);
  const initStatus: DeviceStatus = initBattery <= 20 ? 'low_battery' : 'online';
  const initCharging = initBattery <= 20 ? 'low_battery' : initSolarV >= 13.5 ? 'charging' : 'not_charging';

  const installationDate =
    cleanText(req.body?.installationDate, 20) || new Date().toISOString().slice(0, 10);
  const description = cleanText(req.body?.description, 600);

  if (deviceCode.length < 3 || name.length < 2 || !farmId) {
    res.status(400).json({ error: 'Device ID/Code, device name, and assigned farm are required.' });
    return;
  }

  const farmRow = db.prepare(`SELECT id, user_id FROM farms WHERE id = ?`).get(farmId) as
    | { id: number; user_id: number }
    | undefined;
  if (!farmRow) {
    res.status(404).json({ error: 'Selected farm does not exist.' });
    return;
  }
  if (!isAdmin && farmRow.user_id !== userId) {
    res.status(403).json({ error: 'Cannot assign device to a farm you do not own.' });
    return;
  }

  const duplicate = db.prepare(`SELECT id FROM devices WHERE device_code = ?`).get(deviceCode);
  if (duplicate) {
    res.status(409).json({ error: `Device code "${deviceCode}" is already registered.` });
    return;
  }

  let newDeviceId = 0;
  const nowIso = new Date().toISOString();
  db.exec('BEGIN');
  try {
    const info = db
      .prepare(
        `INSERT INTO devices (device_code, name, farm_id, user_id, hardware_type, control_mode, solar_wattage, pir_sensitivity, installation_date, status, battery_percentage, last_communication, description)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        deviceCode,
        name,
        farmId,
        farmRow.user_id,
        hardwareType,
        controlMode,
        solarWattage,
        pirSensitivity,
        installationDate,
        initStatus,
        initBattery,
        nowIso,
        description
      );
    newDeviceId = Number(info.lastInsertRowid);

    db.prepare(
      `INSERT INTO simulation_states (device_id, pir_status, led_status, buzzer_status, charging_status, battery_percentage, battery_voltage, solar_voltage, solar_current_ma, daily_detections, updated_at)
       VALUES (?, 'ready', 'OFF', 'OFF', ?, ?, ?, ?, ?, 0, ?)`
    ).run(newDeviceId, initCharging, initBattery, initBatteryV, initSolarV, initSolarMa, nowIso);

    db.prepare(
      `INSERT INTO battery_logs (device_id, battery_percentage, battery_voltage, solar_voltage, charging_status, is_simulated, recorded_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(newDeviceId, initBattery, initBatteryV, initSolarV, initCharging, nowIso);

    logActivity(
      userId,
      'DEVICE_CREATED',
      'device',
      newDeviceId,
      `Registered ${controlMode} device ${deviceCode} (${name}).`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.status(201).json({ id: newDeviceId });
});

app.put('/api/devices/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const deviceId = Number(req.params.id);
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';

  const existing = db.prepare(`SELECT * FROM devices WHERE id = ?`).get(deviceId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Device not found.' });
    return;
  }
  if (!isAdmin && Number(existing.user_id) !== userId) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  const name = cleanText(req.body?.name, 120);
  const farmId = Number(req.body?.farmId || existing.farm_id);
  const hardwareType = cleanText(req.body?.hardwareType || existing.hardware_type, 140);
  const controlMode: DeviceControlMode =
    req.body?.controlMode === 'manual'
      ? 'manual'
      : req.body?.controlMode === 'auto_sim'
        ? 'auto_sim'
        : existing.control_mode === 'manual'
          ? 'manual'
          : 'auto_sim';
  const solarWattage = Math.min(
    200,
    Math.max(5, Math.round(Number(req.body?.solarWattage ?? existing.solar_wattage ?? 20)))
  );
  const pirSensitivity: PirSensitivity = ['low', 'medium', 'high'].includes(
    req.body?.pirSensitivity
  )
    ? req.body.pirSensitivity
    : (['low', 'medium', 'high'].includes(String(existing.pir_sensitivity))
        ? String(existing.pir_sensitivity)
        : 'medium') as PirSensitivity;
  const description = cleanText(req.body?.description ?? existing.description, 600);
  const allowedStatuses: DeviceStatus[] = [
    'online',
    'offline',
    'low_battery',
    'sensor_error',
    'maintenance_required',
  ];
  const status = allowedStatuses.includes(req.body?.status)
    ? (req.body.status as DeviceStatus)
    : (existing.status as DeviceStatus);

  const farmRow = db.prepare(`SELECT id, user_id FROM farms WHERE id = ?`).get(farmId) as
    | { id: number; user_id: number }
    | undefined;
  if (!farmRow || (!isAdmin && farmRow.user_id !== userId)) {
    res.status(403).json({ error: 'Invalid target farm.' });
    return;
  }

  db.prepare(
    `UPDATE devices SET name = ?, farm_id = ?, hardware_type = ?, control_mode = ?, solar_wattage = ?, pir_sensitivity = ?, status = ?, description = ? WHERE id = ?`
  ).run(
    name || String(existing.name),
    farmId,
    hardwareType,
    controlMode,
    solarWattage,
    pirSensitivity,
    status,
    description,
    deviceId
  );

  logActivity(userId, 'DEVICE_UPDATED', 'device', deviceId, `Updated device ${existing.device_code}.`);
  res.json({ ok: true });
});

app.delete('/api/devices/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const deviceId = Number(req.params.id);
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';

  const existing = db.prepare(`SELECT id, user_id, device_code FROM devices WHERE id = ?`).get(deviceId) as
    | { id: number; user_id: number; device_code: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Device not found.' });
    return;
  }
  if (!isAdmin && existing.user_id !== userId) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  db.prepare(`DELETE FROM devices WHERE id = ?`).run(deviceId);
  logActivity(userId, 'DEVICE_DELETED', 'device', deviceId, `Deleted device ${existing.device_code}.`);
  res.json({ ok: true });
});

// ======================= LIVE MONITORING & SIMULATION ENGINE =======================

app.get('/api/monitoring', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const showAll = isAdmin && req.query.all === '1';

  const devicesRows = db
    .prepare(
      `SELECT d.*, f.name as farm_name, f.location as farm_location, f.crop_type,
        s.pir_status, s.led_status, s.buzzer_status, s.charging_status, s.battery_voltage, s.solar_voltage, s.solar_current_ma, s.daily_detections, s.last_detection_at, s.updated_at as sim_updated_at
       FROM devices d
       JOIN farms f ON f.id = d.farm_id
       LEFT JOIN simulation_states s ON s.device_id = d.id
       ${showAll ? '' : 'WHERE d.user_id = ?'}
       ORDER BY d.id ASC`
    )
    .all(...(showAll ? [] : [userId])) as Record<string, unknown>[];

  const eventsRows = db
    .prepare(
      `SELECT m.*, d.name as device_name, d.device_code, f.name as farm_name
       FROM motion_events m
       JOIN devices d ON d.id = m.device_id
       JOIN farms f ON f.id = m.farm_id
       ${showAll ? '' : 'WHERE d.user_id = ?'}
       ORDER BY m.created_at DESC
       LIMIT 30`
    )
    .all(...(showAll ? [] : [userId])) as Record<string, unknown>[];

  const unreadAlerts = Number(
    (
      db
        .prepare(`SELECT COUNT(*) as c FROM alerts WHERE is_read = 0 ${showAll ? '' : 'AND user_id = ?'}`)
        .get(...(showAll ? [] : [userId])) as { c: number }
    ).c
  );

  res.json({
    simulationMode: true,
    devices: devicesRows.map((d) => ({
      id: Number(d.id),
      deviceCode: String(d.device_code),
      name: String(d.name),
      farmId: Number(d.farm_id),
      farmName: String(d.farm_name),
      farmLocation: String(d.farm_location),
      cropType: String(d.crop_type),
      userId: Number(d.user_id),
      hardwareType: String(d.hardware_type),
      controlMode: (d.control_mode === 'manual' ? 'manual' : 'auto_sim') as DeviceControlMode,
      solarWattage: Number(d.solar_wattage ?? 20),
      pirSensitivity: (['low', 'medium', 'high'].includes(String(d.pir_sensitivity))
        ? String(d.pir_sensitivity)
        : 'medium') as PirSensitivity,
      installationDate: String(d.installation_date),
      status: d.status as DeviceStatus,
      batteryPercentage: Number(d.battery_percentage),
      lastCommunication: String(d.last_communication),
      description: String(d.description),
      simulationState: d.pir_status
        ? {
            deviceId: Number(d.id),
            pirStatus: d.pir_status,
            ledStatus: d.led_status,
            buzzerStatus: d.buzzer_status,
            chargingStatus: d.charging_status,
            batteryPercentage: Number(d.battery_percentage),
            batteryVoltage: Number(d.battery_voltage),
            solarVoltage: Number(d.solar_voltage),
            solarCurrentMa: Number(d.solar_current_ma),
            dailyDetections: Number(d.daily_detections),
            lastDetectionAt: d.last_detection_at ? String(d.last_detection_at) : null,
            updatedAt: String(d.sim_updated_at),
            isSimulated: true,
          }
        : undefined,
    })),
    events: eventsRows.map((r) => ({
      id: Number(r.id),
      deviceId: Number(r.device_id),
      deviceName: String(r.device_name),
      deviceCode: String(r.device_code),
      farmId: Number(r.farm_id),
      farmName: String(r.farm_name),
      eventType: r.event_type,
      description: String(r.description),
      ledTriggered: Boolean(r.led_triggered),
      buzzerTriggered: Boolean(r.buzzer_triggered),
      status: r.status,
      isSimulated: Boolean(r.is_simulated),
      createdAt: String(r.created_at),
    })),
    unreadAlerts,
  });
});

app.post('/api/simulation/action', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const deviceId = Number(req.body?.deviceId);
  const action = req.body?.action as SimulationAction;
  const clearHistory = Boolean(req.body?.clearHistory);

  const validActions: SimulationAction[] = [
    'detect_motion',
    'no_motion',
    'low_battery',
    'solar_charging',
    'disconnect',
    'reconnect',
    'sensor_error',
    'reset',
  ];
  if (!deviceId || !validActions.includes(action)) {
    res.status(400).json({ error: 'Valid deviceId and simulation action are required.' });
    return;
  }

  const deviceRow = db.prepare(`SELECT * FROM devices WHERE id = ?`).get(deviceId) as
    | Record<string, unknown>
    | undefined;
  if (!deviceRow) {
    res.status(404).json({ error: 'Device not found.' });
    return;
  }
  if (!isAdmin && Number(deviceRow.user_id) !== userId) {
    res.status(403).json({ error: 'Not authorized to simulate this device.' });
    return;
  }

  let simRow = db.prepare(`SELECT * FROM simulation_states WHERE device_id = ?`).get(deviceId) as
    | Record<string, unknown>
    | undefined;
  const nowIso = new Date().toISOString();

  if (!simRow) {
    db.prepare(
      `INSERT INTO simulation_states (device_id, updated_at) VALUES (?, ?)`
    ).run(deviceId, nowIso);
    simRow = db
      .prepare(`SELECT * FROM simulation_states WHERE device_id = ?`)
      .get(deviceId) as Record<string, unknown>;
  }

  const thresholdRow = db
    .prepare(`SELECT low_battery_threshold FROM user_settings WHERE user_id = ?`)
    .get(Number(deviceRow.user_id)) as { low_battery_threshold?: number } | undefined;

  const transition = applySimulationAction(
    deviceRow.status as DeviceStatus,
    mapSimRow(simRow),
    action,
    String(deviceRow.name),
    nowIso,
    thresholdRow?.low_battery_threshold ?? 20
  );

  if (!transition.ok) {
    res.status(409).json({ error: transition.error || 'Invalid simulation state transition.' });
    return;
  }

  db.exec('BEGIN');
  try {
    if (action === 'reset' && clearHistory) {
      db.prepare(`DELETE FROM motion_events WHERE device_id = ? AND is_simulated = 1`).run(deviceId);
      db.prepare(`DELETE FROM alerts WHERE device_id = ? AND is_simulated = 1`).run(deviceId);
    }

    db.prepare(
      `UPDATE devices SET status = ?, battery_percentage = ?, last_communication = ? WHERE id = ?`
    ).run(
      transition.nextDeviceStatus,
      transition.nextState.batteryPercentage,
      action === 'disconnect' ? String(deviceRow.last_communication) : nowIso,
      deviceId
    );

    db.prepare(
      `UPDATE simulation_states
       SET pir_status = ?, led_status = ?, buzzer_status = ?, charging_status = ?,
           battery_percentage = ?, battery_voltage = ?, solar_voltage = ?, solar_current_ma = ?,
           daily_detections = ?, last_detection_at = ?, updated_at = ?
       WHERE device_id = ?`
    ).run(
      transition.nextState.pirStatus,
      transition.nextState.ledStatus,
      transition.nextState.buzzerStatus,
      transition.nextState.chargingStatus,
      transition.nextState.batteryPercentage,
      transition.nextState.batteryVoltage,
      transition.nextState.solarVoltage,
      transition.nextState.solarCurrentMa,
      transition.nextState.dailyDetections,
      transition.nextState.lastDetectionAt,
      nowIso,
      deviceId
    );

    if (transition.motionEvent) {
      db.prepare(
        `INSERT INTO motion_events (device_id, farm_id, event_type, description, led_triggered, buzzer_triggered, status, is_simulated, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(
        deviceId,
        Number(deviceRow.farm_id),
        transition.motionEvent.eventType,
        transition.motionEvent.description,
        transition.motionEvent.ledTriggered ? 1 : 0,
        transition.motionEvent.buzzerTriggered ? 1 : 0,
        transition.motionEvent.status,
        nowIso
      );
    }

    if (transition.alert) {
      db.prepare(
        `INSERT INTO alerts (user_id, farm_id, device_id, alert_type, severity, description, is_read, is_resolved, is_simulated, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, 1, ?)`
      ).run(
        Number(deviceRow.user_id),
        Number(deviceRow.farm_id),
        deviceId,
        transition.alert.alertType,
        transition.alert.severity,
        transition.alert.description,
        nowIso
      );
    }

    if (transition.logBattery) {
      db.prepare(
        `INSERT INTO battery_logs (device_id, battery_percentage, battery_voltage, solar_voltage, charging_status, is_simulated, recorded_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      ).run(
        deviceId,
        transition.nextState.batteryPercentage,
        transition.nextState.batteryVoltage,
        transition.nextState.solarVoltage,
        transition.nextState.chargingStatus,
        nowIso
      );
    }

    logActivity(
      userId,
      `SIMULATION_${action.toUpperCase()}`,
      'device',
      deviceId,
      `Simulation "${action}" executed on ${deviceRow.device_code}.`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({
    ok: true,
    deviceStatus: transition.nextDeviceStatus,
    simulationState: transition.nextState,
    alertGenerated: transition.alert ?? null,
  });
});

app.post('/api/simulation/manual', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const deviceId = Number(req.body?.deviceId);

  if (!deviceId) {
    res.status(400).json({ error: 'Valid deviceId is required.' });
    return;
  }

  const deviceRow = db.prepare(`SELECT * FROM devices WHERE id = ?`).get(deviceId) as
    | Record<string, unknown>
    | undefined;
  if (!deviceRow) {
    res.status(404).json({ error: 'Device not found.' });
    return;
  }
  if (!isAdmin && Number(deviceRow.user_id) !== userId) {
    res.status(403).json({ error: 'Not authorized to control this device.' });
    return;
  }

  const nowIso = new Date().toISOString();
  let simRow = db.prepare(`SELECT * FROM simulation_states WHERE device_id = ?`).get(deviceId) as
    | Record<string, unknown>
    | undefined;
  if (!simRow) {
    db.prepare(`INSERT INTO simulation_states (device_id, updated_at) VALUES (?, ?)`).run(deviceId, nowIso);
    simRow = db
      .prepare(`SELECT * FROM simulation_states WHERE device_id = ?`)
      .get(deviceId) as Record<string, unknown>;
  }

  const thresholdRow = db
    .prepare(`SELECT low_battery_threshold FROM user_settings WHERE user_id = ?`)
    .get(Number(deviceRow.user_id)) as { low_battery_threshold?: number } | undefined;

  const input: ManualOverrideInput = {
    pirStatus: ['ready', 'motion_detected', 'no_motion', 'sensor_error', 'offline'].includes(
      req.body?.pirStatus
    )
      ? req.body.pirStatus
      : undefined,
    ledStatus: req.body?.ledStatus === 'ON' || req.body?.ledStatus === 'OFF' ? req.body.ledStatus : undefined,
    buzzerStatus:
      req.body?.buzzerStatus === 'ON' || req.body?.buzzerStatus === 'OFF' ? req.body.buzzerStatus : undefined,
    batteryPercentage:
      req.body?.batteryPercentage !== undefined ? Number(req.body.batteryPercentage) : undefined,
    solarVoltage: req.body?.solarVoltage !== undefined ? Number(req.body.solarVoltage) : undefined,
    solarCurrentMa:
      req.body?.solarCurrentMa !== undefined ? Number(req.body.solarCurrentMa) : undefined,
    chargingStatus: ['charging', 'not_charging', 'low_battery'].includes(req.body?.chargingStatus)
      ? req.body.chargingStatus
      : undefined,
    note: cleanText(req.body?.note, 220) || undefined,
  };

  const transition = applyManualTelemetryOverride(
    deviceRow.status as DeviceStatus,
    mapSimRow(simRow),
    input,
    String(deviceRow.name),
    nowIso,
    thresholdRow?.low_battery_threshold ?? 20
  );

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE devices SET status = ?, battery_percentage = ?, last_communication = ? WHERE id = ?`
    ).run(transition.nextDeviceStatus, transition.nextState.batteryPercentage, nowIso, deviceId);

    db.prepare(
      `UPDATE simulation_states
       SET pir_status = ?, led_status = ?, buzzer_status = ?, charging_status = ?,
           battery_percentage = ?, battery_voltage = ?, solar_voltage = ?, solar_current_ma = ?,
           daily_detections = ?, last_detection_at = ?, updated_at = ?
       WHERE device_id = ?`
    ).run(
      transition.nextState.pirStatus,
      transition.nextState.ledStatus,
      transition.nextState.buzzerStatus,
      transition.nextState.chargingStatus,
      transition.nextState.batteryPercentage,
      transition.nextState.batteryVoltage,
      transition.nextState.solarVoltage,
      transition.nextState.solarCurrentMa,
      transition.nextState.dailyDetections,
      transition.nextState.lastDetectionAt,
      nowIso,
      deviceId
    );

    if (transition.motionEvent) {
      db.prepare(
        `INSERT INTO motion_events (device_id, farm_id, event_type, description, led_triggered, buzzer_triggered, status, is_simulated, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)`
      ).run(
        deviceId,
        Number(deviceRow.farm_id),
        transition.motionEvent.eventType,
        transition.motionEvent.description,
        transition.motionEvent.ledTriggered ? 1 : 0,
        transition.motionEvent.buzzerTriggered ? 1 : 0,
        transition.motionEvent.status,
        nowIso
      );
    }

    if (transition.alert) {
      db.prepare(
        `INSERT INTO alerts (user_id, farm_id, device_id, alert_type, severity, description, is_read, is_resolved, is_simulated, created_at)
         VALUES (?, ?, ?, ?, ?, ?, 0, 0, 1, ?)`
      ).run(
        Number(deviceRow.user_id),
        Number(deviceRow.farm_id),
        deviceId,
        transition.alert.alertType,
        transition.alert.severity,
        transition.alert.description,
        nowIso
      );
    }

    db.prepare(
      `INSERT INTO battery_logs (device_id, battery_percentage, battery_voltage, solar_voltage, charging_status, is_simulated, recorded_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(
      deviceId,
      transition.nextState.batteryPercentage,
      transition.nextState.batteryVoltage,
      transition.nextState.solarVoltage,
      transition.nextState.chargingStatus,
      nowIso
    );

    logActivity(
      userId,
      'MANUAL_TELEMETRY_OVERRIDE',
      'device',
      deviceId,
      `Applied manual hardware/telemetry override on ${deviceRow.device_code}.`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({
    ok: true,
    deviceStatus: transition.nextDeviceStatus,
    simulationState: transition.nextState,
    alertGenerated: transition.alert ?? null,
  });
});

// ======================= ALERTS =======================

app.get('/api/alerts', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const showAll = isAdmin && req.query.all === '1';

  const rows = db
    .prepare(
      `SELECT a.*, f.name as farm_name, d.name as device_name, d.device_code
       FROM alerts a
       LEFT JOIN farms f ON f.id = a.farm_id
       LEFT JOIN devices d ON d.id = a.device_id
       ${showAll ? '' : 'WHERE a.user_id = ?'}
       ORDER BY a.created_at DESC
       LIMIT 100`
    )
    .all(...(showAll ? [] : [userId])) as Record<string, unknown>[];

  res.json({
    alerts: rows.map((a) => ({
      id: Number(a.id),
      userId: Number(a.user_id),
      farmId: a.farm_id ? Number(a.farm_id) : null,
      farmName: a.farm_name ? String(a.farm_name) : undefined,
      deviceId: a.device_id ? Number(a.device_id) : null,
      deviceName: a.device_name ? String(a.device_name) : undefined,
      deviceCode: a.device_code ? String(a.device_code) : undefined,
      alertType: String(a.alert_type),
      severity: a.severity,
      description: String(a.description),
      isRead: Boolean(a.is_read),
      isResolved: Boolean(a.is_resolved),
      resolutionNote: a.resolution_note ? String(a.resolution_note) : null,
      isSimulated: Boolean(a.is_simulated),
      createdAt: String(a.created_at),
      resolvedAt: a.resolved_at ? String(a.resolved_at) : null,
    })),
  });
});

app.post('/api/alerts/read-all', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  if (isAdmin && req.query.all === '1') {
    db.prepare(`UPDATE alerts SET is_read = 1`).run();
  } else {
    db.prepare(`UPDATE alerts SET is_read = 1 WHERE user_id = ?`).run(userId);
  }
  res.json({ ok: true });
});

app.post('/api/alerts/:id/read', requireAuth, (req: AuthenticatedRequest, res) => {
  const alertId = Number(req.params.id);
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const row = db.prepare(`SELECT id, user_id FROM alerts WHERE id = ?`).get(alertId) as
    | { id: number; user_id: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Alert not found.' });
    return;
  }
  if (!isAdmin && row.user_id !== userId) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  db.prepare(`UPDATE alerts SET is_read = 1 WHERE id = ?`).run(alertId);
  res.json({ ok: true });
});

app.post('/api/alerts/:id/resolve', requireAuth, (req: AuthenticatedRequest, res) => {
  const alertId = Number(req.params.id);
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const note = cleanText(req.body?.note || 'Acknowledged and verified on dashboard.', 300);

  const row = db.prepare(`SELECT id, user_id FROM alerts WHERE id = ?`).get(alertId) as
    | { id: number; user_id: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Alert not found.' });
    return;
  }
  if (!isAdmin && row.user_id !== userId) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  db.prepare(
    `UPDATE alerts SET is_read = 1, is_resolved = 1, resolution_note = ?, resolved_at = ? WHERE id = ?`
  ).run(note, new Date().toISOString(), alertId);
  logActivity(userId, 'ALERT_RESOLVED', 'alert', alertId, note);
  res.json({ ok: true });
});

app.delete('/api/alerts/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const alertId = Number(req.params.id);
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const row = db.prepare(`SELECT id, user_id FROM alerts WHERE id = ?`).get(alertId) as
    | { id: number; user_id: number }
    | undefined;
  if (!row) {
    res.status(404).json({ error: 'Alert not found.' });
    return;
  }
  if (!isAdmin && row.user_id !== userId) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }
  db.prepare(`DELETE FROM alerts WHERE id = ?`).run(alertId);
  res.json({ ok: true });
});

// ======================= SOLAR & BATTERY MONITORING =======================

app.get('/api/battery', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const showAll = isAdmin && req.query.all === '1';

  const devices = db
    .prepare(
      `SELECT d.id, d.device_code, d.name, d.status, d.battery_percentage, d.last_communication, d.installation_date,
        f.name as farm_name, s.charging_status, s.battery_voltage, s.solar_voltage, s.solar_current_ma, s.updated_at
       FROM devices d
       JOIN farms f ON f.id = d.farm_id
       LEFT JOIN simulation_states s ON s.device_id = d.id
       ${showAll ? '' : 'WHERE d.user_id = ?'}
       ORDER BY d.id ASC`
    )
    .all(...(showAll ? [] : [userId])) as Record<string, unknown>[];

  const logs = db
    .prepare(
      `SELECT b.*, d.name as device_name, f.name as farm_name
       FROM battery_logs b
       JOIN devices d ON d.id = b.device_id
       JOIN farms f ON f.id = d.farm_id
       ${showAll ? '' : 'WHERE d.user_id = ?'}
       ORDER BY b.recorded_at DESC
       LIMIT 60`
    )
    .all(...(showAll ? [] : [userId])) as Record<string, unknown>[];

  res.json({
    simulationMode: true,
    devices: devices.map((d) => ({
      id: Number(d.id),
      deviceCode: String(d.device_code),
      name: String(d.name),
      farmName: String(d.farm_name),
      status: d.status,
      batteryPercentage: Number(d.battery_percentage),
      batteryVoltage: Number(d.battery_voltage ?? 12.6),
      solarVoltage: Number(d.solar_voltage ?? 18.0),
      solarCurrentMa: Number(d.solar_current_ma ?? 500),
      chargingStatus: d.charging_status ?? 'charging',
      lastCommunication: String(d.last_communication),
      installationDate: String(d.installation_date),
      updatedAt: String(d.updated_at ?? d.last_communication),
      isSimulated: true,
    })),
    logs: logs.map((l) => ({
      id: Number(l.id),
      deviceId: Number(l.device_id),
      deviceName: String(l.device_name),
      farmName: String(l.farm_name),
      batteryPercentage: Number(l.battery_percentage),
      batteryVoltage: Number(l.battery_voltage),
      solarVoltage: Number(l.solar_voltage),
      chargingStatus: l.charging_status,
      isSimulated: Boolean(l.is_simulated),
      recordedAt: String(l.recorded_at),
    })),
  });
});

app.post('/api/battery/manual', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const deviceId = Number(req.body?.deviceId);
  if (!deviceId) {
    res.status(400).json({ error: 'Device selection is required.' });
    return;
  }

  const deviceRow = db.prepare(`SELECT * FROM devices WHERE id = ?`).get(deviceId) as
    | Record<string, unknown>
    | undefined;
  if (!deviceRow) {
    res.status(404).json({ error: 'Device not found.' });
    return;
  }
  if (!isAdmin && Number(deviceRow.user_id) !== userId) {
    res.status(403).json({ error: 'Access denied.' });
    return;
  }

  const nowIso = new Date().toISOString();
  let simRow = db.prepare(`SELECT * FROM simulation_states WHERE device_id = ?`).get(deviceId) as
    | Record<string, unknown>
    | undefined;
  if (!simRow) {
    db.prepare(`INSERT INTO simulation_states (device_id, updated_at) VALUES (?, ?)`).run(deviceId, nowIso);
    simRow = db
      .prepare(`SELECT * FROM simulation_states WHERE device_id = ?`)
      .get(deviceId) as Record<string, unknown>;
  }

  const transition = applyManualTelemetryOverride(
    deviceRow.status as DeviceStatus,
    mapSimRow(simRow),
    {
      batteryPercentage: Number(req.body?.batteryPercentage ?? deviceRow.battery_percentage),
      solarVoltage: Number(req.body?.solarVoltage ?? simRow.solar_voltage),
      solarCurrentMa:
        req.body?.solarCurrentMa !== undefined ? Number(req.body.solarCurrentMa) : undefined,
      chargingStatus: ['charging', 'not_charging', 'low_battery'].includes(req.body?.chargingStatus)
        ? req.body.chargingStatus
        : undefined,
      note: cleanText(req.body?.note, 180) || 'Manual solar reading logged',
    },
    String(deviceRow.name),
    nowIso
  );

  db.exec('BEGIN');
  try {
    db.prepare(
      `UPDATE devices SET status = ?, battery_percentage = ?, last_communication = ? WHERE id = ?`
    ).run(transition.nextDeviceStatus, transition.nextState.batteryPercentage, nowIso, deviceId);
    db.prepare(
      `UPDATE simulation_states
       SET charging_status = ?, battery_percentage = ?, battery_voltage = ?, solar_voltage = ?, solar_current_ma = ?, updated_at = ?
       WHERE device_id = ?`
    ).run(
      transition.nextState.chargingStatus,
      transition.nextState.batteryPercentage,
      transition.nextState.batteryVoltage,
      transition.nextState.solarVoltage,
      transition.nextState.solarCurrentMa,
      nowIso,
      deviceId
    );
    db.prepare(
      `INSERT INTO battery_logs (device_id, battery_percentage, battery_voltage, solar_voltage, charging_status, is_simulated, recorded_at)
       VALUES (?, ?, ?, ?, ?, 1, ?)`
    ).run(
      deviceId,
      transition.nextState.batteryPercentage,
      transition.nextState.batteryVoltage,
      transition.nextState.solarVoltage,
      transition.nextState.chargingStatus,
      nowIso
    );
    logActivity(
      userId,
      'MANUAL_SOLAR_LOG',
      'device',
      deviceId,
      `Logged manual solar telemetry (${transition.nextState.solarVoltage}V PV, ${transition.nextState.batteryPercentage}% Bat) on ${deviceRow.device_code}.`
    );
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  res.json({ ok: true, simulationState: transition.nextState });
});

// ======================= ANALYTICS & CSV EXPORT =======================

function buildAnalytics(userId: number, isAdmin: boolean, query: Record<string, unknown>) {
  const showAll = isAdmin && query.all === '1';
  const farmId = query.farmId ? Number(query.farmId) : null;
  const deviceId = query.deviceId ? Number(query.deviceId) : null;
  const eventType = typeof query.eventType === 'string' && query.eventType !== 'all' ? query.eventType : null;
  const fromDate = typeof query.from === 'string' && query.from ? query.from : null;
  const toDate = typeof query.to === 'string' && query.to ? query.to : null;

  const whereParts: string[] = [];
  const params: (string | number)[] = [];

  if (!showAll) {
    whereParts.push('d.user_id = ?');
    params.push(userId);
  }
  if (farmId) {
    whereParts.push('m.farm_id = ?');
    params.push(farmId);
  }
  if (deviceId) {
    whereParts.push('m.device_id = ?');
    params.push(deviceId);
  }
  if (eventType) {
    whereParts.push('m.event_type = ?');
    params.push(eventType);
  }
  if (fromDate) {
    whereParts.push('substr(m.created_at, 1, 10) >= ?');
    params.push(fromDate);
  }
  if (toDate) {
    whereParts.push('substr(m.created_at, 1, 10) <= ?');
    params.push(toDate);
  }

  const whereSql = whereParts.length ? `WHERE ${whereParts.join(' AND ')}` : '';

  const motionRows = db
    .prepare(
      `SELECT m.*, d.name as device_name, d.device_code, f.name as farm_name
       FROM motion_events m
       JOIN devices d ON d.id = m.device_id
       JOIN farms f ON f.id = m.farm_id
       ${whereSql}
       ORDER BY m.created_at ASC`
    )
    .all(...params) as Record<string, unknown>[];

  // Daily series (last 7 days)
  const dayBuckets = new Map<string, number>();
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(Date.now() - i * 86400_000).toISOString().slice(0, 10);
    dayBuckets.set(dt, 0);
  }
  for (const row of motionRows) {
    const dStr = String(row.created_at).slice(0, 10);
    if (dayBuckets.has(dStr) && row.event_type === 'motion_detected') {
      dayBuckets.set(dStr, (dayBuckets.get(dStr) ?? 0) + 1);
    }
  }
  const dailyMotion = Array.from(dayBuckets.entries()).map(([label, count]) => ({
    label: label.slice(5),
    count,
  }));

  // Weekly series (4 weeks)
  const weekLabels = ['3w ago', '2w ago', 'Last wk', 'This wk'];
  const weekCounts = [0, 0, 0, 0];
  const nowMs = Date.now();
  for (const row of motionRows) {
    if (row.event_type !== 'motion_detected') continue;
    const diffDays = Math.floor((nowMs - new Date(String(row.created_at)).getTime()) / 86400_000);
    if (diffDays < 7) weekCounts[3]++;
    else if (diffDays < 14) weekCounts[2]++;
    else if (diffDays < 21) weekCounts[1]++;
    else if (diffDays < 28) weekCounts[0]++;
  }
  const weeklyMotion = weekLabels.map((label, idx) => ({ label, count: weekCounts[idx] }));

  // Monthly series (last 4 months)
  const monthBuckets = new Map<string, number>();
  for (let i = 3; i >= 0; i--) {
    const dt = new Date();
    dt.setMonth(dt.getMonth() - i);
    const key = dt.toISOString().slice(0, 7);
    monthBuckets.set(key, 0);
  }
  for (const row of motionRows) {
    if (row.event_type !== 'motion_detected') continue;
    const mKey = String(row.created_at).slice(0, 7);
    if (monthBuckets.has(mKey)) {
      monthBuckets.set(mKey, (monthBuckets.get(mKey) ?? 0) + 1);
    }
  }
  const monthlyMotion = Array.from(monthBuckets.entries()).map(([label, count]) => ({ label, count }));

  // Battery & Solar history
  const batWhere: string[] = [];
  const batParams: (string | number)[] = [];
  if (!showAll) {
    batWhere.push('d.user_id = ?');
    batParams.push(userId);
  }
  if (deviceId) {
    batWhere.push('b.device_id = ?');
    batParams.push(deviceId);
  }
  if (farmId) {
    batWhere.push('d.farm_id = ?');
    batParams.push(farmId);
  }
  const batRows = db
    .prepare(
      `SELECT b.recorded_at, ROUND(AVG(b.battery_percentage)) as pct, ROUND(AVG(b.solar_voltage), 2) as sv
       FROM battery_logs b
       JOIN devices d ON d.id = b.device_id
       ${batWhere.length ? 'WHERE ' + batWhere.join(' AND ') : ''}
       GROUP BY substr(b.recorded_at, 1, 13)
       ORDER BY b.recorded_at ASC
       LIMIT 16`
    )
    .all(...batParams) as Record<string, unknown>[];

  const batteryHistory = batRows.map((b) => ({
    label: String(b.recorded_at).slice(11, 16),
    batteryPercentage: Number(b.pct),
    solarVoltage: Number(b.sv),
  }));

  // Alerts distribution
  const alertWhere: string[] = [];
  const alertParams: (string | number)[] = [];
  if (!showAll) {
    alertWhere.push('user_id = ?');
    alertParams.push(userId);
  }
  if (farmId) {
    alertWhere.push('farm_id = ?');
    alertParams.push(farmId);
  }
  if (deviceId) {
    alertWhere.push('device_id = ?');
    alertParams.push(deviceId);
  }
  const alertWhereSql = alertWhere.length ? `WHERE ${alertWhere.join(' AND ')}` : '';
  const alertDistRows = db
    .prepare(`SELECT alert_type, COUNT(*) as c FROM alerts ${alertWhereSql} GROUP BY alert_type`)
    .all(...alertParams) as { alert_type: string; c: number }[];
  const alertTotals = db
    .prepare(
      `SELECT COUNT(*) as total, SUM(CASE WHEN is_resolved = 1 THEN 1 ELSE 0 END) as resolved FROM alerts ${alertWhereSql}`
    )
    .get(...alertParams) as { total: number; resolved: number | null };

  // Farm-wise activity
  const farmActivityRows = db
    .prepare(
      `SELECT f.name as farm_name,
        (SELECT COUNT(*) FROM motion_events m WHERE m.farm_id = f.id AND m.event_type = 'motion_detected') as motion_count,
        (SELECT COUNT(*) FROM alerts a WHERE a.farm_id = f.id) as alert_count
       FROM farms f
       ${showAll ? '' : 'WHERE f.user_id = ?'}
       ORDER BY motion_count DESC`
    )
    .all(...(showAll ? [] : [userId])) as Record<string, unknown>[];

  // Device-wise activity & uptime
  const devRows = db
    .prepare(
      `SELECT d.id, d.name, d.device_code, d.status, d.battery_percentage,
        (SELECT COUNT(*) FROM motion_events m WHERE m.device_id = d.id AND m.event_type = 'motion_detected') as motion_count,
        (SELECT COUNT(*) FROM motion_events m WHERE m.device_id = d.id) as total_events,
        (SELECT COUNT(*) FROM motion_events m WHERE m.device_id = d.id AND m.event_type = 'sensor_error') as err_events
       FROM devices d
       ${showAll ? '' : 'WHERE d.user_id = ?'}
       ORDER BY d.id ASC`
    )
    .all(...(showAll ? [] : [userId])) as Record<string, unknown>[];

  const deviceActivity = devRows.map((d) => ({
    deviceId: Number(d.id),
    deviceName: String(d.name),
    deviceCode: String(d.device_code),
    motionCount: Number(d.motion_count),
    uptimePercent: calculateDeviceUptimePercent(
      d.status as DeviceStatus,
      Number(d.err_events),
      Number(d.total_events)
    ),
    batteryPercentage: Number(d.battery_percentage),
  }));

  const averageBattery =
    deviceActivity.length > 0
      ? Math.round(deviceActivity.reduce((a, b) => a + b.batteryPercentage, 0) / deviceActivity.length)
      : 0;
  const averageUptimePercent =
    deviceActivity.length > 0
      ? Number(
          (deviceActivity.reduce((a, b) => a + b.uptimePercent, 0) / deviceActivity.length).toFixed(1)
        )
      : 100;

  return {
    dailyMotion,
    weeklyMotion,
    monthlyMotion,
    batteryHistory,
    solarHistory: batteryHistory,
    alertDistribution: alertDistRows.map((r) => ({ alertType: r.alert_type, count: Number(r.c) })),
    farmActivity: farmActivityRows.map((f) => ({
      farmName: String(f.farm_name),
      motionCount: Number(f.motion_count),
      alertCount: Number(f.alert_count),
    })),
    deviceActivity,
    motionRows,
    summary: {
      totalMotionEvents: motionRows.filter((m) => m.event_type === 'motion_detected').length,
      totalAlerts: Number(alertTotals.total ?? 0),
      resolvedAlerts: Number(alertTotals.resolved ?? 0),
      averageBattery,
      averageUptimePercent,
    },
  };
}

app.get('/api/analytics', requireAuth, (req: AuthenticatedRequest, res) => {
  const data = buildAnalytics(req.session!.userId, req.session!.role === 'admin', req.query);
  res.json({
    dailyMotion: data.dailyMotion,
    weeklyMotion: data.weeklyMotion,
    monthlyMotion: data.monthlyMotion,
    batteryHistory: data.batteryHistory,
    solarHistory: data.solarHistory,
    alertDistribution: data.alertDistribution,
    farmActivity: data.farmActivity,
    deviceActivity: data.deviceActivity,
    summary: data.summary,
  });
});

app.get('/api/analytics/export.csv', requireAuth, (req: AuthenticatedRequest, res) => {
  const data = buildAnalytics(req.session!.userId, req.session!.role === 'admin', req.query);
  const csv = generateCsvReport(
    ['Event ID', 'Date & Time', 'Farm', 'Device Code', 'Device Name', 'Event Type', 'LED', 'Buzzer', 'Status', 'Simulated', 'Description'],
    data.motionRows.map((r) => [
      Number(r.id),
      String(r.created_at),
      String(r.farm_name),
      String(r.device_code),
      String(r.device_name),
      String(r.event_type),
      r.led_triggered ? 'ON' : 'OFF',
      r.buzzer_triggered ? 'ON' : 'OFF',
      String(r.status),
      r.is_simulated ? 'Yes (Simulation)' : 'No',
      String(r.description),
    ])
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="solarguard-analytics-report.csv"');
  res.send(csv);
});

// ======================= CROP HISTORY, ANALYSIS & SELL PRICE =======================

function mapCropRow(r: Record<string, unknown>) {
  return {
    id: Number(r.id),
    userId: Number(r.user_id),
    farmId: Number(r.farm_id),
    farmName: r.farm_name ? String(r.farm_name) : undefined,
    cropName: String(r.crop_name),
    variety: String(r.variety ?? ''),
    season: r.season as CropSeason,
    sowingDate: String(r.sowing_date),
    harvestDate: r.harvest_date ? String(r.harvest_date) : null,
    areaAcres: Number(r.area_acres),
    yieldQuintals: Number(r.yield_quintals),
    inputCostInr: Number(r.input_cost_inr),
    sellPricePerQuintalInr: Number(r.sell_price_per_quintal_inr),
    totalRevenueInr: Number(r.total_revenue_inr),
    netProfitInr: Number(r.net_profit_inr),
    lossPreventedPercent: Number(r.loss_prevented_percent),
    protectedValueInr: Number(r.protected_value_inr),
    mandiName: String(r.mandi_name ?? ''),
    status: r.status as CropStatus,
    notes: String(r.notes ?? ''),
    createdAt: String(r.created_at),
  };
}

app.get('/api/crops/analytics', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const showAll = isAdmin && req.query.all === '1';
  const farmId = req.query.farmId ? Number(req.query.farmId) : null;
  const season = typeof req.query.season === 'string' && req.query.season !== 'all' ? req.query.season : null;
  const status = typeof req.query.status === 'string' && req.query.status !== 'all' ? req.query.status : null;
  const selectedCrop =
    typeof req.query.cropName === 'string' && req.query.cropName ? req.query.cropName : null;

  const where: string[] = [];
  const params: (string | number)[] = [];
  if (!showAll) {
    where.push('c.user_id = ?');
    params.push(userId);
  }
  if (farmId) {
    where.push('c.farm_id = ?');
    params.push(farmId);
  }
  if (season) {
    where.push('c.season = ?');
    params.push(season);
  }
  if (status) {
    where.push('c.status = ?');
    params.push(status);
  }
  const whereSql = where.length ? `WHERE ${where.join(' AND ')}` : '';

  const rows = db
    .prepare(
      `SELECT c.*, f.name as farm_name
       FROM crop_cycles c
       JOIN farms f ON f.id = c.farm_id
       ${whereSql}
       ORDER BY c.sowing_date DESC, c.id DESC`
    )
    .all(...params) as Record<string, unknown>[];

  const cycles = rows.map(mapCropRow);

  const marketRows = db
    .prepare(
      `SELECT * FROM market_prices
       ORDER BY recorded_date DESC, id DESC`
    )
    .all() as Record<string, unknown>[];

  const marketPrices = marketRows.map((m) => ({
    id: Number(m.id),
    cropName: String(m.crop_name),
    mandiName: String(m.mandi_name),
    minPriceInr: Number(m.min_price_inr),
    modalPriceInr: Number(m.modal_price_inr),
    maxPriceInr: Number(m.max_price_inr),
    recordedDate: String(m.recorded_date),
    sourceType: (m.source_type === 'user' ? 'user' : 'reference') as 'reference' | 'user',
  }));

  const trendCrop = selectedCrop || cycles[0]?.cropName || 'Grapes';
  const priceTrend = marketPrices
    .filter((p) => p.cropName.toLowerCase() === trendCrop.toLowerCase())
    .slice(0, 10)
    .reverse()
    .map((p) => ({
      label: p.recordedDate.slice(5),
      value: p.modalPriceInr,
      cropName: p.cropName,
    }));

  const cropAgg = new Map<string, { revenueInr: number; costInr: number; profitInr: number }>();
  for (const c of cycles) {
    const prev = cropAgg.get(c.cropName) ?? { revenueInr: 0, costInr: 0, profitInr: 0 };
    prev.revenueInr += c.totalRevenueInr;
    prev.costInr += c.inputCostInr;
    prev.profitInr += c.netProfitInr;
    cropAgg.set(c.cropName, prev);
  }

  const totalYieldQuintals = Number(cycles.reduce((s, c) => s + c.yieldQuintals, 0).toFixed(1));
  const totalRevenueInr = Math.round(cycles.reduce((s, c) => s + c.totalRevenueInr, 0));
  const totalInputCostInr = Math.round(cycles.reduce((s, c) => s + c.inputCostInr, 0));
  const totalNetProfitInr = Math.round(cycles.reduce((s, c) => s + c.netProfitInr, 0));
  const totalProtectedValueInr = Math.round(cycles.reduce((s, c) => s + c.protectedValueInr, 0));
  const pricedCycles = cycles.filter((c) => c.sellPricePerQuintalInr > 0);
  const avgSellPriceInr =
    pricedCycles.length > 0
      ? Math.round(
          pricedCycles.reduce((s, c) => s + c.sellPricePerQuintalInr, 0) / pricedCycles.length
        )
      : 0;

  res.json({
    summary: {
      totalCycles: cycles.length,
      soldCycles: cycles.filter((c) => c.status === 'sold').length,
      totalYieldQuintals,
      totalRevenueInr,
      totalInputCostInr,
      totalNetProfitInr,
      avgSellPriceInr,
      totalProtectedValueInr,
    },
    revenueByCrop: Array.from(cropAgg.entries()).map(([cropName, vals]) => ({
      cropName,
      ...vals,
    })),
    priceTrend,
    cycles,
    marketPrices,
  });
});

app.post('/api/crops', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const farmId = Number(req.body?.farmId);
  const cropName = cleanText(req.body?.cropName, 80);
  const variety = cleanText(req.body?.variety, 80);
  const season: CropSeason = ['Kharif', 'Rabi', 'Zaid', 'Perennial'].includes(req.body?.season)
    ? req.body.season
    : 'Kharif';
  const sowingDate = cleanText(req.body?.sowingDate, 20) || new Date().toISOString().slice(0, 10);
  const harvestDate = cleanText(req.body?.harvestDate, 20) || null;
  const areaAcres = Number(req.body?.areaAcres ?? 1);
  const yieldQuintals = Number(req.body?.yieldQuintals ?? 0);
  const inputCostInr = Number(req.body?.inputCostInr ?? 0);
  const sellPricePerQuintalInr = Number(req.body?.sellPricePerQuintalInr ?? 0);
  const lossPreventedPercent = Number(req.body?.lossPreventedPercent ?? 15);
  const mandiName = cleanText(req.body?.mandiName, 100) || 'Local APMC Mandi';
  const status: CropStatus = ['growing', 'harvested', 'sold'].includes(req.body?.status)
    ? req.body.status
    : 'growing';
  const notes = cleanText(req.body?.notes, 500);

  if (!farmId || cropName.length < 2 || areaAcres <= 0) {
    res.status(400).json({ error: 'Farm, crop name, and positive planted area are required.' });
    return;
  }

  const farmRow = db.prepare(`SELECT id, user_id FROM farms WHERE id = ?`).get(farmId) as
    | { id: number; user_id: number }
    | undefined;
  if (!farmRow) {
    res.status(404).json({ error: 'Selected farm does not exist.' });
    return;
  }
  if (!isAdmin && farmRow.user_id !== userId) {
    res.status(403).json({ error: 'You do not own the selected farm.' });
    return;
  }

  const fin = calculateCropFinancials({
    areaAcres,
    yieldQuintals,
    inputCostInr,
    sellPricePerQuintalInr,
    lossPreventedPercent,
  });

  const info = db
    .prepare(
      `INSERT INTO crop_cycles (
        user_id, farm_id, crop_name, variety, season, sowing_date, harvest_date,
        area_acres, yield_quintals, input_cost_inr, sell_price_per_quintal_inr,
        total_revenue_inr, net_profit_inr, loss_prevented_percent, protected_value_inr,
        mandi_name, status, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      farmRow.user_id,
      farmId,
      cropName,
      variety,
      season,
      sowingDate,
      harvestDate,
      areaAcres,
      yieldQuintals,
      inputCostInr,
      sellPricePerQuintalInr,
      fin.totalRevenueInr,
      fin.netProfitInr,
      lossPreventedPercent,
      fin.protectedValueInr,
      mandiName,
      status,
      notes
    );

  const newId = Number(info.lastInsertRowid);
  logActivity(userId, 'CROP_CYCLE_ADDED', 'crop_cycle', newId, `Recorded crop cycle "${cropName}" (${season}).`);
  res.status(201).json({ id: newId });
});

app.put('/api/crops/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const cropId = Number(req.params.id);
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';

  const existing = db.prepare(`SELECT * FROM crop_cycles WHERE id = ?`).get(cropId) as
    | Record<string, unknown>
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Crop record not found.' });
    return;
  }
  if (!isAdmin && Number(existing.user_id) !== userId) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  const cropName = cleanText(req.body?.cropName || existing.crop_name, 80);
  const variety = cleanText(req.body?.variety ?? existing.variety, 80);
  const season: CropSeason = ['Kharif', 'Rabi', 'Zaid', 'Perennial'].includes(req.body?.season)
    ? req.body.season
    : (existing.season as CropSeason);
  const sowingDate = cleanText(req.body?.sowingDate || existing.sowing_date, 20);
  const harvestDate =
    req.body?.harvestDate === null
      ? null
      : cleanText(req.body?.harvestDate ?? existing.harvest_date, 20) || null;
  const areaAcres = Number(req.body?.areaAcres ?? existing.area_acres);
  const yieldQuintals = Number(req.body?.yieldQuintals ?? existing.yield_quintals);
  const inputCostInr = Number(req.body?.inputCostInr ?? existing.input_cost_inr);
  const sellPricePerQuintalInr = Number(
    req.body?.sellPricePerQuintalInr ?? existing.sell_price_per_quintal_inr
  );
  const lossPreventedPercent = Number(
    req.body?.lossPreventedPercent ?? existing.loss_prevented_percent
  );
  const mandiName = cleanText(req.body?.mandiName ?? existing.mandi_name, 100);
  const status: CropStatus = ['growing', 'harvested', 'sold'].includes(req.body?.status)
    ? req.body.status
    : (existing.status as CropStatus);
  const notes = cleanText(req.body?.notes ?? existing.notes, 500);

  const fin = calculateCropFinancials({
    areaAcres,
    yieldQuintals,
    inputCostInr,
    sellPricePerQuintalInr,
    lossPreventedPercent,
  });

  db.prepare(
    `UPDATE crop_cycles
     SET crop_name = ?, variety = ?, season = ?, sowing_date = ?, harvest_date = ?,
         area_acres = ?, yield_quintals = ?, input_cost_inr = ?, sell_price_per_quintal_inr = ?,
         total_revenue_inr = ?, net_profit_inr = ?, loss_prevented_percent = ?, protected_value_inr = ?,
         mandi_name = ?, status = ?, notes = ?
     WHERE id = ?`
  ).run(
    cropName,
    variety,
    season,
    sowingDate,
    harvestDate,
    areaAcres,
    yieldQuintals,
    inputCostInr,
    sellPricePerQuintalInr,
    fin.totalRevenueInr,
    fin.netProfitInr,
    lossPreventedPercent,
    fin.protectedValueInr,
    mandiName,
    status,
    notes,
    cropId
  );

  logActivity(userId, 'CROP_CYCLE_UPDATED', 'crop_cycle', cropId, `Updated crop "${cropName}" (${status}).`);
  res.json({ ok: true });
});

app.delete('/api/crops/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const cropId = Number(req.params.id);
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';

  const existing = db.prepare(`SELECT id, user_id, crop_name FROM crop_cycles WHERE id = ?`).get(cropId) as
    | { id: number; user_id: number; crop_name: string }
    | undefined;
  if (!existing) {
    res.status(404).json({ error: 'Crop record not found.' });
    return;
  }
  if (!isAdmin && existing.user_id !== userId) {
    res.status(403).json({ error: 'Permission denied.' });
    return;
  }

  db.prepare(`DELETE FROM crop_cycles WHERE id = ?`).run(cropId);
  logActivity(userId, 'CROP_CYCLE_DELETED', 'crop_cycle', cropId, `Deleted crop "${existing.crop_name}".`);
  res.json({ ok: true });
});

app.post('/api/market-prices', requireAuth, (req: AuthenticatedRequest, res) => {
  const cropName = cleanText(req.body?.cropName, 80);
  const mandiName = cleanText(req.body?.mandiName, 100);
  const modalPriceInr = Number(req.body?.modalPriceInr ?? 0);
  const minPriceInr = Number(req.body?.minPriceInr ?? Math.round(modalPriceInr * 0.85));
  const maxPriceInr = Number(req.body?.maxPriceInr ?? Math.round(modalPriceInr * 1.15));
  const recordedDate =
    cleanText(req.body?.recordedDate, 20) || new Date().toISOString().slice(0, 10);

  if (cropName.length < 2 || mandiName.length < 2 || modalPriceInr <= 0) {
    res.status(400).json({ error: 'Crop name, Mandi name, and positive modal sell price are required.' });
    return;
  }

  const info = db
    .prepare(
      `INSERT INTO market_prices (crop_name, mandi_name, min_price_inr, modal_price_inr, max_price_inr, recorded_date, source_type)
       VALUES (?, ?, ?, ?, ?, ?, 'user')`
    )
    .run(cropName, mandiName, minPriceInr, modalPriceInr, maxPriceInr, recordedDate);

  logActivity(
    req.session!.userId,
    'MARKET_PRICE_LOGGED',
    'market_price',
    Number(info.lastInsertRowid),
    `Recorded ${cropName} mandi price ₹${modalPriceInr}/qtl at ${mandiName}.`
  );
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

app.get('/api/crops/export.csv', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const showAll = isAdmin && req.query.all === '1';

  const rows = db
    .prepare(
      `SELECT c.*, f.name as farm_name
       FROM crop_cycles c
       JOIN farms f ON f.id = c.farm_id
       ${showAll ? '' : 'WHERE c.user_id = ?'}
       ORDER BY c.sowing_date DESC`
    )
    .all(...(showAll ? [] : [userId])) as Record<string, unknown>[];

  const csv = generateCsvReport(
    [
      'ID',
      'Farm',
      'Crop',
      'Variety',
      'Season',
      'Sowing Date',
      'Harvest Date',
      'Acres',
      'Yield (Qtl)',
      'Input Cost (INR)',
      'Sell Price (INR/Qtl)',
      'Total Revenue (INR)',
      'Net Profit (INR)',
      'Protected Value (INR)',
      'Mandi',
      'Status',
    ],
    rows.map((r) => [
      Number(r.id),
      String(r.farm_name),
      String(r.crop_name),
      String(r.variety),
      String(r.season),
      String(r.sowing_date),
      r.harvest_date ? String(r.harvest_date) : '',
      Number(r.area_acres),
      Number(r.yield_quintals),
      Number(r.input_cost_inr),
      Number(r.sell_price_per_quintal_inr),
      Number(r.total_revenue_inr),
      Number(r.net_profit_inr),
      Number(r.protected_value_inr),
      String(r.mandi_name),
      String(r.status),
    ])
  );
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="solarguard-crop-history-prices.csv"');
  res.send(csv);
});

// ======================= USER SETTINGS & DATA BACKUP =======================

app.get('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const row = db
    .prepare(`SELECT * FROM user_settings WHERE user_id = ?`)
    .get(req.session!.userId) as Record<string, unknown>;
  res.json({ settings: mapSettingsRow(row) });
});

app.put('/api/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const theme = req.body?.theme === 'dark' ? 'dark' : 'light';
  const language = ['en', 'mr', 'hi'].includes(req.body?.language) ? req.body.language : 'en';
  const browserNotifications = req.body?.browserNotifications ? 1 : 0;
  const soundAlerts = req.body?.soundAlerts ? 1 : 0;
  const lowBatteryThreshold = Math.min(50, Math.max(5, Number(req.body?.lowBatteryThreshold ?? 20)));
  const pollingIntervalSec = Math.min(30, Math.max(2, Number(req.body?.pollingIntervalSec ?? 4)));
  const showWeatherWidget = req.body?.showWeatherWidget === false ? 0 : 1;
  const showSolarWidget = req.body?.showSolarWidget === false ? 0 : 1;
  const showAnalyticsWidget = req.body?.showAnalyticsWidget === false ? 0 : 1;

  db.prepare(
    `UPDATE user_settings
     SET theme = ?, language = ?, browser_notifications = ?, sound_alerts = ?,
         low_battery_threshold = ?, polling_interval_sec = ?,
         show_weather_widget = ?, show_solar_widget = ?, show_analytics_widget = ?
     WHERE user_id = ?`
  ).run(
    theme,
    language,
    browserNotifications,
    soundAlerts,
    lowBatteryThreshold,
    pollingIntervalSec,
    showWeatherWidget,
    showSolarWidget,
    showAnalyticsWidget,
    userId
  );

  logActivity(userId, 'SETTINGS_UPDATED', 'user_settings', userId, `Updated theme=${theme}, language=${language}.`);
  const updated = db
    .prepare(`SELECT * FROM user_settings WHERE user_id = ?`)
    .get(userId) as Record<string, unknown>;
  res.json({ settings: mapSettingsRow(updated) });
});

app.get('/api/backup/export', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.session!.userId;
  const isAdmin = req.session!.role === 'admin';
  const farms = db
    .prepare(isAdmin ? `SELECT * FROM farms` : `SELECT * FROM farms WHERE user_id = ?`)
    .all(...(isAdmin ? [] : [userId]));
  const devices = db
    .prepare(isAdmin ? `SELECT * FROM devices` : `SELECT * FROM devices WHERE user_id = ?`)
    .all(...(isAdmin ? [] : [userId]));
  const alerts = db
    .prepare(isAdmin ? `SELECT * FROM alerts` : `SELECT * FROM alerts WHERE user_id = ?`)
    .all(...(isAdmin ? [] : [userId]));

  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="solarguard-backup.json"');
  res.send(
    JSON.stringify(
      {
        exportedAt: new Date().toISOString(),
        scope: isAdmin ? 'system' : 'farmer',
        farms,
        devices,
        alerts,
      },
      null,
      2
    )
  );
});

// ======================= ADMIN ROUTES =======================

app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT u.id, u.full_name, u.email, u.phone, u.role, u.is_active, u.email_verified, u.avatar_url, u.created_at,
        (SELECT COUNT(*) FROM farms f WHERE f.user_id = u.id) as farm_count,
        (SELECT COUNT(*) FROM devices d WHERE d.user_id = u.id) as device_count
       FROM users u
       ORDER BY u.created_at DESC`
    )
    .all() as Record<string, unknown>[];

  res.json({
    users: rows.map((r) => ({
      ...mapUserRow(r),
      farmCount: Number(r.farm_count ?? 0),
      deviceCount: Number(r.device_count ?? 0),
    })),
  });
});

app.patch('/api/admin/users/:id/status', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const targetId = Number(req.params.id);
  const isActive = req.body?.isActive ? 1 : 0;

  if (targetId === req.session!.userId && isActive === 0) {
    res.status(400).json({ error: 'Administrators cannot deactivate their own active account.' });
    return;
  }

  const target = db.prepare(`SELECT id, email FROM users WHERE id = ?`).get(targetId) as
    | { id: number; email: string }
    | undefined;
  if (!target) {
    res.status(404).json({ error: 'User not found.' });
    return;
  }

  db.prepare(`UPDATE users SET is_active = ? WHERE id = ?`).run(isActive, targetId);
  logActivity(
    req.session!.userId,
    isActive ? 'USER_ACTIVATED' : 'USER_DEACTIVATED',
    'user',
    targetId,
    `${isActive ? 'Activated' : 'Deactivated'} user account ${target.email}.`
  );
  res.json({ ok: true });
});

app.get('/api/admin/activity-logs', requireAuth, requireAdmin, (_req, res) => {
  const rows = db
    .prepare(
      `SELECT l.*, u.full_name as user_name, u.email as user_email
       FROM activity_logs l
       LEFT JOIN users u ON u.id = l.user_id
       ORDER BY l.created_at DESC
       LIMIT 120`
    )
    .all() as Record<string, unknown>[];

  res.json({
    logs: rows.map((l) => ({
      id: Number(l.id),
      userId: l.user_id ? Number(l.user_id) : null,
      userName: l.user_name ? String(l.user_name) : 'System',
      userEmail: l.user_email ? String(l.user_email) : '',
      action: String(l.action),
      entityType: String(l.entity_type),
      entityId: l.entity_id ? Number(l.entity_id) : null,
      details: String(l.details),
      createdAt: String(l.created_at),
    })),
  });
});

app.get('/api/admin/settings', requireAuth, requireAdmin, (_req, res) => {
  const rows = db.prepare(`SELECT key, value, updated_at FROM app_settings`).all() as {
    key: string;
    value: string;
    updated_at: string;
  }[];
  const map: Record<string, string> = {};
  for (const r of rows) map[r.key] = r.value;
  res.json({ appSettings: map });
});

app.put('/api/admin/settings', requireAuth, requireAdmin, (req: AuthenticatedRequest, res) => {
  const entries = req.body?.appSettings as Record<string, string> | undefined;
  if (!entries || typeof entries !== 'object') {
    res.status(400).json({ error: 'Invalid settings payload.' });
    return;
  }
  const upsert = db.prepare(
    `INSERT INTO app_settings (key, value, updated_at) VALUES (?, ?, datetime('now'))
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`
  );
  for (const [k, v] of Object.entries(entries)) {
    upsert.run(cleanText(k, 80), cleanText(String(v), 200));
  }
  logActivity(req.session!.userId, 'APP_SETTINGS_UPDATED', 'app_settings', null, 'Updated global SolarGuard settings.');
  res.json({ ok: true });
});

// Guarantee JSON errors/404 for API endpoints so Express never returns non-JSON HTML/text
app.use('/api', (_req, res) => {
  res.status(404).json({ error: 'API endpoint not found.' });
});

app.use(
  (
    err: unknown,
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    if (res.headersSent) {
      next(err);
      return;
    }
    const status =
      typeof (err as { status?: unknown })?.status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message =
      err instanceof Error && err.message ? err.message : 'Unexpected server error.';
    if (req.path.startsWith('/api')) {
      res.status(status).json({ error: message });
      return;
    }
    next(err);
  }
);

// ======================= VITE / STATIC SERVING =======================

async function startServer() {
  const distPath = path.resolve(process.cwd(), 'dist');
  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(distPath);

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SolarGuard server listening on http://localhost:${PORT}`);
  });
}

export { app };
export default app;

const isVercel = Boolean(process.env.VERCEL || process.env.VERCEL_ENV || process.env.NOW_REGION);
if (!isVercel) {
  startServer();
}

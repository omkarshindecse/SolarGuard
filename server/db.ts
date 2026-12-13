import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { hashPassword } from './security.ts';

function resolveDbPath(): string {
  if (process.env.SOLARGUARD_DB_PATH) {
    return process.env.SOLARGUARD_DB_PATH;
  }
  if (process.env.VERCEL || process.env.VERCEL_ENV || process.env.NOW_REGION) {
    return path.join(os.tmpdir(), 'solarguard.db');
  }
  const localPath = path.resolve(process.cwd(), 'solarguard.db');
  try {
    fs.accessSync(path.dirname(localPath), fs.constants.W_OK);
    return localPath;
  } catch {
    return path.join(os.tmpdir(), 'solarguard.db');
  }
}

const DB_PATH = resolveDbPath();

export const db = new DatabaseSync(DB_PATH);

try {
  db.exec('PRAGMA journal_mode = WAL;');
} catch {
  // Ignore WAL mode failure on restricted filesystems
}
db.exec('PRAGMA foreign_keys = ON;');

export function initDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL UNIQUE,
      phone TEXT NOT NULL DEFAULT '',
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('admin', 'farmer')) DEFAULT 'farmer',
      is_active INTEGER NOT NULL DEFAULT 1,
      email_verified INTEGER NOT NULL DEFAULT 1,
      avatar_url TEXT DEFAULT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS farms (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      name TEXT NOT NULL,
      location TEXT NOT NULL,
      crop_type TEXT NOT NULL,
      size_acres REAL NOT NULL DEFAULT 1.0,
      description TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL CHECK(status IN ('active', 'inactive')) DEFAULT 'active',
      latitude REAL NOT NULL DEFAULT 19.9975,
      longitude REAL NOT NULL DEFAULT 73.7898,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS devices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      farm_id INTEGER NOT NULL,
      user_id INTEGER NOT NULL,
      hardware_type TEXT NOT NULL DEFAULT 'SolarGuard Mk-I (Arduino Uno + PIR + 12V Solar)',
      installation_date TEXT NOT NULL,
      status TEXT NOT NULL CHECK(status IN ('online', 'offline', 'low_battery', 'sensor_error', 'maintenance_required')) DEFAULT 'online',
      battery_percentage INTEGER NOT NULL DEFAULT 85,
      last_communication TEXT NOT NULL DEFAULT (datetime('now')),
      description TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS simulation_states (
      device_id INTEGER PRIMARY KEY,
      pir_status TEXT NOT NULL CHECK(pir_status IN ('ready', 'motion_detected', 'no_motion', 'sensor_error', 'offline')) DEFAULT 'ready',
      led_status TEXT NOT NULL CHECK(led_status IN ('ON', 'OFF')) DEFAULT 'OFF',
      buzzer_status TEXT NOT NULL CHECK(buzzer_status IN ('ON', 'OFF')) DEFAULT 'OFF',
      charging_status TEXT NOT NULL CHECK(charging_status IN ('charging', 'not_charging', 'low_battery')) DEFAULT 'charging',
      battery_percentage INTEGER NOT NULL DEFAULT 85,
      battery_voltage REAL NOT NULL DEFAULT 12.7,
      solar_voltage REAL NOT NULL DEFAULT 18.2,
      solar_current_ma INTEGER NOT NULL DEFAULT 540,
      daily_detections INTEGER NOT NULL DEFAULT 0,
      last_detection_at TEXT DEFAULT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS motion_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id INTEGER NOT NULL,
      farm_id INTEGER NOT NULL,
      event_type TEXT NOT NULL CHECK(event_type IN ('motion_detected', 'no_motion', 'sensor_error', 'system_reset')),
      description TEXT NOT NULL,
      led_triggered INTEGER NOT NULL DEFAULT 0,
      buzzer_triggered INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('active', 'cleared', 'attention')) DEFAULT 'active',
      is_simulated INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE,
      FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS alerts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      farm_id INTEGER DEFAULT NULL,
      device_id INTEGER DEFAULT NULL,
      alert_type TEXT NOT NULL,
      severity TEXT NOT NULL CHECK(severity IN ('info', 'warning', 'critical')) DEFAULT 'warning',
      description TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      is_resolved INTEGER NOT NULL DEFAULT 0,
      resolution_note TEXT DEFAULT NULL,
      is_simulated INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      resolved_at TEXT DEFAULT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE SET NULL,
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS battery_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      device_id INTEGER NOT NULL,
      battery_percentage INTEGER NOT NULL,
      battery_voltage REAL NOT NULL,
      solar_voltage REAL NOT NULL,
      charging_status TEXT NOT NULL CHECK(charging_status IN ('charging', 'not_charging', 'low_battery')),
      is_simulated INTEGER NOT NULL DEFAULT 1,
      recorded_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (device_id) REFERENCES devices(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS user_settings (
      user_id INTEGER PRIMARY KEY,
      theme TEXT NOT NULL CHECK(theme IN ('light', 'dark')) DEFAULT 'light',
      language TEXT NOT NULL CHECK(language IN ('en', 'mr', 'hi')) DEFAULT 'en',
      browser_notifications INTEGER NOT NULL DEFAULT 1,
      sound_alerts INTEGER NOT NULL DEFAULT 1,
      low_battery_threshold INTEGER NOT NULL DEFAULT 20,
      polling_interval_sec INTEGER NOT NULL DEFAULT 4,
      show_weather_widget INTEGER NOT NULL DEFAULT 1,
      show_solar_widget INTEGER NOT NULL DEFAULT 1,
      show_analytics_widget INTEGER NOT NULL DEFAULT 1,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS activity_logs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER DEFAULT NULL,
      action TEXT NOT NULL,
      entity_type TEXT NOT NULL,
      entity_id INTEGER DEFAULT NULL,
      details TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS password_resets (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      token_hash TEXT NOT NULL UNIQUE,
      expires_at TEXT NOT NULL,
      used INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS contact_inquiries (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      full_name TEXT NOT NULL,
      email TEXT NOT NULL,
      subject TEXT NOT NULL,
      message TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS crop_cycles (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      farm_id INTEGER NOT NULL,
      crop_name TEXT NOT NULL,
      variety TEXT NOT NULL DEFAULT '',
      season TEXT NOT NULL CHECK(season IN ('Kharif', 'Rabi', 'Zaid', 'Perennial')) DEFAULT 'Kharif',
      sowing_date TEXT NOT NULL,
      harvest_date TEXT DEFAULT NULL,
      area_acres REAL NOT NULL DEFAULT 1.0,
      yield_quintals REAL NOT NULL DEFAULT 0,
      input_cost_inr REAL NOT NULL DEFAULT 0,
      sell_price_per_quintal_inr REAL NOT NULL DEFAULT 0,
      total_revenue_inr REAL NOT NULL DEFAULT 0,
      net_profit_inr REAL NOT NULL DEFAULT 0,
      loss_prevented_percent REAL NOT NULL DEFAULT 15,
      protected_value_inr REAL NOT NULL DEFAULT 0,
      mandi_name TEXT NOT NULL DEFAULT 'Local APMC Mandi',
      status TEXT NOT NULL CHECK(status IN ('growing', 'harvested', 'sold')) DEFAULT 'growing',
      notes TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (farm_id) REFERENCES farms(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS market_prices (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      crop_name TEXT NOT NULL,
      mandi_name TEXT NOT NULL,
      min_price_inr REAL NOT NULL,
      modal_price_inr REAL NOT NULL,
      max_price_inr REAL NOT NULL,
      recorded_date TEXT NOT NULL,
      source_type TEXT NOT NULL CHECK(source_type IN ('reference', 'user')) DEFAULT 'reference',
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE INDEX IF NOT EXISTS idx_farms_user ON farms(user_id);
    CREATE INDEX IF NOT EXISTS idx_devices_farm ON devices(farm_id);
    CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);
    CREATE INDEX IF NOT EXISTS idx_motion_device ON motion_events(device_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_alerts_user ON alerts(user_id, is_read, created_at);
    CREATE INDEX IF NOT EXISTS idx_battery_device ON battery_logs(device_id, recorded_at);
    CREATE INDEX IF NOT EXISTS idx_activity_user ON activity_logs(user_id, created_at);
    CREATE INDEX IF NOT EXISTS idx_crops_user ON crop_cycles(user_id, farm_id);
  `);

  // Safe schema upgrades for existing databases
  const devCols = db.prepare(`PRAGMA table_info(devices)`).all() as { name: string }[];
  const colNames = new Set(devCols.map((c) => c.name));
  if (!colNames.has('control_mode')) {
    db.exec(`ALTER TABLE devices ADD COLUMN control_mode TEXT NOT NULL DEFAULT 'auto_sim'`);
  }
  if (!colNames.has('solar_wattage')) {
    db.exec(`ALTER TABLE devices ADD COLUMN solar_wattage INTEGER NOT NULL DEFAULT 20`);
  }
  if (!colNames.has('pir_sensitivity')) {
    db.exec(`ALTER TABLE devices ADD COLUMN pir_sensitivity TEXT NOT NULL DEFAULT 'medium'`);
  }

  seedDemoData();
  seedCropAndMarketData();
}

function seedDemoData(): void {
  const existing = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number };
  if (existing.cnt > 0) return;

  const insertUser = db.prepare(`
    INSERT INTO users (full_name, email, phone, password_hash, role, is_active, email_verified)
    VALUES (?, ?, ?, ?, ?, 1, 1)
  `);

  const adminRes = insertUser.run(
    'Dr. Vikram Kulkarni',
    'admin@solarguard.local',
    '+91 98230 11220',
    hashPassword('Admin@123'),
    'admin'
  );
  const farmer1Res = insertUser.run(
    'Rajesh Patil',
    'farmer@solarguard.local',
    '+91 98765 43210',
    hashPassword('Farmer@123'),
    'farmer'
  );
  const farmer2Res = insertUser.run(
    'Anita Deshmukh',
    'anita@solarguard.local',
    '+91 97654 22119',
    hashPassword('Farmer@123'),
    'farmer'
  );

  const adminId = Number(adminRes.lastInsertRowid);
  const farmer1Id = Number(farmer1Res.lastInsertRowid);
  const farmer2Id = Number(farmer2Res.lastInsertRowid);

  const insertSettings = db.prepare(`INSERT INTO user_settings (user_id) VALUES (?)`);
  insertSettings.run(adminId);
  insertSettings.run(farmer1Id);
  insertSettings.run(farmer2Id);

  const insertFarm = db.prepare(`
    INSERT INTO farms (user_id, name, location, crop_type, size_acres, description, status, latitude, longitude)
    VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)
  `);

  const farm1 = Number(
    insertFarm.run(
      farmer1Id,
      'Sahyadri Grape & Maize Estate',
      'Nashik, Maharashtra',
      'Grapes & Sweet Maize',
      6.5,
      'Demo irrigated vineyard and maize perimeter protected against starlings and small rodents.',
      19.9975,
      73.7898
    ).lastInsertRowid
  );
  const farm2 = Number(
    insertFarm.run(
      farmer1Id,
      'Green Valley Vegetable Plot',
      'Baramati, Pune',
      'Tomatoes & Brinjal',
      3.8,
      'Demo open vegetable plot situated away from grid power lines; powered strictly by solar panels.',
      18.1516,
      74.5778
    ).lastInsertRowid
  );
  const farm3 = Number(
    insertFarm.run(
      farmer2Id,
      'Krishna Pomegranate Orchard',
      'Phaltan, Satara',
      'Pomegranate',
      5.2,
      'Demo orchard perimeter monitored during early morning and dusk bird activity windows.',
      17.9912,
      74.4326
    ).lastInsertRowid
  );

  const insertDevice = db.prepare(`
    INSERT INTO devices (device_code, name, farm_id, user_id, hardware_type, installation_date, status, battery_percentage, last_communication, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const now = new Date();
  const hoursAgo = (h: number) => new Date(now.getTime() - h * 3600 * 1000).toISOString();
  const daysAgo = (d: number, hourOffset = 6) =>
    new Date(now.getTime() - d * 24 * 3600 * 1000 + hourOffset * 3600 * 1000).toISOString();

  const dev1 = Number(
    insertDevice.run(
      'SG-NSK-001',
      'North Perimeter Guard',
      farm1,
      farmer1Id,
      'SolarGuard Mk-I (Arduino Uno + HC-SR501 PIR + 12V Solar)',
      '2026-09-14',
      'online',
      88,
      hoursAgo(0.1),
      'Demo unit mounted on 2.2m galvanized mast facing north vineyard fence.'
    ).lastInsertRowid
  );
  const dev2 = Number(
    insertDevice.run(
      'SG-NSK-002',
      'East Maize Watchtower',
      farm1,
      farmer1Id,
      'SolarGuard Mk-I (Arduino Uno + HC-SR501 PIR + 12V Solar)',
      '2026-10-02',
      'online',
      76,
      hoursAgo(0.25),
      'Demo unit covering eastern maize boundary with dual flashing LED beacon.'
    ).lastInsertRowid
  );
  const dev3 = Number(
    insertDevice.run(
      'SG-PNE-003',
      'South Tomato Sensor Post',
      farm2,
      farmer1Id,
      'SolarGuard Mk-II (Arduino Uno + Dual PIR + 20W Solar Panel)',
      '2026-10-20',
      'low_battery',
      19,
      hoursAgo(0.4),
      'Demo unit operating under shaded tree canopy; low battery warning active.'
    ).lastInsertRowid
  );
  const dev4 = Number(
    insertDevice.run(
      'SG-STR-004',
      'Orchard Gate Sentinel',
      farm3,
      farmer2Id,
      'SolarGuard Mk-I (Arduino Uno + HC-SR501 PIR + 12V Solar)',
      '2026-11-05',
      'online',
      92,
      hoursAgo(0.15),
      'Demo pomegranate orchard entrance node.'
    ).lastInsertRowid
  );

  const insertSim = db.prepare(`
    INSERT INTO simulation_states (
      device_id, pir_status, led_status, buzzer_status, charging_status,
      battery_percentage, battery_voltage, solar_voltage, solar_current_ma,
      daily_detections, last_detection_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  insertSim.run(dev1, 'ready', 'OFF', 'OFF', 'charging', 88, 12.82, 18.4, 590, 3, hoursAgo(1.2), hoursAgo(0.1));
  insertSim.run(dev2, 'ready', 'OFF', 'OFF', 'charging', 76, 12.64, 18.1, 480, 2, hoursAgo(2.8), hoursAgo(0.25));
  insertSim.run(dev3, 'ready', 'OFF', 'OFF', 'low_battery', 19, 11.42, 12.1, 95, 1, hoursAgo(4.5), hoursAgo(0.4));
  insertSim.run(dev4, 'ready', 'OFF', 'OFF', 'charging', 92, 12.91, 18.5, 620, 2, hoursAgo(1.8), hoursAgo(0.15));

  const insertEvent = db.prepare(`
    INSERT INTO motion_events (device_id, farm_id, event_type, description, led_triggered, buzzer_triggered, status, is_simulated, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);

  // Today + past week events for realistic daily/weekly/monthly analytics
  const seedEvents: [number, number, string, string, number, number, string, string][] = [
    [dev1, farm1, 'motion_detected', 'Simulated flock movement detected on North Perimeter; LED + buzzer engaged.', 1, 1, 'cleared', hoursAgo(1.2)],
    [dev1, farm1, 'no_motion', 'Area clear after deterrent sequence; LED and buzzer returned to OFF.', 0, 0, 'cleared', hoursAgo(1.15)],
    [dev2, farm1, 'motion_detected', 'Simulated small animal movement near East Maize Watchtower.', 1, 1, 'cleared', hoursAgo(2.8)],
    [dev1, farm1, 'motion_detected', 'Simulated early morning bird entry attempt at vineyard row 4.', 1, 1, 'cleared', hoursAgo(4.1)],
    [dev3, farm2, 'motion_detected', 'Simulated motion detected near South Tomato Sensor Post.', 1, 1, 'cleared', hoursAgo(4.5)],
    [dev2, farm1, 'motion_detected', 'Simulated dawn movement along eastern boundary.', 1, 1, 'cleared', hoursAgo(5.2)],
    [dev4, farm3, 'motion_detected', 'Simulated orchard entrance bird detection.', 1, 1, 'cleared', hoursAgo(1.8)],
    [dev1, farm1, 'motion_detected', 'Simulated afternoon bird deterrence cycle.', 1, 1, 'cleared', daysAgo(1)],
    [dev2, farm1, 'motion_detected', 'Simulated evening rodent perimeter trigger.', 1, 1, 'cleared', daysAgo(1, 12)],
    [dev1, farm1, 'motion_detected', 'Simulated morning motion event (Demo).', 1, 1, 'cleared', daysAgo(2)],
    [dev3, farm2, 'motion_detected', 'Simulated afternoon crop border trigger (Demo).', 1, 1, 'cleared', daysAgo(3)],
    [dev1, farm1, 'motion_detected', 'Simulated dawn intrusion deterrent cycle (Demo).', 1, 1, 'cleared', daysAgo(4)],
    [dev2, farm1, 'motion_detected', 'Simulated noon movement detection (Demo).', 1, 1, 'cleared', daysAgo(5)],
    [dev1, farm1, 'motion_detected', 'Simulated weekly baseline event (Demo).', 1, 1, 'cleared', daysAgo(6)],
    [dev1, farm1, 'motion_detected', 'Simulated historical event — 14 days ago (Demo).', 1, 1, 'cleared', daysAgo(14)],
    [dev2, farm1, 'motion_detected', 'Simulated historical event — 21 days ago (Demo).', 1, 1, 'cleared', daysAgo(21)],
  ];
  for (const ev of seedEvents) {
    insertEvent.run(...ev);
  }

  const insertAlert = db.prepare(`
    INSERT INTO alerts (user_id, farm_id, device_id, alert_type, severity, description, is_read, is_resolved, is_simulated, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
  `);
  insertAlert.run(farmer1Id, farm1, dev1, 'Motion Detected', 'warning', 'Simulated PIR motion detected at North Perimeter Guard. LED & buzzer activated.', 0, 0, hoursAgo(1.2));
  insertAlert.run(farmer1Id, farm2, dev3, 'Low Battery', 'critical', 'Simulated battery dropped to 19% (11.42V) on South Tomato Sensor Post. Inspect solar panel angle.', 0, 0, hoursAgo(0.4));
  insertAlert.run(farmer1Id, farm1, dev2, 'Motion Detected', 'warning', 'Simulated small animal movement detected at East Maize Watchtower.', 1, 1, hoursAgo(2.8));
  insertAlert.run(farmer2Id, farm3, dev4, 'Motion Detected', 'warning', 'Simulated orchard gate movement detected and deterred.', 0, 0, hoursAgo(1.8));

  const insertBatteryLog = db.prepare(`
    INSERT INTO battery_logs (device_id, battery_percentage, battery_voltage, solar_voltage, charging_status, is_simulated, recorded_at)
    VALUES (?, ?, ?, ?, ?, 1, ?)
  `);
  const batteryTimeline = [
    [24, 72, 12.5, 0.4, 'not_charging'],
    [20, 68, 12.42, 0.2, 'not_charging'],
    [16, 65, 12.38, 9.8, 'charging'],
    [12, 74, 12.55, 17.6, 'charging'],
    [8, 82, 12.71, 18.5, 'charging'],
    [4, 86, 12.79, 18.4, 'charging'],
    [1, 88, 12.82, 18.4, 'charging'],
  ] as const;
  for (const [h, pct, bv, sv, st] of batteryTimeline) {
    insertBatteryLog.run(dev1, pct, bv, sv, st, hoursAgo(h));
    insertBatteryLog.run(dev2, Math.max(40, pct - 12), Number((bv - 0.18).toFixed(2)), sv, st, hoursAgo(h));
    insertBatteryLog.run(dev3, Math.max(19, pct - 55), Number((bv - 1.1).toFixed(2)), Number((sv * 0.65).toFixed(1)), pct - 55 <= 20 ? 'low_battery' : st, hoursAgo(h));
    insertBatteryLog.run(dev4, Math.min(98, pct + 4), Number((bv + 0.08).toFixed(2)), sv, st, hoursAgo(h));
  }

  const insertActivity = db.prepare(`
    INSERT INTO activity_logs (user_id, action, entity_type, entity_id, details, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertActivity.run(adminId, 'SYSTEM_SEED', 'system', null, 'Initialized SolarGuard demonstration database with simulated devices.', hoursAgo(24));
  insertActivity.run(farmer1Id, 'FARM_CREATED', 'farm', farm1, 'Registered demo farm: Sahyadri Grape & Maize Estate.', hoursAgo(18));
  insertActivity.run(farmer1Id, 'SIMULATION_MOTION', 'device', dev1, 'Triggered demo PIR motion simulation on SG-NSK-001.', hoursAgo(1.2));

  const insertAppSetting = db.prepare(`INSERT OR IGNORE INTO app_settings (key, value) VALUES (?, ?)`);
  insertAppSetting.run('default_polling_interval_sec', '4');
  insertAppSetting.run('low_battery_alert_threshold', '20');
  insertAppSetting.run('simulation_mode_banner', 'true');
  insertAppSetting.run('weather_city_label', 'Nashik, IN');
}

function seedCropAndMarketData(): void {
  const existingCrops = db.prepare('SELECT COUNT(*) as cnt FROM crop_cycles').get() as { cnt: number };
  if (existingCrops.cnt === 0) {
    const farmer1 = db
      .prepare(`SELECT id FROM users WHERE email = 'farmer@solarguard.local'`)
      .get() as { id: number } | undefined;
    const farmer2 = db
      .prepare(`SELECT id FROM users WHERE email = 'anita@solarguard.local'`)
      .get() as { id: number } | undefined;

    if (farmer1) {
      const farms1 = db
        .prepare(`SELECT id, name FROM farms WHERE user_id = ? ORDER BY id ASC`)
        .all(farmer1.id) as { id: number; name: string }[];
      const farmA = farms1[0]?.id;
      const farmB = farms1[1]?.id ?? farmA;

      if (farmA) {
        const insertCrop = db.prepare(`
          INSERT INTO crop_cycles (
            user_id, farm_id, crop_name, variety, season, sowing_date, harvest_date,
            area_acres, yield_quintals, input_cost_inr, sell_price_per_quintal_inr,
            total_revenue_inr, net_profit_inr, loss_prevented_percent, protected_value_inr,
            mandi_name, status, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `);

        insertCrop.run(
          farmer1.id,
          farmA,
          'Grapes',
          'Thompson Seedless',
          'Perennial',
          '2026-06-15',
          '2026-10-28',
          4.0,
          92,
          195000,
          4850,
          446200,
          251200,
          22,
          98164,
          'Nashik Lasalgaon APMC',
          'sold',
          'SolarGuard perimeter units deterred starling flocks during ripening.'
        );
        insertCrop.run(
          farmer1.id,
          farmA,
          'Sweet Maize',
          'Sugar-75 Hybrid',
          'Kharif',
          '2026-07-10',
          '2026-11-05',
          2.5,
          46,
          48000,
          2350,
          108100,
          60100,
          18,
          19458,
          'Nashik APMC',
          'sold',
          'East Maize Watchtower prevented nocturnal rodent & bird cob damage.'
        );
        insertCrop.run(
          farmer1.id,
          farmB,
          'Tomatoes',
          'Abhinav Hybrid',
          'Rabi',
          '2026-10-18',
          '2026-12-08',
          2.2,
          64,
          72000,
          2100,
          134400,
          62400,
          15,
          20160,
          'Baramati Mandi',
          'harvested',
          'Harvested grade-A crates; monitoring market price peak before final sale.'
        );
        insertCrop.run(
          farmer1.id,
          farmB,
          'Onion',
          'N-53 Red',
          'Rabi',
          '2026-11-12',
          null,
          1.6,
          38,
          41000,
          2450,
          93100,
          52100,
          12,
          11172,
          'Lasalgaon Mandi',
          'growing',
          'Standing Rabi crop protected by SG-PNE-003 node.'
        );
      }
    }

    if (farmer2) {
      const farm3 = db
        .prepare(`SELECT id FROM farms WHERE user_id = ? ORDER BY id ASC`)
        .get(farmer2.id) as { id: number } | undefined;
      if (farm3) {
        db.prepare(`
          INSERT INTO crop_cycles (
            user_id, farm_id, crop_name, variety, season, sowing_date, harvest_date,
            area_acres, yield_quintals, input_cost_inr, sell_price_per_quintal_inr,
            total_revenue_inr, net_profit_inr, loss_prevented_percent, protected_value_inr,
            mandi_name, status, notes
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).run(
          farmer2.id,
          farm3.id,
          'Pomegranate',
          'Bhagwa',
          'Perennial',
          '2026-05-20',
          '2026-11-18',
          5.2,
          78,
          210000,
          6400,
          499200,
          289200,
          20,
          99840,
          'Phaltan Fruit Yard',
          'sold',
          'High export-grade fruit retention under orchard perimeter guard.'
        );
      }
    }
  }

  const existingPrices = db.prepare('SELECT COUNT(*) as cnt FROM market_prices').get() as { cnt: number };
  if (existingPrices.cnt === 0) {
    const insertPrice = db.prepare(`
      INSERT INTO market_prices (crop_name, mandi_name, min_price_inr, modal_price_inr, max_price_inr, recorded_date, source_type)
      VALUES (?, ?, ?, ?, ?, ?, 'reference')
    `);
    const rows: [string, string, number, number, number, string][] = [
      ['Grapes', 'Nashik Lasalgaon APMC', 4100, 4850, 5600, '2026-12-12'],
      ['Grapes', 'Nashik Lasalgaon APMC', 3950, 4600, 5300, '2026-12-05'],
      ['Grapes', 'Nashik Lasalgaon APMC', 3800, 4450, 5100, '2026-11-28'],
      ['Grapes', 'Nashik Lasalgaon APMC', 3700, 4300, 4950, '2026-11-21'],
      ['Sweet Maize', 'Nashik APMC', 1950, 2350, 2650, '2026-12-12'],
      ['Sweet Maize', 'Nashik APMC', 1900, 2240, 2550, '2026-12-05'],
      ['Sweet Maize', 'Nashik APMC', 1850, 2180, 2480, '2026-11-28'],
      ['Tomatoes', 'Baramati Mandi', 1650, 2100, 2600, '2026-12-12'],
      ['Tomatoes', 'Baramati Mandi', 1500, 1920, 2350, '2026-12-05'],
      ['Tomatoes', 'Baramati Mandi', 1700, 2050, 2450, '2026-11-28'],
      ['Onion', 'Lasalgaon Mandi', 2000, 2450, 2950, '2026-12-12'],
      ['Onion', 'Lasalgaon Mandi', 1850, 2280, 2750, '2026-12-05'],
      ['Pomegranate', 'Phaltan Fruit Yard', 5400, 6400, 7600, '2026-12-12'],
      ['Soybean', 'Pune Market Yard', 4300, 4720, 5150, '2026-12-12'],
      ['Wheat', 'Pune Market Yard', 2450, 2780, 3100, '2026-12-12'],
    ];
    for (const r of rows) {
      insertPrice.run(...r);
    }
  }
}

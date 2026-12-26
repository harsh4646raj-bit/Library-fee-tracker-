import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const DEFAULT_TEMPLATES = {
  receipt:
    '✅ Payment Received — {{centreName}}\n\n' +
    'Hi {{name}},\n' +
    'Your payment of {{amountPaid}} ({{paymentMethod}}) has been recorded.\n\n' +
    'Receipt: {{receiptNumber}}\n' +
    'Seat: {{seat}} | Shift: {{shift}}\n' +
    'Period: {{startDate}} to {{endDate}} ({{durationMonths}} mo)\n' +
    'Valid Until (Expiry): {{endDate}}\n' +
    'Remaining Balance: {{balanceDue}}\n\n' +
    'Thank you for studying with us!',
  expiring:
    '⏳ Renewal Reminder — {{centreName}}\n\n' +
    'Hi {{name}},\n' +
    'Your seat {{seat}} ({{shift}}) membership is expiring on {{endDate}}.\n' +
    'Please renew soon to keep your dedicated seat.\n\n' +
    'Thank you!',
  overdue:
    '⚠️ Membership Expired — {{centreName}}\n\n' +
    'Hi {{name}},\n' +
    'Your seat {{seat}} ({{shift}}) membership expired on {{endDate}}.\n' +
    'Please contact the desk to renew and retain your seat.\n\n' +
    'Thank you!',
  balance_due:
    '💳 Balance Due Reminder — {{centreName}}\n\n' +
    'Hi {{name}},\n' +
    'You have a pending balance of {{balanceDue}} for seat {{seat}} ({{shift}}, valid until {{endDate}}).\n' +
    'Please clear the remaining amount at your convenience.\n\n' +
    'Thank you!',
};

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS settings (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  centre_name TEXT NOT NULL DEFAULT 'Study Centre',
  centre_phone TEXT NOT NULL DEFAULT '',
  centre_address TEXT NOT NULL DEFAULT '',
  currency_symbol TEXT NOT NULL DEFAULT '₹',
  country_code TEXT NOT NULL DEFAULT '91',
  receipt_prefix TEXT NOT NULL DEFAULT 'RCP',
  expiring_soon_days INTEGER NOT NULL DEFAULT 3,
  grace_period_days INTEGER NOT NULL DEFAULT 3,
  auto_prompt_phone_receipt INTEGER NOT NULL DEFAULT 1,
  template_receipt TEXT NOT NULL,
  template_expiring TEXT NOT NULL,
  template_overdue TEXT NOT NULL,
  template_balance_due TEXT NOT NULL,
  admin_pin_hash TEXT NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS shifts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  start_minute INTEGER NOT NULL CHECK(start_minute >= 0 AND start_minute < 1440),
  end_minute INTEGER NOT NULL CHECK(end_minute >= 0 AND end_minute < 1440),
  default_monthly_fee INTEGER NOT NULL CHECK(default_monthly_fee >= 0),
  color TEXT NOT NULL DEFAULT '#2563eb',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS seats (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  seat_number TEXT NOT NULL UNIQUE,
  zone TEXT NOT NULL DEFAULT 'General',
  is_active INTEGER NOT NULL DEFAULT 1,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS students (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_code TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  email TEXT NOT NULL DEFAULT '',
  address TEXT NOT NULL DEFAULT '',
  id_proof_note TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('active','inactive')) DEFAULT 'active',
  joined_at TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS memberships (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  student_id INTEGER NOT NULL REFERENCES students(id),
  seat_id INTEGER NOT NULL REFERENCES seats(id),
  shift_id INTEGER NOT NULL REFERENCES shifts(id),
  start_date TEXT NOT NULL,
  duration_months INTEGER NOT NULL CHECK(duration_months >= 1),
  end_date TEXT NOT NULL,
  total_fee INTEGER NOT NULL CHECK(total_fee >= 0),
  discount INTEGER NOT NULL DEFAULT 0 CHECK(discount >= 0),
  amount_paid INTEGER NOT NULL DEFAULT 0 CHECK(amount_paid >= 0),
  cancelled INTEGER NOT NULL DEFAULT 0,
  renewed_from_id INTEGER REFERENCES memberships(id),
  notes TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  receipt_number TEXT NOT NULL UNIQUE,
  membership_id INTEGER NOT NULL REFERENCES memberships(id),
  student_id INTEGER NOT NULL REFERENCES students(id),
  amount INTEGER NOT NULL CHECK(amount > 0),
  payment_method TEXT NOT NULL CHECK(payment_method IN ('cash','upi','card','bank_transfer','other')),
  reference_note TEXT NOT NULL DEFAULT '',
  paid_at TEXT NOT NULL,
  is_voided INTEGER NOT NULL DEFAULT 0,
  void_reason TEXT NOT NULL DEFAULT '',
  voided_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_memberships_seat ON memberships(seat_id, cancelled, end_date);
CREATE INDEX IF NOT EXISTS idx_memberships_student ON memberships(student_id);
CREATE INDEX IF NOT EXISTS idx_payments_membership ON payments(membership_id);
CREATE INDEX IF NOT EXISTS idx_payments_paid_at ON payments(paid_at);
`;

export function openDatabase(dbPath?: string): DatabaseSync {
  const resolved = dbPath ?? process.env.DB_PATH ?? path.resolve(process.cwd(), 'data', 'library.db');
  if (resolved !== ':memory:') {
    fs.mkdirSync(path.dirname(resolved), { recursive: true });
  }

  const db = new DatabaseSync(resolved);
  db.exec('PRAGMA foreign_keys = ON;');
  if (resolved !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec(SCHEMA_SQL);
  ensureMigrations(db);
  seedDefaults(db);
  return db;
}

function ensureMigrations(db: DatabaseSync): void {
  const cols = db.prepare('PRAGMA table_info(settings)').all() as Array<{ name: string }>;
  if (!cols.some((c) => c.name === 'admin_pin_hash')) {
    db.exec("ALTER TABLE settings ADD COLUMN admin_pin_hash TEXT NOT NULL DEFAULT ''");
  }
}

function seedDefaults(db: DatabaseSync): void {
  const settingsRow = db.prepare('SELECT id FROM settings WHERE id = 1').get();
  if (!settingsRow) {
    db.prepare(`
      INSERT INTO settings (
        id, centre_name, centre_phone, centre_address, currency_symbol,
        country_code, receipt_prefix, expiring_soon_days, grace_period_days,
        auto_prompt_phone_receipt, template_receipt, template_expiring,
        template_overdue, template_balance_due
      ) VALUES (1, 'Study Centre', '', '', '₹', '91', 'RCP', 3, 3, 1, ?, ?, ?, ?)
    `).run(
      DEFAULT_TEMPLATES.receipt,
      DEFAULT_TEMPLATES.expiring,
      DEFAULT_TEMPLATES.overdue,
      DEFAULT_TEMPLATES.balance_due,
    );
  }

  const shiftCount = db.prepare('SELECT COUNT(*) as cnt FROM shifts').get() as { cnt: number };
  if (shiftCount.cnt === 0) {
    const now = new Date().toISOString();
    const insertShift = db.prepare(`
      INSERT INTO shifts (name, start_minute, end_minute, default_monthly_fee, color, is_active, created_at)
      VALUES (?, ?, ?, ?, ?, 1, ?)
    `);
    insertShift.run('Morning', 360, 720, 60000, '#2563eb', now);    // 6:00 AM - 12:00 PM (₹600)
    insertShift.run('Afternoon', 720, 1080, 60000, '#d97706', now); // 12:00 PM - 6:00 PM (₹600)
    insertShift.run('Evening', 960, 1320, 60000, '#7c3aed', now);   // 4:00 PM - 10:00 PM (₹600)
    insertShift.run('Full Day', 360, 1320, 100000, '#059669', now); // 6:00 AM - 10:00 PM (₹1000)
  }
}

export function backupDatabaseToFile(db: DatabaseSync, targetPath: string): void {
  const escaped = targetPath.replace(/'/g, "''");
  if (fs.existsSync(targetPath)) {
    fs.unlinkSync(targetPath);
  }
  db.exec(`VACUUM INTO '${escaped}'`);
}

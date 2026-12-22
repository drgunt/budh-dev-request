// ฐานข้อมูล SQLite (ใช้ node:sqlite ที่มากับ Node.js 22.13+ / 24 ไม่ต้องคอมไพล์ native module)
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const DATA_DIR = process.env.DATA_DIR || path.join(__dirname, '..', 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'devrequest.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

db.exec(`
CREATE TABLE IF NOT EXISTS departments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  head_id13 TEXT,
  active INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS users (
  id13 TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  department_id INTEGER REFERENCES departments(id),
  phone TEXT,
  roles TEXT NOT NULL DEFAULT '[]',
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  id13 TEXT NOT NULL REFERENCES users(id13),
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS meetings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  meeting_date TEXT NOT NULL,
  location TEXT,
  attendees TEXT,
  notes TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  created_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS requests (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT UNIQUE,
  title TEXT NOT NULL,
  req_type TEXT NOT NULL,
  description TEXT,
  reason TEXT,
  mockup_desc TEXT,
  expected_users INTEGER DEFAULT 0,
  urgency_reason TEXT NOT NULL,
  urgency_level TEXT NOT NULL,
  urgency_evidence TEXT,
  needed_date TEXT,
  patient_safety INTEGER DEFAULT 0,
  has_patient_data INTEGER DEFAULT 0,
  man_hours_month REAL DEFAULT 0,
  staff_ack INTEGER DEFAULT 0,
  license_cost_year REAL DEFAULT 0,
  purchase_cost REAL DEFAULT 0,
  cost_note TEXT,
  data_sources TEXT DEFAULT '[]',
  input_fields TEXT DEFAULT '[]',
  requester_id13 TEXT NOT NULL,
  requester_name TEXT NOT NULL,
  department_id INTEGER,
  department_name TEXT,
  phone TEXT,
  status TEXT NOT NULL,
  returned_from TEXT,
  score REAL DEFAULT 0,
  screen_note TEXT,
  existing_system TEXT,
  size TEXT,
  est_days INTEGER,
  p4p_points REAL,
  start_date TEXT,
  due_date TEXT,
  progress INTEGER DEFAULT 0,
  meeting_id INTEGER REFERENCES meetings(id),
  live_date TEXT,
  actual_man_hours REAL,
  satisfaction INTEGER,
  eval_comment TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS request_devs (
  request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  id13 TEXT NOT NULL,
  name TEXT,
  PRIMARY KEY (request_id, id13)
);

CREATE TABLE IF NOT EXISTS attachments (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  filename TEXT NOT NULL,
  stored_name TEXT NOT NULL,
  size INTEGER,
  uploaded_by TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE TABLE IF NOT EXISTS meeting_items (
  meeting_id INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  request_id INTEGER NOT NULL REFERENCES requests(id) ON DELETE CASCADE,
  sort INTEGER DEFAULT 0,
  PRIMARY KEY (meeting_id, request_id)
);

CREATE TABLE IF NOT EXISTS logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  request_id INTEGER REFERENCES requests(id) ON DELETE CASCADE,
  actor_id13 TEXT,
  actor_name TEXT,
  action TEXT NOT NULL,
  from_status TEXT,
  to_status TEXT,
  note TEXT,
  data TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now','localtime'))
);

CREATE INDEX IF NOT EXISTS idx_req_status ON requests(status);
CREATE INDEX IF NOT EXISTS idx_logs_req ON logs(request_id);
`);

// migration: เพิ่มคอลัมน์ใหม่ให้ฐานข้อมูลที่สร้างไว้ก่อน
const reqCols = db.prepare('PRAGMA table_info(requests)').all().map((c) => c.name);
for (const [col, type] of [
  ['committee_score', 'TEXT'], ['committee_score_total', 'REAL'], ['scored_by', 'TEXT'], ['scored_at', 'TEXT'],
  ['data_desc', 'TEXT'], ['strategy_code', 'TEXT'], ['strategy_name', 'TEXT'], ['strategy_sub', 'TEXT'],
  ['strategy_goal', 'TEXT'], ['pages', "TEXT DEFAULT '[]'"], ['git_url', 'TEXT'], ['project_head_name', 'TEXT'], ['project_head_position', 'TEXT'],
  ['requester_is_head', 'INTEGER'], // ผู้ขอระบุเอง ใช้กับหนังสือภายในเท่านั้น ไม่มีผลต่อสิทธิ์รับรองในระบบ
]) {
  if (!reqCols.includes(col)) db.exec(`ALTER TABLE requests ADD COLUMN ${col} ${type}`);
}
const userCols = db.prepare('PRAGMA table_info(users)').all().map((c) => c.name);
for (const col of ['first_name', 'last_name']) if (!userCols.includes(col)) db.exec(`ALTER TABLE users ADD COLUMN ${col} TEXT`);
// เบอร์โทรใช้เข้าสู่ระบบ จึงต้องไม่ซ้ำกัน
db.exec("CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL AND phone != ''");
const attCols = db.prepare('PRAGMA table_info(attachments)').all().map((c) => c.name);
if (!attCols.includes('kind')) db.exec("ALTER TABLE attachments ADD COLUMN kind TEXT NOT NULL DEFAULT 'html'");
if (!attCols.includes('mime')) db.exec("ALTER TABLE attachments ADD COLUMN mime TEXT NOT NULL DEFAULT 'text/html'");

// page_key = ไฟล์ของหน้าจอไหน (ตรงกับ key ใน requests.pages)
if (!attCols.includes('page_key')) db.exec('ALTER TABLE attachments ADD COLUMN page_key TEXT');

// helpers
export const all = (sql, ...p) => db.prepare(sql).all(...p);
export const get = (sql, ...p) => db.prepare(sql).get(...p);
export const run = (sql, ...p) => db.prepare(sql).run(...p);

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

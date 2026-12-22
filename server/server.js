// ระบบขอพัฒนาโปรแกรม แผนก IT โรงพยาบาลพุทธชินราช พิษณุโลก — Backend
import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { db, all, get, run, tx, UPLOAD_DIR, DATA_DIR } from './db.js';
import {
  STATUS, URGENCY_REASONS, REQ_TYPES, COMMITTEE_DECISIONS, SIZES, calcScore, validId13, SCORE_MAX,
  MAX_PAGES, orderPages, PDPA_DOCS, SOURCE_ARCHIVES, SOURCE_EXTS, fileExt, gitUrlError,
} from '../src/shared/constants.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3080;
// ไฟล์แนบ: html/image = ตัวอย่างและภาพประกอบของแต่ละหน้าจอ (จำกัดจำนวนต่อหน้า), evidence = หลักฐานความเร่งด่วน,
// pdpa/ropa = เอกสารคุ้มครองข้อมูลส่วนบุคคลของหน่วยงาน, source = Source Code (ดาวน์โหลดเท่านั้น)
const DOC_TYPES = ['jpg', 'png', 'webp', 'gif', 'pdf', 'docx', 'xlsx'];
const PAGE_KINDS = ['html', 'image'];
const ATTACH_KINDS = {
  html: { label: 'ไฟล์ HTML', max: 10, bytes: 5 * 1024 * 1024, types: ['html'], allow: '.html' },
  image: { label: 'ภาพประกอบ', max: 10, bytes: 10 * 1024 * 1024, types: ['jpg', 'png', 'webp', 'gif'], allow: 'รูปภาพ (JPG, PNG, WEBP, GIF)' },
  evidence: { label: 'เอกสารหลักฐาน', max: 5, bytes: 10 * 1024 * 1024, types: ['jpg', 'png', 'webp', 'gif', 'pdf'], allow: 'รูปภาพหรือ PDF' },
  pdpa: { label: 'เอกสารมาตรการ/นโยบาย PDPA', max: 5, bytes: 10 * 1024 * 1024, types: DOC_TYPES, allow: 'PDF, Word (.docx), Excel (.xlsx) หรือรูปภาพ' },
  ropa: { label: 'เอกสาร ROPA', max: 5, bytes: 10 * 1024 * 1024, types: DOC_TYPES, allow: 'PDF, Word (.docx), Excel (.xlsx) หรือรูปภาพ' },
  source: { label: 'Source Code', max: 5, bytes: 30 * 1024 * 1024, types: ['source'], allow: 'ไฟล์บีบอัด (.zip .7z .rar .tar.gz) หรือไฟล์โค้ด' },
};
const MIME = { html: 'text/html; charset=utf-8', jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif', pdf: 'application/pdf', source: 'application/octet-stream',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' };

// ตรวจชนิดไฟล์จากเนื้อไฟล์จริง (magic bytes) ไม่เชื่อนามสกุล
function sniffType(buf, name) {
  const h = buf.subarray(0, 12);
  if (h[0] === 0xff && h[1] === 0xd8 && h[2] === 0xff) return 'jpg';
  if (h.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (h.toString('latin1', 0, 4) === 'RIFF' && h.toString('latin1', 8, 12) === 'WEBP') return 'webp';
  if (h.toString('latin1', 0, 4) === 'GIF8') return 'gif';
  if (h.toString('latin1', 0, 5) === '%PDF-') return 'pdf';
  const head = h.toString('latin1', 0, 4);
  if (head === 'PK\x03\x04' && ['docx', 'xlsx'].includes(fileExt(name))) {
    // ไฟล์ Office เป็น zip ที่มีโฟลเดอร์ word/ หรือ xl/ อยู่ข้างใน
    if (buf.includes(fileExt(name) === 'docx' ? 'word/' : 'xl/')) return fileExt(name);
  }
  if (head.startsWith('PK') || head.startsWith('MZ') || head.startsWith('\x7FELF')) return 'binary';
  if (/\.html?$/i.test(name)) {
    const text = buf.toString('utf8', 0, Math.min(buf.length, 4096)).toLowerCase();
    if (/<(!doctype|html|head|body|div|meta|script|style|table|form|p|h1|span)/.test(text)) return 'html';
  }
  return 'unknown';
}

// Source Code: ไฟล์บีบอัดต้องมี magic bytes ตรงกับนามสกุล ไฟล์โค้ดต้องเป็นข้อความ (ไม่มี NUL)
function isSource(buf, name) {
  const ext = fileExt(name);
  if (!SOURCE_EXTS.includes(ext)) return false;
  const hex = buf.toString('hex', 0, 6);
  if (SOURCE_ARCHIVES.includes(ext)) {
    const magic = { zip: '504b0304', '7z': '377abcaf271c', rar: '526172211a07', gz: '1f8b', tgz: '1f8b' }[ext];
    return hex.startsWith(magic);
  }
  return !buf.includes(0) && !hex.startsWith('4d5a');
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '60mb' }));

// ---------- utils ----------
class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
const fail = (status, msg) => { throw new HttpError(status, msg); };
const wrap = (fn) => (req, res, next) => {
  try {
    const out = fn(req, res);
    if (out !== undefined && !res.headersSent) res.json(out);
  } catch (e) { next(e); }
};
const normName = (s) => String(s || '').replace(/\s+/g, ' ').trim();
const nameKey = (s) => normName(s).replace(/\s/g, '').toLowerCase();
const num = (v) => (v === '' || v === null || v === undefined || isNaN(Number(v)) ? 0 : Number(v));
const parseRoles = (u) => { try { return JSON.parse(u.roles || '[]'); } catch { return []; } };

function parseCookies(req) {
  const out = {};
  (req.headers.cookie || '').split(';').forEach((c) => {
    const i = c.indexOf('=');
    if (i > 0) out[c.slice(0, i).trim()] = decodeURIComponent(c.slice(i + 1).trim());
  });
  return out;
}

function publicUser(u) {
  if (!u) return null;
  const dept = u.department_id ? get('SELECT id, name FROM departments WHERE id = ?', u.department_id) : null;
  const headOf = all('SELECT id, name FROM departments WHERE head_id13 = ? AND active = 1', u.id13);
  return {
    id13: u.id13, name: u.name, phone: u.phone, roles: parseRoles(u), active: !!u.active,
    department_id: u.department_id, department_name: dept?.name || null, head_of: headOf,
  };
}

function startSession(res, id13) {
  const token = crypto.randomBytes(32).toString('hex');
  run('INSERT INTO sessions (token, id13) VALUES (?, ?)', token, id13);
  res.setHeader('Set-Cookie', `sid=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${60 * 60 * 24 * 30}`);
}

// ---------- auth middleware ----------
app.use((req, _res, next) => {
  const sid = parseCookies(req).sid;
  if (sid) {
    const s = get('SELECT u.* FROM sessions s JOIN users u ON u.id13 = s.id13 WHERE s.token = ? AND u.active = 1', sid);
    if (s) { req.user = publicUser(s); req.sid = sid; }
  }
  next();
});
const needLogin = (req) => { if (!req.user) fail(401, 'กรุณาเข้าสู่ระบบ'); return req.user; };
const isAdmin = (u) => u.roles.includes('admin');
const hasRole = (u, r) => isAdmin(u) || u.roles.includes(r);
// คะแนนความสำคัญเห็นเฉพาะกรรมการ/ผู้ดูแลระบบ · ใช้คะแนนที่กรรมการกำหนด ถ้ายังไม่กำหนดใช้คะแนนอัตโนมัติ
const canScore = (u) => hasRole(u, 'committee');
const EFF_SCORE = 'COALESCE(r.committee_score_total, r.score)';
function stripScore(u, obj) {
  if (canScore(u)) return obj;
  for (const k of ['score', 'score_detail', 'committee_score', 'committee_score_total', 'score_by_committee', 'scored_by', 'scored_at']) delete obj[k];
  return obj;
}
const needRole = (req, r) => { const u = needLogin(req); if (!hasRole(u, r)) fail(403, 'ไม่มีสิทธิ์ทำรายการนี้'); return u; };

function addLog(requestId, user, action, from, to, note, data) {
  run(
    'INSERT INTO logs (request_id, actor_id13, actor_name, action, from_status, to_status, note, data) VALUES (?,?,?,?,?,?,?,?)',
    requestId, user?.id13 || null, user?.name || 'ระบบ', action, from || null, to || null, note || null,
    data ? JSON.stringify(data) : null,
  );
}

// ---------- setup & login ----------
app.get('/api/setup-status', wrap(() => {
  const admins = all("SELECT id13 FROM users WHERE roles LIKE '%\"admin\"%' AND active = 1");
  return { needsSetup: admins.length === 0 };
}));

// ---------- ข้อมูลผู้ใช้: ชื่อ (ไม่มีคำนำหน้า), เบอร์โทร (ตัวเลขติดกัน) ----------
const normPhone = (p) => String(p || '').replace(/\D/g, '');
const validPhone = (p) => /^0\d{8,9}$/.test(p);
const TITLE_STRICT = /^(น\.ส\.|ด\.ช\.|ด\.ญ\.|ดร\.|นพ\.|พญ\.|ทพ\.|ทพญ\.|ภก\.|ภญ\.|พว\.|ผศ\.|รศ\.|ศ\.|mr\.?\s|mrs\.?\s|ms\.?\s|miss\s|dr\.?\s)/i;
const TITLE_SOFT = /^(นางสาว|นาย|นาง)/;

function cleanPerson(b) {
  const first = normName(b.first_name);
  const last = normName(b.last_name);
  if (!first) fail(400, 'กรุณากรอกชื่อ');
  if (!last) fail(400, 'กรุณากรอกนามสกุล');
  if (TITLE_STRICT.test(first + ' ')) fail(400, 'ไม่ต้องใส่คำนำหน้าชื่อ กรุณากรอกเฉพาะชื่อจริง');
  if (TITLE_SOFT.test(first) && !b.name_confirmed) {
    const e = new HttpError(409, 'ชื่อขึ้นต้นด้วยคำที่อาจเป็นคำนำหน้า (นาย/นาง/นางสาว) ไม่ต้องใส่คำนำหน้า');
    e.code = 'confirm_name';
    throw e;
  }
  const id13 = String(b.id13 || '').replace(/\D/g, '');
  if (!validId13(id13)) fail(400, 'เลขบัตรประชาชน 13 หลักไม่ถูกต้อง');
  const phone = normPhone(b.phone);
  if (!validPhone(phone)) fail(400, 'เบอร์โทรไม่ถูกต้อง (ตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0)');
  return { first, last, name: `${first} ${last}`, id13, phone };
}

function phoneTaken(phone, exceptId13) {
  return !!get('SELECT 1 FROM users WHERE phone = ? AND id13 != ?', phone, exceptId13 || '');
}

// ป้องกันการเดาเลข 4 หลัก: ผิดเกิน 5 ครั้งใน 15 นาที (ต่อเบอร์ และต่อเครื่อง) ระงับชั่วคราว
const loginFails = new Map();
const LOCK_MS = 15 * 60 * 1000;
function failCount(key) {
  const now = Date.now();
  const arr = (loginFails.get(key) || []).filter((t) => now - t < LOCK_MS);
  loginFails.set(key, arr);
  return arr.length;
}
const addFail = (key) => loginFails.set(key, [...(loginFails.get(key) || []), Date.now()]);

app.post('/api/setup', wrap((req, res) => {
  const admins = all("SELECT id13 FROM users WHERE roles LIKE '%\"admin\"%'");
  if (admins.length) fail(400, 'ตั้งค่าผู้ดูแลระบบไปแล้ว');
  const p = cleanPerson(req.body);
  const deptName = normName(req.body.department) || 'กลุ่มงานสุขภาพดิจิทัล';
  tx(() => {
    run('INSERT OR IGNORE INTO departments (name) VALUES (?)', deptName);
    const d = get('SELECT id FROM departments WHERE name = ?', deptName);
    run(
      `INSERT INTO users (id13, name, first_name, last_name, phone, department_id, roles) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(id13) DO UPDATE SET name=excluded.name, first_name=excluded.first_name, last_name=excluded.last_name,
         phone=excluded.phone, department_id=excluded.department_id, roles=excluded.roles, active=1`,
      p.id13, p.name, p.first, p.last, p.phone, d.id, JSON.stringify(['admin']),
    );
  });
  startSession(res, p.id13);
  return { user: publicUser(get('SELECT * FROM users WHERE id13 = ?', p.id13)) };
}));

// เข้าสู่ระบบด้วย เบอร์โทร + เลข 4 หลักท้ายของบัตรประชาชน
app.post('/api/login', wrap((req, res) => {
  const phone = normPhone(req.body.phone);
  const last4 = String(req.body.last4 || '').replace(/\D/g, '');
  if (!validPhone(phone)) fail(400, 'เบอร์โทรไม่ถูกต้อง (ตัวเลข 9–10 หลัก ขึ้นต้นด้วย 0)');
  if (!/^\d{4}$/.test(last4)) fail(400, 'กรุณากรอกเลข 4 หลักสุดท้ายของบัตรประชาชน');
  const ipKey = `ip:${req.ip}`, phKey = `ph:${phone}`;
  if (failCount(ipKey) >= 20 || failCount(phKey) >= 5) fail(429, 'กรอกผิดหลายครั้งเกินไป กรุณารอ 15 นาทีแล้วลองใหม่ หรือติดต่อผู้ดูแลระบบ');
  const u = get('SELECT * FROM users WHERE phone = ?', phone);
  if (!u) return { needRegister: true };
  if (!u.id13.endsWith(last4)) {
    addFail(ipKey); addFail(phKey);
    fail(400, 'เลข 4 หลักสุดท้ายของบัตรประชาชนไม่ตรงกับเบอร์โทรนี้');
  }
  if (!u.active) fail(403, 'บัญชีนี้ถูกระงับการใช้งาน กรุณาติดต่อผู้ดูแลระบบ');
  loginFails.delete(phKey);
  startSession(res, u.id13);
  return { user: publicUser(u) };
}));

app.post('/api/register', wrap((req, res) => {
  const p = cleanPerson(req.body);
  const department_id = Number(req.body.department_id);
  if (get('SELECT 1 FROM users WHERE id13 = ?', p.id13)) fail(400, 'เลขบัตรประชาชนนี้ลงทะเบียนไว้แล้วด้วยเบอร์อื่น กรุณาเข้าสู่ระบบด้วยเบอร์เดิม หรือติดต่อผู้ดูแลระบบเพื่อเปลี่ยนเบอร์');
  if (phoneTaken(p.phone)) fail(400, 'เบอร์โทรนี้ถูกใช้ลงทะเบียนแล้ว');
  if (!get('SELECT 1 FROM departments WHERE id = ? AND active = 1', department_id)) fail(400, 'กรุณาเลือกหน่วยงาน');
  run('INSERT INTO users (id13, name, first_name, last_name, department_id, phone, roles) VALUES (?,?,?,?,?,?,?)',
    p.id13, p.name, p.first, p.last, department_id, p.phone, '[]');
  startSession(res, p.id13);
  return { user: publicUser(get('SELECT * FROM users WHERE id13 = ?', p.id13)) };
}));

app.post('/api/logout', wrap((req, res) => {
  if (req.sid) run('DELETE FROM sessions WHERE token = ?', req.sid);
  res.setHeader('Set-Cookie', 'sid=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  return { ok: true };
}));

app.get('/api/me', wrap((req) => ({ user: req.user || null })));

// ---------- departments & users (settings) ----------
app.get('/api/departments', wrap((req) => {
  const showAll = req.user && isAdmin(req.user) && req.query.all;
  return all(
    `SELECT d.id, d.name, d.head_id13, d.active, u.name AS head_name
     FROM departments d LEFT JOIN users u ON u.id13 = d.head_id13
     ${showAll ? '' : 'WHERE d.active = 1'} ORDER BY d.name`,
  );
}));

app.post('/api/departments', wrap((req) => {
  needRole(req, 'admin');
  const { id, name, head_id13, active } = req.body;
  if (!normName(name)) fail(400, 'กรุณากรอกชื่อหน่วยงาน');
  if (head_id13 && !get('SELECT 1 FROM users WHERE id13 = ?', head_id13)) fail(400, 'ไม่พบผู้ใช้ที่เป็นหัวหน้า (ต้องเพิ่มในรายชื่อผู้ใช้ก่อน)');
  const dup = get('SELECT id FROM departments WHERE name = ? AND id != ?', normName(name), id || 0);
  if (dup) fail(400, 'มีชื่อหน่วยงานนี้แล้ว');
  if (id) run('UPDATE departments SET name=?, head_id13=?, active=? WHERE id=?', normName(name), head_id13 || null, active === false ? 0 : 1, id);
  else run('INSERT INTO departments (name, head_id13) VALUES (?,?)', normName(name), head_id13 || null);
  return { ok: true };
}));

app.get('/api/users', wrap((req) => {
  needRole(req, 'admin');
  return all(
    `SELECT u.id13, u.name, u.first_name, u.last_name, u.phone, u.roles, u.active, u.department_id, d.name AS department_name, u.created_at
     FROM users u LEFT JOIN departments d ON d.id = u.department_id ORDER BY u.name`,
  ).map((u) => ({ ...u, roles: parseRoles(u), active: !!u.active }));
}));

app.post('/api/users', wrap((req) => {
  const me = needRole(req, 'admin');
  const p = cleanPerson({ ...req.body, name_confirmed: true });
  const { department_id, roles, active } = req.body;
  if (phoneTaken(p.phone, p.id13)) fail(400, 'เบอร์โทรนี้มีผู้ใช้คนอื่นลงทะเบียนแล้ว');
  const r = (roles || []).filter((x) => ['admin', 'committee', 'it', 'dev'].includes(x));
  if (p.id13 === me.id13 && !r.includes('admin')) fail(400, 'ไม่สามารถถอดสิทธิ์ผู้ดูแลระบบของตนเองได้');
  run(
    `INSERT INTO users (id13, name, first_name, last_name, department_id, phone, roles, active) VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(id13) DO UPDATE SET name=excluded.name, first_name=excluded.first_name, last_name=excluded.last_name,
       department_id=excluded.department_id, phone=excluded.phone, roles=excluded.roles, active=excluded.active`,
    p.id13, p.name, p.first, p.last, department_id || null, p.phone, JSON.stringify(r), active === false ? 0 : 1,
  );
  if (active === false) run('DELETE FROM sessions WHERE id13 = ?', p.id13);
  return { ok: true };
}));

app.get('/api/devs', wrap((req) => {
  needLogin(req);
  return all(`SELECT id13, name FROM users WHERE active = 1 AND roles LIKE '%"dev"%' ORDER BY name`);
}));

// ---------- requests ----------
const EDITABLE_FIELDS = [
  'title', 'req_type', 'description', 'reason', 'mockup_desc', 'expected_users', 'urgency_reason',
  'urgency_evidence', 'needed_date', 'patient_safety', 'has_patient_data', 'man_hours_month', 'staff_ack',
  'license_cost_year', 'purchase_cost', 'cost_note', 'data_sources', 'input_fields', 'phone',
];

function cleanPages(input) {
  if (!Array.isArray(input)) return [];
  if (input.length > MAX_PAGES) fail(400, `เพิ่มหน้าจอได้ไม่เกิน ${MAX_PAGES} หน้า`);
  const seen = new Set();
  const pages = input.map((p) => {
    const key = String(p?.key || '');
    if (!/^[a-z0-9]{4,20}$/.test(key) || seen.has(key)) fail(400, 'ข้อมูลหน้าจอไม่ถูกต้อง กรุณาโหลดหน้าใหม่');
    seen.add(key);
    const level = p.level === 'sub' ? 'sub' : 'main';
    return { key, level, parent: level === 'sub' ? String(p.parent || '') : null, name: normName(p.name), desc: String(p.desc || '').trim(), data: String(p.data || '').trim() };
  });
  for (const p of pages) {
    if (!p.name) fail(400, 'กรุณากรอกชื่อหน้าจอให้ครบทุกหน้า (หรือลบหน้าที่ไม่ใช้ออก)');
    if (p.level === 'sub' && !pages.some((m) => m.level === 'main' && m.key === p.parent)) fail(400, `กรุณาเลือกหน้าหลักของเมนูย่อย "${p.name}"`);
  }
  return orderPages(pages).map(({ no, ...p }) => p);
}

// ใช้ข้อมูลผู้ป่วย ต้องมีเอกสาร PDPA และ ROPA อย่างน้อยอย่างละ 1 ไฟล์
function checkPdpaDocs(hasPatientData, count) {
  if (!hasPatientData) return;
  for (const [kind, label] of Object.entries(PDPA_DOCS)) {
    if (!count(kind)) fail(400, `คำขอที่ใช้ข้อมูลส่วนบุคคลของผู้ป่วยต้องแนบ: ${label}`);
  }
}
const newCount = (req, kind) => (Array.isArray(req.body.attachments) ? req.body.attachments : []).filter((f) => f.kind === kind).length;
const savedCount = (id, kind) => get('SELECT COUNT(*) AS c FROM attachments WHERE request_id = ? AND kind = ?', id, kind).c;

function cleanRequestBody(b, evidenceFiles = 0) {
  if (!normName(b.title)) fail(400, 'กรุณากรอกชื่อเรื่อง/ชื่อโปรแกรม');
  if (!REQ_TYPES[b.req_type]) fail(400, 'กรุณาเลือกประเภทคำขอ');
  if (!String(b.reason || '').trim()) fail(400, 'กรุณากรอกเหตุผลความจำเป็น');
  const ur = URGENCY_REASONS[b.urgency_reason];
  if (!ur) fail(400, 'กรุณาเลือกลักษณะความเร่งด่วน');
  if (ur.level !== 'normal' && !String(b.urgency_evidence || '').trim() && !evidenceFiles) {
    fail(400, `คำขอเร่งด่วนต้องมีหลักฐาน (พิมพ์รายละเอียด หรือแนบเอกสาร/รูปถ่าย): ${ur.evidence}`);
  }
  if (ur.level !== 'normal' && !b.needed_date) fail(400, 'คำขอเร่งด่วนต้องระบุวันที่ต้องการใช้งาน');
  if (num(b.man_hours_month) > 0 && !b.staff_ack) fail(400, 'กรุณาติ๊กรับทราบหมายเหตุเรื่องชั่วโมงลดภาระงาน');
  if (!b.requester_is_head && !normName(b.project_head_name)) fail(400, 'กรุณากรอกชื่อหัวหน้ากลุ่มงาน');
  const gitErr = gitUrlError(String(b.git_url || '').trim());
  if (gitErr) fail(400, gitErr);
  const rows = (arr, keys) => (Array.isArray(arr) ? arr : [])
    .map((x) => Object.fromEntries(keys.map((k) => [k, String(x?.[k] ?? '').trim()])))
    .filter((x) => keys.some((k) => x[k]));
  const out = {
    title: normName(b.title),
    req_type: b.req_type,
    description: String(b.description || '').trim(),
    reason: String(b.reason || '').trim(),
    pages: JSON.stringify(cleanPages(b.pages)),
    git_url: String(b.git_url || '').trim(),
    requester_is_head: b.requester_is_head ? 1 : 0,
    project_head_name: b.requester_is_head ? '' : normName(b.project_head_name),
    project_head_position: b.requester_is_head ? '' : normName(b.project_head_position),
    strategy_code: String(b.strategy_code || '').trim(),
    strategy_name: String(b.strategy_name || '').trim(),
    strategy_sub: String(b.strategy_sub || '').trim(),
    strategy_goal: String(b.strategy_goal || '').trim(),
    expected_users: Math.max(0, Math.round(num(b.expected_users))),
    urgency_reason: b.urgency_reason,
    urgency_level: ur.level,
    urgency_evidence: String(b.urgency_evidence || '').trim(),
    needed_date: b.needed_date || null,
    patient_safety: b.patient_safety || b.urgency_reason === 'patient_safety' ? 1 : 0,
    has_patient_data: b.has_patient_data ? 1 : 0,
    man_hours_month: Math.max(0, num(b.man_hours_month)),
    staff_ack: b.staff_ack ? 1 : 0,
    license_cost_year: Math.max(0, num(b.license_cost_year)),
    purchase_cost: Math.max(0, num(b.purchase_cost)),
    cost_note: String(b.cost_note || '').trim(),
    phone: String(b.phone || '').trim(),
  };
  // ตารางข้อมูลแบบเดิม (เลิกใช้ในฟอร์มแล้ว) เก็บไว้เฉพาะถ้ามีการส่งมา เพื่อไม่ลบข้อมูลคำขอเก่า
  if (b.data_sources !== undefined) out.data_sources = JSON.stringify(rows(b.data_sources, ['item', 'system', 'screen', 'access']));
  if (b.input_fields !== undefined) out.input_fields = JSON.stringify(rows(b.input_fields, ['field', 'type', 'required', 'note']));
  out.score = calcScore(out).total;
  return out;
}

function loadRequest(id) {
  const r = get('SELECT * FROM requests WHERE id = ?', id);
  if (!r) fail(404, 'ไม่พบคำขอ');
  r.data_sources = JSON.parse(r.data_sources || '[]');
  r.input_fields = JSON.parse(r.input_fields || '[]');
  r.pages = JSON.parse(r.pages || '[]');
  r.devs = all('SELECT id13, name FROM request_devs WHERE request_id = ?', id);
  return r;
}

function deptHeadOf(r) {
  return r.department_id ? get('SELECT head_id13 FROM departments WHERE id = ?', r.department_id)?.head_id13 : null;
}

// ใครทำอะไรได้บ้างกับคำขอนี้ (ใช้ทั้งตรวจสิทธิ์ฝั่ง server และแสดงปุ่มฝั่ง client)
function allowedActions(u, r) {
  const a = new Set();
  const own = r.requester_id13 === u.id13;
  const isDev = r.devs.some((d) => d.id13 === u.id13);
  const head = deptHeadOf(r) === u.id13;
  switch (r.status) {
    case 'pending_head':
      if (head || isAdmin(u)) a.add('head');
      if (own) { a.add('edit'); a.add('cancel'); }
      break;
    case 'pending_screen':
      if (hasRole(u, 'it')) a.add('screen');
      if (own) a.add('cancel');
      break;
    case 'pending_committee':
      if (hasRole(u, 'committee')) a.add('decide');
      if (own) a.add('cancel');
      break;
    case 'returned':
      if (own) { a.add('edit'); a.add('resubmit'); a.add('cancel'); }
      if (isAdmin(u)) a.add('cancel');
      break;
    case 'queued':
      if (hasRole(u, 'committee')) { a.add('assign'); a.add('change_due'); }
      if (own || isAdmin(u)) a.add('cancel');
      break;
    case 'in_dev':
      if (isDev || isAdmin(u)) { a.add('progress'); a.add('submit_uat'); }
      if (isDev || hasRole(u, 'committee')) a.add('change_due');
      if (hasRole(u, 'committee')) a.add('assign');
      break;
    case 'uat':
      if (own || isAdmin(u)) a.add('uat');
      break;
    case 'live':
      if (own || isAdmin(u)) a.add('evaluate');
      break;
    default:
  }
  if (own && ['pending_head', 'returned'].includes(r.status)) a.add('attach');
  if (isAdmin(u) && !['closed', 'rejected', 'cancelled'].includes(r.status)) a.add('attach');
  if (canScore(u) && !['closed', 'rejected', 'cancelled'].includes(r.status)) a.add('score');
  a.add('comment');
  return [...a];
}

function myTodoWhere(u) {
  const conds = ['(r.requester_id13 = :me AND r.status IN (\'returned\',\'uat\',\'live\'))'];
  conds.push("(r.status = 'pending_head' AND d.head_id13 = :me)");
  if (isAdmin(u)) conds.push("(r.status = 'pending_head' AND (d.head_id13 IS NULL OR d.head_id13 = ''))");
  if (hasRole(u, 'it')) conds.push("r.status = 'pending_screen'");
  if (hasRole(u, 'committee')) conds.push("r.status IN ('pending_committee','queued')");
  conds.push("(r.status = 'in_dev' AND EXISTS (SELECT 1 FROM request_devs rd WHERE rd.request_id = r.id AND rd.id13 = :me))");
  return '(' + conds.join(' OR ') + ')';
}

app.get('/api/requests', wrap((req) => {
  const u = needLogin(req);
  const where = ['1=1'];
  const params = { me: u.id13 };
  if (req.query.status) {
    const ss = String(req.query.status).split(',').filter((s) => STATUS[s]);
    if (ss.length) where.push(`r.status IN (${ss.map((s) => `'${s}'`).join(',')})`);
  }
  if (req.query.mine) where.push('r.requester_id13 = :me');
  if (req.query.todo) where.push(myTodoWhere(u));
  if (req.query.dept) { where.push('r.department_id = :dept'); params.dept = Number(req.query.dept); }
  if (req.query.dev) where.push('EXISTS (SELECT 1 FROM request_devs rd WHERE rd.request_id = r.id AND rd.id13 = :me)');
  if (req.query.q) {
    where.push('(r.title LIKE :q OR r.code LIKE :q OR r.requester_name LIKE :q OR r.department_name LIKE :q OR r.description LIKE :q)');
    params.q = `%${req.query.q}%`;
  }
  const order = req.query.sort === 'score' && canScore(u) ? `${EFF_SCORE} DESC, r.id` : 'r.id DESC';
  const stmt = db.prepare(
    `SELECT r.id, r.code, r.title, r.req_type, r.status, r.urgency_level, r.urgency_reason, ${EFF_SCORE} AS score,
            r.committee_score_total IS NOT NULL AS score_by_committee, r.requester_name, r.department_name, r.man_hours_month, r.needed_date, r.due_date, r.progress,
            r.p4p_points, r.size, r.created_at, r.updated_at,
            (SELECT group_concat(name, ', ') FROM request_devs rd WHERE rd.request_id = r.id) AS dev_names
     FROM requests r LEFT JOIN departments d ON d.id = r.department_id
     WHERE ${where.join(' AND ')} ORDER BY ${order} LIMIT 500`,
  );
  stmt.setAllowUnknownNamedParameters(true);
  const rows = stmt.all(params);
  return rows.map((x) => stripScore(u, x));
}));

app.get('/api/requests/:id', wrap((req) => {
  const u = needLogin(req);
  const r = loadRequest(req.params.id);
  r.attachments = all('SELECT id, filename, size, uploaded_by, created_at, kind, mime, page_key FROM attachments WHERE request_id = ? ORDER BY id', r.id);
  r.logs = all('SELECT * FROM logs WHERE request_id = ? ORDER BY id', r.id).map((l) => ({ ...l, data: l.data ? JSON.parse(l.data) : null }));
  r.meetings = all('SELECT m.id, m.title, m.meeting_date, m.status FROM meeting_items mi JOIN meetings m ON m.id = mi.meeting_id WHERE mi.request_id = ? ORDER BY m.meeting_date', r.id);
  r.score_detail = calcScore(r);
  r.committee_score = r.committee_score ? JSON.parse(r.committee_score) : null;
  if (!canScore(u)) r.logs = r.logs.filter((l) => l.action !== 'score');
  const headId = deptHeadOf(r);
  r.head = headId ? get('SELECT id13, name FROM users WHERE id13 = ?', headId) : null;
  r.actions = allowedActions(u, r);
  return stripScore(u, r);
}));

function nextCode() {
  const be = new Date().getFullYear() + 543;
  const prefix = `DR-${be}-`;
  const last = get('SELECT code FROM requests WHERE code LIKE ? ORDER BY code DESC LIMIT 1', `${prefix}%`);
  const n = last ? Number(last.code.slice(prefix.length)) + 1 : 1;
  return prefix + String(n).padStart(4, '0');
}

function saveAttachments(requestId, files, user) {
  if (!Array.isArray(files) || !files.length) return;
  const pageKeys = JSON.parse(get('SELECT pages FROM requests WHERE id = ?', requestId).pages || '[]').map((p) => p.key);
  const prepared = files.map((f) => {
    const kind = ATTACH_KINDS[f.kind] ? f.kind : 'html';
    const k = ATTACH_KINDS[kind];
    const name = path.basename(String(f.name || 'file')).replace(/[\\/:*?"<>|]/g, '_');
    const buf = Buffer.from(String(f.data || ''), 'base64');
    if (!buf.length) fail(400, `ไฟล์ว่าง (${name})`);
    if (buf.length > k.bytes) fail(400, `${k.label} ไฟล์ละไม่เกิน ${k.bytes / 1024 / 1024} MB (${name})`);
    const type = kind === 'source' ? (isSource(buf, name) ? 'source' : 'unknown') : sniffType(buf, name);
    if (!k.types.includes(type)) {
      fail(400, `${k.label} รับเฉพาะ ${k.allow} — ไฟล์ ${name} ไม่ใช่ชนิดที่อนุญาต`);
    }
    const pageKey = PAGE_KINDS.includes(kind) && pageKeys.includes(f.page_key) ? f.page_key : null;
    if (PAGE_KINDS.includes(kind) && pageKeys.length && !pageKey) fail(400, `ไม่พบหน้าจอของไฟล์ ${name}`);
    return { kind, name, buf, type, pageKey };
  });
  const groups = new Map(prepared.map((p) => [`${p.kind}|${p.pageKey}`, p]));
  for (const { kind, pageKey } of groups.values()) {
    const adding = prepared.filter((p) => p.kind === kind && p.pageKey === pageKey).length;
    const existing = get('SELECT COUNT(*) AS c FROM attachments WHERE request_id = ? AND kind = ? AND page_key IS ?', requestId, kind, pageKey).c;
    const { label, max } = ATTACH_KINDS[kind];
    if (existing + adding > max) fail(400, `${label} แนบได้ไม่เกิน ${max} ไฟล์ต่อ${pageKey ? 'หน้า' : 'คำขอ'}`);
  }
  for (const p of prepared) {
    const stored = `${crypto.randomUUID()}.${p.type}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, stored), p.buf);
    run('INSERT INTO attachments (request_id, filename, stored_name, size, uploaded_by, kind, mime, page_key) VALUES (?,?,?,?,?,?,?,?)',
      requestId, p.name, stored, p.buf.length, user.name, p.kind, MIME[p.type], p.pageKey);
  }
  addLog(requestId, user, 'attach', null, null, `แนบไฟล์: ${prepared.map((p) => p.name).join(', ')}`);
}

app.post('/api/requests', wrap((req) => {
  const u = needLogin(req);
  if (!u.department_id) fail(400, 'บัญชีของท่านยังไม่ได้ระบุหน่วยงาน กรุณาติดต่อผู้ดูแลระบบ');
  const data = cleanRequestBody(req.body, newCount(req, 'evidence'));
  checkPdpaDocs(data.has_patient_data, (k) => newCount(req, k));
  const headId = get('SELECT head_id13 FROM departments WHERE id = ?', u.department_id)?.head_id13;
  const selfHead = headId === u.id13;
  const status = selfHead ? 'pending_screen' : 'pending_head';
  const id = tx(() => {
    const code = nextCode();
    const cols = Object.keys(data);
    const info = run(
      `INSERT INTO requests (code, ${cols.join(',')}, requester_id13, requester_name, department_id, department_name, status)
       VALUES (?, ${cols.map(() => '?').join(',')}, ?, ?, ?, ?, ?)`,
      code, ...cols.map((c) => data[c]), u.id13, u.name, u.department_id, u.department_name, status,
    );
    const rid = Number(info.lastInsertRowid);
    addLog(rid, u, 'submit', null, 'pending_head', 'ยื่นคำขอ');
    if (selfHead) addLog(rid, u, 'head_approve', 'pending_head', 'pending_screen', 'ผู้ขอเป็นหัวหน้าหน่วยงาน · รับรองอัตโนมัติ');
    saveAttachments(rid, req.body.attachments, u);
    return rid;
  });
  return { id };
}));

app.put('/api/requests/:id', wrap((req) => {
  const u = needLogin(req);
  const r = loadRequest(req.params.id);
  if (!allowedActions(u, r).includes('edit')) fail(403, 'แก้ไขคำขอได้เฉพาะผู้ขอ ขณะรอหัวหน้ารับรองหรือถูกส่งกลับแก้ไข');
  const count = (k) => savedCount(r.id, k) + newCount(req, k);
  const data = cleanRequestBody(req.body, count('evidence'));
  checkPdpaDocs(data.has_patient_data, count);
  const keys = JSON.parse(data.pages).map((p) => p.key);
  const dropped = []; // ไฟล์ของหน้าจอที่ถูกลบออกจากคำขอ
  const cols = Object.keys(data);
  tx(() => {
    run(`UPDATE requests SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now','localtime') WHERE id = ?`, ...cols.map((c) => data[c]), r.id);
    addLog(r.id, u, 'edit', null, null, 'แก้ไขรายละเอียดคำขอ');
    // คำขอเก่าที่ไฟล์ยังไม่ผูกกับหน้าจอ ให้ไปอยู่หน้าแรก
    if (keys.length) run("UPDATE attachments SET page_key = ? WHERE request_id = ? AND kind IN ('html','image') AND page_key IS NULL", keys[0], r.id);
    for (const a of all('SELECT * FROM attachments WHERE request_id = ? AND page_key IS NOT NULL', r.id)) {
      if (keys.includes(a.page_key)) continue;
      run('DELETE FROM attachments WHERE id = ?', a.id);
      dropped.push(a);
    }
    if (dropped.length) addLog(r.id, u, 'attach', null, null, `ลบไฟล์ของหน้าจอที่ถูกลบ: ${dropped.map((a) => a.filename).join(', ')}`);
    saveAttachments(r.id, req.body.attachments, u);
  });
  for (const a of dropped) { try { fs.unlinkSync(path.join(UPLOAD_DIR, a.stored_name)); } catch { /* ignore */ } }
  return { ok: true };
}));

app.post('/api/requests/:id/attachments', wrap((req) => {
  const u = needLogin(req);
  const r = loadRequest(req.params.id);
  if (!allowedActions(u, r).includes('attach')) fail(403, 'ไม่สามารถแนบไฟล์ในสถานะนี้');
  tx(() => saveAttachments(r.id, req.body.files, u));
  return { ok: true };
}));

app.delete('/api/attachments/:id', wrap((req) => {
  const u = needLogin(req);
  const a = get('SELECT * FROM attachments WHERE id = ?', req.params.id);
  if (!a) fail(404, 'ไม่พบไฟล์');
  const r = loadRequest(a.request_id);
  if (!allowedActions(u, r).includes('attach')) fail(403, 'ไม่สามารถลบไฟล์ในสถานะนี้');
  if (r.has_patient_data && PDPA_DOCS[a.kind] && savedCount(r.id, a.kind) <= 1) fail(400, 'เอกสารนี้จำเป็นต้องมี กรุณาแนบไฟล์ใหม่และบันทึกก่อน แล้วจึงลบไฟล์เดิม');
  run('DELETE FROM attachments WHERE id = ?', a.id);
  try { fs.unlinkSync(path.join(UPLOAD_DIR, a.stored_name)); } catch { /* ignore */ }
  addLog(r.id, u, 'attach', null, null, `ลบไฟล์แนบ: ${a.filename}`);
  return { ok: true };
}));

// เปิดดูไฟล์ HTML ใน sandbox: สคริปต์ในไฟล์รันได้แต่อยู่คนละ origin เข้าถึง session/ข้อมูลระบบไม่ได้
app.get('/api/attachments/:id/view', wrap((req, res) => {
  needLogin(req);
  const a = get('SELECT * FROM attachments WHERE id = ?', req.params.id);
  if (!a) fail(404, 'ไม่พบไฟล์');
  const file = path.join(UPLOAD_DIR, a.stored_name);
  if (!fs.existsSync(file)) fail(404, 'ไม่พบไฟล์ในเครื่องแม่ข่าย');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Source Code และไฟล์ Office ให้ดาวน์โหลดเท่านั้น ไม่เปิดในเบราว์เซอร์
  if (req.query.download || !/^(text\/html|image\/|application\/pdf)/.test(a.mime)) {
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename*=UTF-8''${encodeURIComponent(a.filename)}`);
  } else if (a.mime.startsWith('text/html')) {
    res.setHeader('Content-Type', a.mime);
    res.setHeader('Content-Security-Policy', 'sandbox allow-scripts allow-forms allow-modals');
  } else {
    res.setHeader('Content-Type', a.mime);
    res.setHeader('Content-Disposition', `inline; filename*=UTF-8''${encodeURIComponent(a.filename)}`);
    if (a.mime.startsWith('image/')) res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  }
  res.send(fs.readFileSync(file));
}));

// ---------- workflow actions ----------
function setStatus(r, u, to, action, note, extra = {}, logData) {
  const cols = Object.keys(extra);
  run(
    `UPDATE requests SET status = ?, ${cols.map((c) => `${c} = ?,`).join(' ')} updated_at = datetime('now','localtime') WHERE id = ?`,
    to, ...cols.map((c) => extra[c]), r.id,
  );
  addLog(r.id, u, action, r.status, to, note, logData);
}

function setDevs(r, devIds) {
  run('DELETE FROM request_devs WHERE request_id = ?', r.id);
  for (const id of devIds) {
    const d = get(`SELECT id13, name FROM users WHERE id13 = ? AND roles LIKE '%"dev"%'`, id);
    if (!d) fail(400, 'ผู้พัฒนาที่เลือกไม่ได้อยู่ในรายชื่อ Dev');
    run('INSERT INTO request_devs (request_id, id13, name) VALUES (?,?,?)', r.id, d.id13, d.name);
  }
}

function assignmentFields(b, requireDevs) {
  const devs = Array.isArray(b.devs) ? [...new Set(b.devs)] : [];
  if (requireDevs && !devs.length) fail(400, 'กรุณาเลือกผู้พัฒนาอย่างน้อย 1 คน');
  if (requireDevs && !b.due_date) fail(400, 'กรุณากำหนดวันที่ต้องเสร็จ');
  if (b.size && !SIZES[b.size]) fail(400, 'ขนาดงานไม่ถูกต้อง');
  if (b.start_date && b.due_date && b.due_date < b.start_date) fail(400, 'วันที่ต้องเสร็จต้องไม่ก่อนวันเริ่ม');
  return {
    devs,
    fields: {
      size: b.size || null,
      est_days: b.est_days ? Math.round(num(b.est_days)) : null,
      p4p_points: b.p4p_points === '' || b.p4p_points == null ? null : num(b.p4p_points),
      start_date: b.start_date || null,
      due_date: b.due_date || null,
    },
  };
}

app.post('/api/requests/:id/action', wrap((req) => {
  const u = needLogin(req);
  const r = loadRequest(req.params.id);
  const b = req.body || {};
  const note = String(b.note || '').trim();
  const allowed = allowedActions(u, r);
  const need = (perm) => { if (!allowed.includes(perm)) fail(403, 'ไม่มีสิทธิ์ทำรายการนี้ในสถานะปัจจุบัน'); };
  const needNote = (msg) => { if (!note) fail(400, msg); };

  tx(() => {
    switch (b.action) {
      case 'head_approve': need('head'); setStatus(r, u, 'pending_screen', 'head_approve', note || 'หัวหน้าหน่วยงานรับรอง'); break;
      case 'head_return': need('head'); needNote('กรุณาระบุสิ่งที่ต้องแก้ไข'); setStatus(r, u, 'returned', 'head_return', note, { returned_from: 'pending_head' }); break;
      case 'head_reject': need('head'); needNote('กรุณาระบุเหตุผล'); setStatus(r, u, 'rejected', 'head_reject', note); break;

      case 'screen_pass': need('screen');
        setStatus(r, u, 'pending_committee', 'screen_pass', note || 'ผ่านการคัดกรอง ส่งกรรมการพิจารณา',
          { screen_note: note || null, existing_system: String(b.existing_system || '').trim() || null });
        break;
      case 'screen_return': need('screen'); needNote('กรุณาระบุสิ่งที่ต้องแก้ไข/ข้อมูลที่ขาด');
        setStatus(r, u, 'returned', 'screen_return', note, { returned_from: 'pending_screen', screen_note: note }); break;
      case 'screen_reject': need('screen'); needNote('กรุณาระบุเหตุผล (เช่น มีระบบเดิมรองรับแล้ว)');
        setStatus(r, u, 'rejected', 'screen_reject', note, { screen_note: note, existing_system: String(b.existing_system || '').trim() || null }); break;

      case 'decide': {
        need('decide');
        if (!COMMITTEE_DECISIONS[b.decision]) fail(400, 'กรุณาเลือกผลการพิจารณา');
        const meetingId = b.meeting_id ? Number(b.meeting_id) : null;
        const meetingInfo = meetingId ? { meeting_id: meetingId } : {};
        const logData = { decision: b.decision, meeting_id: meetingId };
        if (b.decision === 'return') { needNote('กรุณาระบุสิ่งที่ต้องแก้ไข'); setStatus(r, u, 'returned', 'decide', note, { returned_from: 'pending_committee', ...meetingInfo }, logData); break; }
        if (b.decision === 'reject') { needNote('กรุณาระบุเหตุผลที่ไม่อนุมัติ'); setStatus(r, u, 'rejected', 'decide', note, meetingInfo, logData); break; }
        const now = b.decision === 'approve_now';
        const { devs, fields } = assignmentFields(b, now);
        setDevs(r, devs);
        const to = now ? 'in_dev' : 'queued';
        setStatus(r, u, to, 'decide', note || COMMITTEE_DECISIONS[b.decision], { ...fields, ...meetingInfo }, { ...logData, ...fields, devs });
        break;
      }
      case 'assign': {
        need('assign');
        const { devs, fields } = assignmentFields(b, true);
        setDevs(r, devs);
        setStatus(r, u, 'in_dev', 'assign', note || 'มอบหมายผู้พัฒนา', fields, { ...fields, devs });
        break;
      }
      case 'change_due': {
        need('change_due');
        if (!b.due_date) fail(400, 'กรุณาระบุวันที่ต้องเสร็จใหม่');
        needNote('กรุณาระบุเหตุผลการเลื่อน/เปลี่ยนกำหนดเสร็จ');
        run("UPDATE requests SET due_date = ?, updated_at = datetime('now','localtime') WHERE id = ?", b.due_date, r.id);
        addLog(r.id, u, 'change_due', null, null, note, { from: r.due_date, to: b.due_date });
        break;
      }
      case 'progress': {
        need('progress');
        const p = Math.max(0, Math.min(100, Math.round(num(b.progress))));
        run("UPDATE requests SET progress = ?, updated_at = datetime('now','localtime') WHERE id = ?", p, r.id);
        addLog(r.id, u, 'progress', null, null, note || null, { progress: p });
        break;
      }
      case 'submit_uat': need('submit_uat');
        setStatus(r, u, 'uat', 'submit_uat', note || 'พัฒนาเสร็จ ส่งให้ผู้ขอทดสอบ', { progress: 100 }); break;
      case 'uat_pass': need('uat');
        setStatus(r, u, 'live', 'uat_pass', note || 'ผู้ขอทดสอบผ่าน · ใช้งานจริง', { live_date: new Date().toISOString().slice(0, 10) }); break;
      case 'uat_fail': need('uat'); needNote('กรุณาระบุสิ่งที่ยังไม่ถูกต้อง');
        setStatus(r, u, 'in_dev', 'uat_fail', note, { progress: 90 }); break;
      case 'evaluate': {
        need('evaluate');
        const s = Math.round(num(b.satisfaction));
        if (s < 1 || s > 5) fail(400, 'กรุณาให้คะแนนความพึงพอใจ 1–5');
        setStatus(r, u, 'closed', 'evaluate', note || 'ประเมินผลหลังใช้งาน · ปิดงาน',
          { actual_man_hours: Math.max(0, num(b.actual_man_hours)), satisfaction: s, eval_comment: note || null },
          { actual_man_hours: num(b.actual_man_hours), satisfaction: s });
        break;
      }
      case 'resubmit': {
        need('resubmit');
        checkPdpaDocs(r.has_patient_data, (k) => savedCount(r.id, k));
        const to = STATUS[r.returned_from] ? r.returned_from : 'pending_head';
        setStatus(r, u, to, 'resubmit', note || 'แก้ไขแล้ว ส่งคำขออีกครั้ง', { returned_from: null });
        break;
      }
      case 'cancel': need('cancel'); needNote('กรุณาระบุเหตุผลการยกเลิก'); setStatus(r, u, 'cancelled', 'cancel', note); break;
      case 'score': {
        need('score');
        if (b.reset) {
          run("UPDATE requests SET committee_score = NULL, committee_score_total = NULL, scored_by = NULL, scored_at = NULL WHERE id = ?", r.id);
          addLog(r.id, u, 'score', null, null, note || 'กลับไปใช้คะแนนอัตโนมัติ', { reset: true });
          break;
        }
        const parts = {};
        for (const k of Object.keys(SCORE_MAX)) {
          const v = num(b.parts?.[k]);
          if (v < 0) fail(400, 'คะแนนต้องไม่ติดลบ');
          parts[k] = Math.round(v * 10) / 10;
        }
        const total = Math.round(Object.values(parts).reduce((x, y) => x + y, 0) * 10) / 10;
        run("UPDATE requests SET committee_score = ?, committee_score_total = ?, scored_by = ?, scored_at = datetime('now','localtime') WHERE id = ?",
          JSON.stringify(parts), total, u.name, r.id);
        addLog(r.id, u, 'score', null, null, note || null, { parts, total, meeting_id: b.meeting_id || null });
        break;
      }
      case 'comment': needNote('กรุณาพิมพ์ข้อความ'); addLog(r.id, u, 'comment', null, null, note); break;
      default: fail(400, 'ไม่รู้จักคำสั่ง');
    }
  });
  return { ok: true };
}));

// ---------- meetings ----------
app.get('/api/meetings', wrap((req) => {
  needLogin(req);
  return all(`SELECT m.*, (SELECT COUNT(*) FROM meeting_items mi WHERE mi.meeting_id = m.id) AS item_count
              FROM meetings m ORDER BY m.meeting_date DESC, m.id DESC`);
}));

app.post('/api/meetings', wrap((req) => {
  const u = needRole(req, 'committee');
  const { id, title, meeting_date, location, attendees, notes, status } = req.body;
  if (!normName(title)) fail(400, 'กรุณากรอกชื่อการประชุม');
  if (!meeting_date) fail(400, 'กรุณาระบุวันที่ประชุม');
  if (id) {
    run('UPDATE meetings SET title=?, meeting_date=?, location=?, attendees=?, notes=?, status=? WHERE id=?',
      normName(title), meeting_date, location || null, attendees || null, notes || null, status === 'closed' ? 'closed' : 'open', id);
    return { id };
  }
  const info = run('INSERT INTO meetings (title, meeting_date, location, attendees, notes, created_by) VALUES (?,?,?,?,?,?)',
    normName(title), meeting_date, location || null, attendees || null, notes || null, u.name);
  const mid = Number(info.lastInsertRowid);
  // ดึงคำขอที่รอพิจารณาทั้งหมดเข้าวาระอัตโนมัติ (ลบออกทีหลังได้)
  if (req.body.auto_agenda) {
    all("SELECT r.id FROM requests r WHERE r.status = 'pending_committee' ORDER BY " + EFF_SCORE + ' DESC').forEach((r, i) =>
      run('INSERT OR IGNORE INTO meeting_items (meeting_id, request_id, sort) VALUES (?,?,?)', mid, r.id, i));
  }
  return { id: mid };
}));

app.get('/api/meetings/:id', wrap((req) => {
  const u = needLogin(req);
  const m = get('SELECT * FROM meetings WHERE id = ?', req.params.id);
  if (!m) fail(404, 'ไม่พบการประชุม');
  m.items = all(
    `SELECT r.id, r.code, r.title, r.req_type, r.status, r.urgency_level, r.urgency_reason, ${EFF_SCORE} AS score,
            r.committee_score_total IS NOT NULL AS score_by_committee, r.requester_name,
            r.department_name, r.man_hours_month, r.license_cost_year, r.purchase_cost, r.size, r.est_days,
            r.p4p_points, r.start_date, r.due_date, r.reason, r.screen_note, r.existing_system, mi.sort,
            r.strategy_code, r.strategy_name, r.strategy_sub,
            (SELECT group_concat(name, ', ') FROM request_devs rd WHERE rd.request_id = r.id) AS dev_names
     FROM meeting_items mi JOIN requests r ON r.id = mi.request_id WHERE mi.meeting_id = ? ORDER BY mi.sort, score DESC`,
    m.id,
  ).map((it) => {
    const dec = get(
      `SELECT note, data, actor_name, created_at FROM logs WHERE request_id = ? AND action = 'decide'
       AND json_extract(data, '$.meeting_id') = ? ORDER BY id DESC LIMIT 1`, it.id, m.id,
    );
    return stripScore(u, { ...it, decision: dec ? { ...dec, data: JSON.parse(dec.data || '{}') } : null, can_decide: it.status === 'pending_committee' && hasRole(u, 'committee') });
  });
  return m;
}));

app.post('/api/meetings/:id/items', wrap((req) => {
  needRole(req, 'committee');
  const ids = Array.isArray(req.body.request_ids) ? req.body.request_ids : [];
  const max = get('SELECT COALESCE(MAX(sort), 0) AS s FROM meeting_items WHERE meeting_id = ?', req.params.id).s;
  ids.forEach((rid, i) => run('INSERT OR IGNORE INTO meeting_items (meeting_id, request_id, sort) VALUES (?,?,?)', req.params.id, rid, max + i + 1));
  return { ok: true };
}));

app.delete('/api/meetings/:id/items/:rid', wrap((req) => {
  needRole(req, 'committee');
  run('DELETE FROM meeting_items WHERE meeting_id = ? AND request_id = ?', req.params.id, req.params.rid);
  return { ok: true };
}));

// ---------- dashboard ----------
app.get('/api/dashboard', wrap((req) => {
  const u = needLogin(req);
  const byStatus = Object.fromEntries(all('SELECT status, COUNT(*) AS c FROM requests GROUP BY status').map((x) => [x.status, x.c]));
  const todo = db.prepare(`SELECT COUNT(*) AS c FROM requests r LEFT JOIN departments d ON d.id = r.department_id WHERE ${myTodoWhere(u)}`).get({ me: u.id13 }).c;
  const devLoad = all(
    `SELECT u.id13, u.name,
       SUM(CASE WHEN r.status = 'in_dev' THEN 1 ELSE 0 END) AS in_dev,
       SUM(CASE WHEN r.status = 'in_dev' AND r.due_date < date('now','localtime') THEN 1 ELSE 0 END) AS overdue,
       SUM(CASE WHEN r.status = 'uat' THEN 1 ELSE 0 END) AS uat,
       SUM(CASE WHEN r.status IN ('live','closed') THEN 1 ELSE 0 END) AS done,
       SUM(CASE WHEN r.status IN ('live','closed') THEN COALESCE(r.p4p_points,0) ELSE 0 END) AS p4p
     FROM users u LEFT JOIN request_devs rd ON rd.id13 = u.id13 LEFT JOIN requests r ON r.id = rd.request_id
     WHERE u.roles LIKE '%"dev"%' AND u.active = 1 GROUP BY u.id13 ORDER BY in_dev DESC, u.name`,
  );
  const hours = get(
    `SELECT COALESCE(SUM(CASE WHEN status IN ('live','closed') THEN man_hours_month END),0) AS claimed_done,
            COALESCE(SUM(CASE WHEN status = 'closed' THEN actual_man_hours END),0) AS actual,
            COALESCE(SUM(CASE WHEN status = 'closed' THEN man_hours_month END),0) AS claimed_closed,
            COALESCE(SUM(CASE WHEN status IN ('live','closed') THEN license_cost_year + purchase_cost END),0) AS money_done,
            AVG(CASE WHEN status = 'closed' THEN satisfaction END) AS satisfaction
     FROM requests`,
  );
  const avgDays = get(
    `SELECT AVG(julianday(l.created_at) - julianday(r.created_at)) AS d FROM requests r
     JOIN logs l ON l.request_id = r.id AND l.action = 'uat_pass'`,
  ).d;
  const byDept = all(
    `SELECT department_name AS name, COUNT(*) AS total,
       SUM(CASE WHEN status IN ('live','closed') THEN 1 ELSE 0 END) AS done
     FROM requests GROUP BY department_name ORDER BY total DESC LIMIT 15`,
  );
  const overdue = all(
    `SELECT r.id, r.code, r.title, r.due_date, r.progress,
       (SELECT group_concat(name, ', ') FROM request_devs rd WHERE rd.request_id = r.id) AS dev_names
     FROM requests r WHERE r.status = 'in_dev' AND r.due_date < date('now','localtime') ORDER BY r.due_date`,
  );
  return { byStatus, todo, devLoad, hours, avgDays, byDept, overdue, total: Object.values(byStatus).reduce((a, b) => a + b, 0) };
}));

// ---------- static client ----------
const dist = path.join(__dirname, '..', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist));
  app.get(/^(?!\/api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

app.use((err, _req, res, _next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, code: err.code });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'ไฟล์ที่ส่งมีขนาดใหญ่เกินไป' });
  console.error(err);
  res.status(500).json({ error: 'เกิดข้อผิดพลาดในระบบ: ' + (err?.message || err) });
});

// ตั้งค่า/แก้ไขผู้ดูแลระบบจากไฟล์ data/bootstrap-admin.json (ใช้ครั้งเดียว ระบบลบไฟล์ทิ้งเมื่อใช้แล้ว)
// รูปแบบ: { "first_name": "", "last_name": "", "id13": "", "phone": "" }
try {
  const f = path.join(DATA_DIR, 'bootstrap-admin.json');
  if (fs.existsSync(f)) {
    const p = cleanPerson({ ...JSON.parse(fs.readFileSync(f, 'utf8')), name_confirmed: true });
    tx(() => {
      run("INSERT OR IGNORE INTO departments (name) VALUES ('กลุ่มงานสุขภาพดิจิทัล')");
      const exist = get('SELECT * FROM users WHERE id13 = ?', p.id13);
      run('UPDATE users SET phone = NULL WHERE phone = ? AND id13 != ?', p.phone, p.id13);
      if (exist) {
        const roles = [...new Set([...parseRoles(exist), 'admin'])];
        run('UPDATE users SET name=?, first_name=?, last_name=?, phone=?, roles=?, active=1 WHERE id13=?', p.name, p.first, p.last, p.phone, JSON.stringify(roles), p.id13);
      } else {
        const d = get("SELECT id FROM departments WHERE name = 'กลุ่มงานสุขภาพดิจิทัล'");
        run('INSERT INTO users (id13, name, first_name, last_name, phone, department_id, roles) VALUES (?,?,?,?,?,?,?)', p.id13, p.name, p.first, p.last, p.phone, d.id, '["admin"]');
      }
      run('UPDATE requests SET requester_name = ? WHERE requester_id13 = ?', p.name, p.id13);
      run('UPDATE request_devs SET name = ? WHERE id13 = ?', p.name, p.id13);
    });
    fs.unlinkSync(f);
    console.log(`ตั้งค่าผู้ดูแลระบบ: ${p.name} เรียบร้อย`);
  }
} catch (e) { console.error('bootstrap-admin.json ผิดพลาด:', e.message); }

app.listen(PORT, () => {
  console.log(`ระบบขอพัฒนาโปรแกรม เปิดใช้งานที่ http://localhost:${PORT}`);
});

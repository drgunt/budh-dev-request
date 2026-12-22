// ค่าคงที่ที่ใช้ร่วมกันทั้งฝั่ง server และ client

export const ROLES = {
  admin: 'ผู้ดูแลระบบ',
  committee: 'กรรมการ',
  it: 'IT คัดกรอง',
  dev: 'นักพัฒนา (Dev)',
};

export const STATUS = {
  pending_head: { label: 'รอหัวหน้าแผนกรับรอง', color: '#b45309', step: 1 },
  pending_screen: { label: 'รอ IT คัดกรอง', color: '#b45309', step: 2 },
  pending_committee: { label: 'รอกรรมการพิจารณา', color: '#b45309', step: 3 },
  returned: { label: 'ส่งกลับแก้ไข', color: '#c2410c', step: 0 },
  queued: { label: 'อนุมัติ · รอคิวพัฒนา', color: '#1d4ed8', step: 4 },
  in_dev: { label: 'กำลังพัฒนา', color: '#1d4ed8', step: 5 },
  uat: { label: 'รอผู้ขอทดสอบ (UAT)', color: '#7c3aed', step: 6 },
  live: { label: 'ใช้งานจริงแล้ว · รอประเมินผล', color: '#15803d', step: 7 },
  closed: { label: 'ปิดงาน', color: '#15803d', step: 9 },
  rejected: { label: 'ไม่อนุมัติ', color: '#b91c1c', step: -1 },
  cancelled: { label: 'ยกเลิก', color: '#6b7280', step: -1 },
};

export const FLOW_STEPS = [
  'ผู้ขอกรอก',
  'หัวหน้าแผนกรับรอง',
  'IT คัดกรอง',
  'กรรมการพิจารณา',
  'มอบหมาย Dev',
  'พัฒนา',
  'ผู้ขอทดสอบ (UAT)',
  'ใช้งานจริง',
  'ปิดงาน',
];

export const REQ_TYPES = {
  new: 'โปรแกรมใหม่',
  modify: 'แก้ไข/เพิ่มความสามารถโปรแกรมเดิม',
  report: 'รายงาน',
  dashboard: 'Dashboard',
  integration: 'เชื่อมต่อระบบ / ส่งข้อมูลระหว่างระบบ',
};

export const URGENCY_LEVELS = {
  very_high: { label: 'ด่วนมาก', color: '#b91c1c', score: 40 },
  high: { label: 'ด่วน', color: '#c2410c', score: 25 },
  normal: { label: 'ไม่เร่งด่วน', color: '#4b5563', score: 0 },
};

export const URGENCY_REASONS = {
  director: { label: 'ผู้อำนวยการสั่งการ', level: 'very_high', evidence: 'เลขที่หนังสือ/บันทึกสั่งการ และวันที่' },
  law: { label: 'กฎหมาย / ระเบียบ / ข้อบังคับ', level: 'very_high', evidence: 'ชื่อกฎหมายหรือระเบียบ และวันที่มีผลบังคับ' },
  patient_safety: { label: 'ความปลอดภัยผู้ป่วย', level: 'very_high', evidence: 'อุบัติการณ์/ความเสี่ยงที่เกี่ยวข้อง (เช่น เลขรายงานความเสี่ยง)' },
  policy: { label: 'นโยบายกระทรวง / เขตสุขภาพ / จังหวัด', level: 'high', evidence: 'เลขที่หนังสือนโยบาย และกำหนดวัน' },
  accreditation: { label: 'การตรวจประเมิน (HA, สปสช., ตัวชี้วัด ฯลฯ)', level: 'high', evidence: 'ชื่อการตรวจประเมิน และวันที่ตรวจ' },
  other: { label: 'อื่น ๆ (ไม่เร่งด่วน)', level: 'normal', evidence: '' },
};

export const SIZES = {
  S: 'S · เล็ก (≤ 1 สัปดาห์)',
  M: 'M · กลาง (1–4 สัปดาห์)',
  L: 'L · ใหญ่ (1–3 เดือน)',
  XL: 'XL · ใหญ่มาก (> 3 เดือน)',
};

export const COMMITTEE_DECISIONS = {
  approve_now: 'อนุมัติ · ทำทันที',
  approve_queue: 'อนุมัติ · รอคิว',
  return: 'ส่งกลับให้ผู้ขอแก้ไข',
  reject: 'ไม่อนุมัติ',
};

// หน้าจอที่ขอ: หน้าหลัก (main) และเมนูย่อย (sub) ที่อยู่ใต้หน้าหลัก
export const PAGE_LEVELS = { main: 'Main (หน้าหลัก)', sub: 'Sub-menu (เมนูย่อย)' };
export const MAX_PAGES = 40;

// เรียงหน้าหลักตามด้วยเมนูย่อยของหน้านั้น พร้อมเลขลำดับ 1, 1.1, 1.2, 2 …
export function orderPages(pages) {
  const out = [];
  pages.filter((p) => p.level !== 'sub').forEach((m, i) => {
    out.push({ ...m, no: `${i + 1}` });
    pages.filter((p) => p.level === 'sub' && p.parent === m.key).forEach((s, j) => out.push({ ...s, no: `${i + 1}.${j + 1}` }));
  });
  return out;
}

export const PDPA_DOCS = {
  pdpa: 'เอกสารมาตรการ หรือนโยบาย PDPA ของหน่วยงาน',
  ropa: 'ROPA ของหน่วยงาน (บันทึกรายการกิจกรรมการประมวลผลข้อมูลส่วนบุคคล)',
};

// Source Code ที่รับ: ไฟล์บีบอัด หรือไฟล์โค้ดเดี่ยว (ใช้ดาวน์โหลดเท่านั้น ระบบไม่เปิดหรือรันไฟล์)
export const SOURCE_ARCHIVES = ['zip', '7z', 'rar', 'gz', 'tgz'];
export const SOURCE_TEXT = ['html', 'htm', 'css', 'js', 'jsx', 'ts', 'tsx', 'mjs', 'vue', 'json', 'php', 'py', 'java', 'cs', 'vb', 'sql', 'xml', 'yml', 'yaml', 'md', 'txt'];
export const SOURCE_EXTS = [...SOURCE_ARCHIVES, ...SOURCE_TEXT];
export const fileExt = (name) => (/\.([a-z0-9]+)$/i.exec(name || '')?.[1] || '').toLowerCase();

// คืนข้อความผิดพลาด ถ้า URL ใช้ไม่ได้ (ห้ามฝังรหัสผ่าน/token เพราะผู้ใช้คนอื่นเห็น URL นี้)
export function gitUrlError(url) {
  if (!url) return '';
  if (/^git@[\w.-]+:\S+$/.test(url)) return '';
  let u;
  try { u = new URL(url); } catch { return 'URL ของ Git ไม่ถูกต้อง (เช่น https://github.com/ชื่อ/โครงการ)'; }
  if (!['http:', 'https:', 'ssh:'].includes(u.protocol) || !u.hostname || /\s/.test(url)) return 'URL ของ Git ต้องขึ้นต้นด้วย https://, http://, ssh:// หรือ git@';
  if (u.password || (u.username && u.protocol !== 'ssh:')) return 'ห้ามใส่ชื่อผู้ใช้ รหัสผ่าน หรือ token ไว้ใน URL ของ Git';
  return '';
}

export const SOURCE_SYSTEMS = ['HOSxP', 'ระบบของแผนก', 'Excel / Google Sheets', 'กระดาษ / แบบฟอร์ม', 'ระบบภายนอก (สปสช., MOPH ฯลฯ)', 'อื่น ๆ'];

export const FIELD_TYPES = ['ข้อความ', 'ตัวเลข', 'วันที่', 'ตัวเลือก (dropdown)', 'ติ๊กถูก (checkbox)', 'ไฟล์/รูปภาพ', 'อื่น ๆ'];

export const STAFF_NOTE =
  'หมายเหตุ: ชั่วโมงที่ระบุว่าลดภาระงานได้ จะถูกบันทึกเป็นข้อมูลของหน่วยงาน และอาจนำมาพิจารณาประกอบการขอเพิ่มอัตรากำลังบุคลากรของหน่วยงานในอนาคต';

export const BENEFIT_NOTE = 'หมายเหตุ: เพื่อนำไปพิจารณาค่าตอบแทน P4P ของกลุ่มภารกิจสุขภาพดิจิทัล';

// คะแนนความสำคัญ (เต็ม 100) ใช้ช่วยกรรมการจัดลำดับ ไม่ใช่ตัวตัดสิน
export function calcScore(r) {
  const urgency = URGENCY_LEVELS[r.urgency_level]?.score ?? 0;
  const hours = Math.min(Number(r.man_hours_month) || 0, 160) / 160 * 25;
  const money = Math.min((Number(r.license_cost_year) || 0) + (Number(r.purchase_cost) || 0), 500000) / 500000 * 15;
  const users = Math.min(Number(r.expected_users) || 0, 200) / 200 * 10;
  const safety = r.patient_safety ? 10 : 0;
  const parts = { urgency, hours, money, users, safety };
  const total = Object.values(parts).reduce((a, b) => a + b, 0);
  return { total: Math.round(total * 10) / 10, parts };
}

// คะแนนเต็มของแต่ละด้าน (กรรมการกรอกเกินคะแนนเต็มได้)
export const SCORE_MAX = { urgency: 40, hours: 25, money: 15, users: 10, safety: 10 };
export const SCORE_LABELS = {
  urgency: 'ความเร่งด่วน',
  hours: 'ชั่วโมงที่ลดได้',
  money: 'ค่าใช้จ่ายที่ลดได้',
  users: 'จำนวนผู้ใช้',
  safety: 'ความปลอดภัยผู้ป่วย',
};
export const SCORE_HINTS = {
  urgency: 'ด่วนมาก 40 · ด่วน 25 · ไม่ด่วน 0',
  hours: 'เต็มเมื่อ 160 man-hours/เดือน',
  money: 'เต็มเมื่อ 500,000 บาท',
  users: 'เต็มเมื่อ 200 คน',
  safety: 'เกี่ยวข้อง 10',
};

// ตรวจเลขบัตรประชาชน 13 หลัก (checksum)
export function validId13(id) {
  if (!/^\d{13}$/.test(id)) return false;
  let sum = 0;
  for (let i = 0; i < 12; i++) sum += Number(id[i]) * (13 - i);
  return (11 - (sum % 11)) % 10 === Number(id[12]);
}

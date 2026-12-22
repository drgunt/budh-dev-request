import { SOURCE_EXTS, fileExt } from './shared/constants.js';

async function call(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
    credentials: 'same-origin',
  });
  let data = null;
  try { data = await res.json(); } catch { /* empty */ }
  if (!res.ok) {
    const err = new Error(data?.error || `เกิดข้อผิดพลาด (${res.status})`);
    err.status = res.status;
    err.code = data?.code;
    throw err;
  }
  return data;
}
export const api = {
  get: (u) => call('GET', u),
  post: (u, b) => call('POST', u, b || {}),
  put: (u, b) => call('PUT', u, b || {}),
  del: (u) => call('DELETE', u),
};

export function readFilesAsBase64(fileList) {
  return Promise.all([...fileList].map((f) => new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve({ name: f.name, size: f.size, data: String(r.result).split(',')[1] || '' });
    r.onerror = reject;
    r.readAsDataURL(f);
  })));
}

const TH_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
export function thDate(s, withTime) {
  if (!s) return '–';
  const [d, t] = String(s).split(/[ T]/);
  const [y, m, dd] = d.split('-').map(Number);
  if (!y) return s;
  const out = `${dd} ${TH_MONTHS[m - 1]} ${y + 543}`;
  return withTime && t ? `${out} ${t.slice(0, 5)} น.` : out;
}
export const fmtNum = (n, digits = 0) => (n == null || n === '' ? '–' : Number(n).toLocaleString('th-TH', { maximumFractionDigits: digits }));
export const today = () => {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
};

const DOC_EXTS = ['pdf', 'docx', 'xlsx', 'jpg', 'jpeg', 'png', 'webp', 'gif'];
const docKind = (label) => ({
  label, max: 5, mb: 10, hint: 'PDF, Word, Excel หรือรูปภาพ',
  accept: DOC_EXTS.map((x) => '.' + x).join(','), test: (f) => DOC_EXTS.includes(fileExt(f.name)),
});

// ชนิดไฟล์แนบ (ต้องตรงกับฝั่ง server) · html และ image นับจำนวนสูงสุดแยกแต่ละหน้าจอ
export const ATTACH_KINDS = {
  html: { label: 'ไฟล์ HTML', hint: '.html', max: 10, mb: 5, accept: '.html,.htm,text/html', test: (f) => /\.html?$/i.test(f.name) },
  image: { label: 'ภาพประกอบ', hint: 'JPG / PNG / WEBP / GIF', max: 10, mb: 10, accept: 'image/jpeg,image/png,image/webp,image/gif', test: (f) => /^image\/(jpeg|png|webp|gif)$/.test(f.type) },
  evidence: { label: 'เอกสารหลักฐาน', hint: 'รูปภาพ หรือ PDF', max: 5, mb: 10, accept: 'image/jpeg,image/png,image/webp,image/gif,application/pdf', test: (f) => /^image\/(jpeg|png|webp|gif)$/.test(f.type) || f.type === 'application/pdf' },
  pdpa: docKind('เอกสารมาตรการ/นโยบาย PDPA'),
  ropa: docKind('เอกสาร ROPA'),
  source: { label: 'Source Code', hint: '.zip / .7z / .rar / .tar.gz หรือไฟล์โค้ด', max: 5, mb: 30, accept: SOURCE_EXTS.map((x) => '.' + x).join(','), test: (f) => SOURCE_EXTS.includes(fileExt(f.name)) },
};
// ส่งไฟล์รวมกันได้ไม่เกินนี้ต่อการบันทึก 1 ครั้ง (server รับ JSON 60 MB และ base64 ใหญ่กว่าไฟล์จริง 1/3)
export const MAX_SEND_MB = 42;

const readDataUrl = (blob) => new Promise((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = reject;
  r.readAsDataURL(blob);
});

// ย่อรูปถ่ายจากมือถือให้เล็กลงก่อนส่ง (ด้านยาวสุด 2000px, JPEG) เพื่อไม่ให้ไฟล์ใหญ่เกิน
async function shrinkImage(file) {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type) || file.size < 1.5 * 1024 * 1024) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 2000 / Math.max(bmp.width, bmp.height));
    const c = document.createElement('canvas');
    c.width = Math.round(bmp.width * scale); c.height = Math.round(bmp.height * scale);
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
    const blob = await new Promise((res) => c.toBlob(res, 'image/jpeg', 0.85));
    if (!blob || blob.size >= file.size) return file;
    return new File([blob], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' });
  } catch { return file; }
}

// เตรียมไฟล์สำหรับส่ง: ตรวจชนิด/ขนาด ย่อรูป แล้วแปลงเป็น base64
export async function prepareFiles(fileList, kind) {
  const k = ATTACH_KINDS[kind];
  const out = [];
  for (const raw of fileList) {
    if (!k.test(raw)) throw new Error(`${k.label}: ไม่รองรับไฟล์ ${raw.name}`);
    const f = kind === 'html' || kind === 'source' ? raw : await shrinkImage(raw);
    if (f.size > k.mb * 1024 * 1024) throw new Error(`${k.label}: ไฟล์ ${raw.name} ใหญ่เกิน ${k.mb} MB`);
    const url = await readDataUrl(f);
    out.push({ kind, name: f.name, size: f.size, data: url.split(',')[1] || '', preview: f.type.startsWith('image/') ? url : null, type: f.type });
  }
  return out;
}

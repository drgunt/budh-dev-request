import React, { useEffect, useState } from 'react';
import { api } from '../api.js';
import { Field, ErrorBox } from '../components.jsx';
import { validId13 } from '../shared/constants.js';

const digits = (v, max) => v.replace(/\D/g, '').slice(0, max);

export default function Login({ onLogin }) {
  const [mode, setMode] = useState('loading'); // loading | setup | login | register
  const [f, setF] = useState({ phone: '', last4: '', first_name: '', last_name: '', id13: '', department: '', department_id: '' });
  const [depts, setDepts] = useState([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k, max) => (e) => setF({ ...f, [k]: max ? digits(e.target.value, max) : e.target.value });

  useEffect(() => {
    api.get('/api/setup-status').then((r) => setMode(r.needsSetup ? 'setup' : 'login')).catch((e) => setError(e.message));
  }, []);

  const idOk = f.id13.length === 13 ? validId13(f.id13) : null;
  const phoneOk = /^0\d{8,9}$/.test(f.phone);
  const canSubmit = mode === 'login'
    ? phoneOk && f.last4.length === 4
    : phoneOk && idOk === true && f.first_name.trim() && f.last_name.trim() && (mode === 'setup' || f.department_id);

  async function personCall(url, extra, confirmed) {
    const body = { first_name: f.first_name, last_name: f.last_name, id13: f.id13, phone: f.phone, ...extra, name_confirmed: confirmed };
    try {
      return await api.post(url, body);
    } catch (err) {
      if (err.code === 'confirm_name' && !confirmed) {
        const ok = window.confirm(`ชื่อ "${f.first_name}" ขึ้นต้นด้วยคำที่อาจเป็นคำนำหน้า (นาย/นาง/นางสาว)\n\nระบบไม่ต้องใส่คำนำหน้า\nกด "ตกลง" ถ้านี่คือชื่อจริงของท่าน หรือ "ยกเลิก" เพื่อแก้ไข`);
        if (ok) return personCall(url, extra, true);
        throw new Error('กรุณากรอกชื่อโดยไม่มีคำนำหน้า');
      }
      throw err;
    }
  }

  async function submit(e) {
    e.preventDefault();
    setError(''); setBusy(true);
    try {
      if (mode === 'setup') {
        onLogin((await personCall('/api/setup', { department: f.department })).user);
      } else if (mode === 'login') {
        const r = await api.post('/api/login', { phone: f.phone, last4: f.last4 });
        if (r.needRegister) {
          setDepts(await api.get('/api/departments'));
          setMode('register');
        } else onLogin(r.user);
      } else {
        onLogin((await personCall('/api/register', { department_id: Number(f.department_id) })).user);
      }
    } catch (err) { setError(err.message); } finally { setBusy(false); }
  }

  const personFields = (
    <>
      <div className="grid-2">
        <Field label="ชื่อ" required hint="ไม่ต้องใส่คำนำหน้า">
          <input value={f.first_name} onChange={set('first_name')} placeholder="เช่น สมชาย" autoFocus />
        </Field>
        <Field label="นามสกุล" required>
          <input value={f.last_name} onChange={set('last_name')} placeholder="เช่น ใจดี" />
        </Field>
      </div>
      <Field label="เลขบัตรประชาชน 13 หลัก" required hint="กรอกติดกัน ไม่ต้องมีขีด">
        <input inputMode="numeric" value={f.id13} onChange={set('id13', 13)} className={idOk === false ? 'invalid' : ''} />
        {idOk === false && <span className="field-hint err">เลขบัตรไม่ถูกต้อง</span>}
      </Field>
      <Field label="เบอร์โทร" required hint="กรอกติดกัน ไม่ต้องมีขีด · ใช้เบอร์นี้เข้าสู่ระบบครั้งต่อไป">
        <input inputMode="tel" value={f.phone} onChange={set('phone', 10)} placeholder="0812345678" />
      </Field>
    </>
  );

  return (
    <div className="login-wrap">
      <div className="login-side">
        <div className="logo big">{'</>'}</div>
        <h1>ระบบขอพัฒนาโปรแกรม</h1>
        <p>กลุ่มงานสุขภาพดิจิทัล<br />โรงพยาบาลพุทธชินราช พิษณุโลก</p>
        <ol className="login-flow">
          <li>ผู้ขอกรอกคำขอ</li>
          <li>หัวหน้าหน่วยงานรับรอง</li>
          <li>IT คัดกรอง</li>
          <li>กรรมการพิจารณา · กำหนดระยะเวลา · P4P</li>
          <li>มอบหมาย Dev · พัฒนา · ทดสอบ · ใช้งานจริง</li>
        </ol>
      </div>
      <form className="login-card" onSubmit={submit}>
        {mode === 'loading' && <p>กำลังโหลด…</p>}

        {mode === 'setup' && (
          <>
            <h2>ตั้งค่าผู้ดูแลระบบคนแรก</h2>
            <p className="muted">ผู้ที่กรอกข้อมูลนี้จะได้สิทธิ์ผู้ดูแลระบบ (Admin) และไปกำหนดกรรมการ / IT / Dev ได้ในหน้าตั้งค่า</p>
            {personFields}
            <Field label="หน่วยงาน" hint="เพิ่มหน่วยงานอื่นได้ในหน้าตั้งค่า">
              <input value={f.department} onChange={set('department')} placeholder="กลุ่มงานสุขภาพดิจิทัล" />
            </Field>
          </>
        )}

        {mode === 'login' && (
          <>
            <h2>เข้าสู่ระบบ</h2>
            <p className="muted">ทุกคนใช้งานได้ ผู้ใช้ใหม่จะลงทะเบียนต่อในขั้นถัดไป</p>
            <Field label="เบอร์โทร" required hint="กรอกติดกัน ไม่ต้องมีขีด">
              <input inputMode="tel" value={f.phone} onChange={set('phone', 10)} placeholder="0812345678" autoFocus />
            </Field>
            <Field label="เลข 4 หลักสุดท้ายของบัตรประชาชน" required>
              <input inputMode="numeric" value={f.last4} onChange={set('last4', 4)} className="pin" placeholder="••••" />
            </Field>
          </>
        )}

        {mode === 'register' && (
          <>
            <h2>ลงทะเบียนผู้ใช้ใหม่</h2>
            <p className="muted">ยังไม่พบเบอร์ {f.phone} ในระบบ กรุณาลงทะเบียน</p>
            {personFields}
            <Field label="หน่วยงาน" required>
              <select value={f.department_id} onChange={set('department_id')}>
                <option value="">— เลือกหน่วยงาน —</option>
                {depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
              </select>
            </Field>
            {f.id13.length === 13 && f.last4 && !f.id13.endsWith(f.last4) && (
              <div className="alert alert-warn small">เลข 4 หลักท้ายของบัตรที่กรอก ไม่ตรงกับที่กรอกตอนเข้าสู่ระบบ ({f.last4}) กรุณาตรวจสอบ</div>
            )}
          </>
        )}

        {mode !== 'loading' && (
          <>
            <ErrorBox error={error} />
            <button className="btn btn-primary btn-block" disabled={busy || !canSubmit}>
              {busy ? 'กำลังดำเนินการ…' : mode === 'setup' ? 'สร้างผู้ดูแลระบบ' : mode === 'register' ? 'ลงทะเบียนและเข้าสู่ระบบ' : 'เข้าสู่ระบบ'}
            </button>
            {mode === 'register' && <button type="button" className="btn btn-ghost btn-block" onClick={() => { setMode('login'); setError(''); }}>ย้อนกลับ</button>}
          </>
        )}
      </form>
    </div>
  );
}

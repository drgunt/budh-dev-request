import React, { useState } from 'react';
import { api } from '../api.js';
import { Loading, ErrorBox, Modal, Field, useAsync } from '../components.jsx';
import { ROLES, validId13 } from '../shared/constants.js';

function UserEditor({ u, depts, onClose, onSaved }) {
  const split = (n) => { const i = (n || '').indexOf(' '); return i < 0 ? [n || '', ''] : [n.slice(0, i), n.slice(i + 1)]; };
  const [v, setV] = useState(u
    ? { ...u, first_name: u.first_name || split(u.name)[0], last_name: u.last_name || split(u.name)[1], phone: u.phone || '' }
    : { id13: '', first_name: '', last_name: '', department_id: '', phone: '', roles: [], active: true });
  const [error, setError] = useState('');
  const toggle = (r) => setV({ ...v, roles: v.roles.includes(r) ? v.roles.filter((x) => x !== r) : [...v.roles, r] });
  const save = async () => {
    setError('');
    try { await api.post('/api/users', { ...v, department_id: v.department_id ? Number(v.department_id) : null }); onSaved(); }
    catch (e) { setError(e.message); }
  };
  const idBad = v.id13.length === 13 && !validId13(v.id13);
  return (
    <Modal title={u ? 'แก้ไขผู้ใช้' : 'เพิ่มผู้ใช้'} onClose={onClose} width="620px">
      <div className="grid-2">
        <Field label="เลขบัตรประชาชน 13 หลัก" required>
          <input value={v.id13} disabled={!!u} maxLength={13} className={idBad ? 'invalid' : ''} onChange={(e) => setV({ ...v, id13: e.target.value.replace(/\D/g, '') })} />
          {idBad && <span className="field-hint err">เลขบัตรไม่ถูกต้อง</span>}
        </Field>
        <Field label="เบอร์โทร (ใช้เข้าสู่ระบบ)" required><input inputMode="tel" value={v.phone} onChange={(e) => setV({ ...v, phone: e.target.value.replace(/\D/g, '').slice(0, 10) })} /></Field>
        <Field label="ชื่อ (ไม่มีคำนำหน้า)" required><input value={v.first_name} onChange={(e) => setV({ ...v, first_name: e.target.value })} /></Field>
        <Field label="นามสกุล" required><input value={v.last_name} onChange={(e) => setV({ ...v, last_name: e.target.value })} /></Field>
        <Field label="หน่วยงาน">
          <select value={v.department_id || ''} onChange={(e) => setV({ ...v, department_id: e.target.value })}>
            <option value="">—</option>{depts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </Field>
      </div>
      <Field label="สิทธิ์ในระบบ" hint="ผู้ใช้ทุกคนยื่นคำขอได้อยู่แล้ว · หัวหน้าหน่วยงานกำหนดที่แท็บหน่วยงาน">
        <div className="chips">
          {Object.entries(ROLES).map(([k, l]) => (
            <label key={k} className={`chip ${v.roles.includes(k) ? 'on' : ''}`}><input type="checkbox" checked={v.roles.includes(k)} onChange={() => toggle(k)} />{l}</label>
          ))}
        </div>
      </Field>
      <label className="check"><input type="checkbox" checked={v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> เปิดใช้งาน</label>
      <ErrorBox error={error} />
      <div className="form-actions"><button className="btn btn-ghost" onClick={onClose}>ยกเลิก</button><button className="btn btn-primary" onClick={save}>บันทึก</button></div>
    </Modal>
  );
}

function DeptEditor({ d, users, onClose, onSaved }) {
  const [v, setV] = useState(d || { name: '', head_id13: '', active: true });
  const [error, setError] = useState('');
  const save = async () => {
    setError('');
    try { await api.post('/api/departments', { ...v, active: !!v.active }); onSaved(); } catch (e) { setError(e.message); }
  };
  return (
    <Modal title={d ? 'แก้ไขหน่วยงาน' : 'เพิ่มหน่วยงาน'} onClose={onClose} width="520px">
      <Field label="ชื่อหน่วยงาน" required><input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></Field>
      <Field label="หัวหน้าหน่วยงาน (ผู้รับรองคำขอ)" hint="ต้องเป็นผู้ใช้ที่อยู่ในระบบแล้ว ถ้าไม่กำหนด ผู้ดูแลระบบจะเป็นผู้รับรองแทน">
        <select value={v.head_id13 || ''} onChange={(e) => setV({ ...v, head_id13: e.target.value })}>
          <option value="">— ไม่กำหนด —</option>
          {users.filter((u) => u.active).map((u) => <option key={u.id13} value={u.id13}>{u.name} ({u.department_name || '–'})</option>)}
        </select>
      </Field>
      <label className="check"><input type="checkbox" checked={!!v.active} onChange={(e) => setV({ ...v, active: e.target.checked })} /> เปิดใช้งาน</label>
      <ErrorBox error={error} />
      <div className="form-actions"><button className="btn btn-ghost" onClick={onClose}>ยกเลิก</button><button className="btn btn-primary" onClick={save}>บันทึก</button></div>
    </Modal>
  );
}

export default function Settings() {
  const [tab, setTab] = useState('users');
  const users = useAsync(() => api.get('/api/users'), []);
  const depts = useAsync(() => api.get('/api/departments?all=1'), []);
  const [editU, setEditU] = useState(null);
  const [editD, setEditD] = useState(null);
  const [q, setQ] = useState('');
  const [roleF, setRoleF] = useState('');
  const reloadAll = () => { users.reload(); depts.reload(); };

  if ((users.loading && !users.data) || (depts.loading && !depts.data)) return <Loading />;
  const shownUsers = users.data.filter((u) => (!q || u.name.includes(q) || u.id13.includes(q) || (u.phone || '').includes(q)) && (!roleF || u.roles.includes(roleF)));

  return (
    <div className="page">
      <div className="page-head"><div><h1>ตั้งค่าระบบ</h1><p className="muted">กำหนดผู้ดูแลระบบ กรรมการ IT คัดกรอง นักพัฒนา และหัวหน้าหน่วยงาน · ผู้ใช้เข้าสู่ระบบด้วยเบอร์โทร + เลข 4 หลักท้ายบัตรประชาชน (รองรับการเชื่อม SSO ภายหลัง)</p></div></div>
      <div className="tabs">
        <a className={tab === 'users' ? 'on' : ''} onClick={() => setTab('users')}>ผู้ใช้และสิทธิ์ ({users.data.length})</a>
        <a className={tab === 'depts' ? 'on' : ''} onClick={() => setTab('depts')}>หน่วยงานและหัวหน้า ({depts.data.length})</a>
      </div>
      <ErrorBox error={users.error || depts.error} />

      {tab === 'users' && (
        <>
          <div className="filters">
            <input placeholder="ค้นหาชื่อ / เลขบัตร / เบอร์โทร" value={q} onChange={(e) => setQ(e.target.value)} />
            <select value={roleF} onChange={(e) => setRoleF(e.target.value)}>
              <option value="">ทุกสิทธิ์</option>{Object.entries(ROLES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </select>
            <button className="btn btn-primary" onClick={() => setEditU({})}>+ เพิ่มผู้ใช้</button>
          </div>
          <div className="card table-card">
            <table className="tbl tbl-hover">
              <thead><tr><th>ชื่อ-สกุล</th><th>เลขบัตร</th><th>เบอร์โทร</th><th>หน่วยงาน</th><th>สิทธิ์</th><th>สถานะ</th></tr></thead>
              <tbody>{shownUsers.map((u) => (
                <tr key={u.id13} onClick={() => setEditU(u)}>
                  <td><b>{u.name}</b></td>
                  <td className="mono">{u.id13.replace(/^(\d)(\d{4})(\d{5})(\d{2})(\d)$/, '$1-$2-$3-$4-$5')}</td>
                  <td className="mono">{u.phone || <span className="danger-text">ยังไม่มี · เข้าระบบไม่ได้</span>}</td>
                  <td>{u.department_name || '–'}</td>
                  <td>{u.roles.length ? u.roles.map((r) => <span key={r} className={`role role-${r}`}>{ROLES[r]}</span>) : <span className="muted small">ผู้ขอทั่วไป</span>}</td>
                  <td>{u.active ? 'ใช้งาน' : <span className="muted">ระงับ</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'depts' && (
        <>
          <div className="filters"><span className="grow" /><button className="btn btn-primary" onClick={() => setEditD({})}>+ เพิ่มหน่วยงาน</button></div>
          <div className="card table-card">
            <table className="tbl tbl-hover">
              <thead><tr><th>หน่วยงาน</th><th>หัวหน้าหน่วยงาน (ผู้รับรอง)</th><th>สถานะ</th></tr></thead>
              <tbody>{depts.data.map((d) => (
                <tr key={d.id} onClick={() => setEditD(d)}>
                  <td><b>{d.name}</b></td><td>{d.head_name || <span className="muted">ไม่กำหนด · ผู้ดูแลระบบรับรองแทน</span>}</td>
                  <td>{d.active ? 'ใช้งาน' : <span className="muted">ปิด</span>}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}

      {editU && <UserEditor u={editU.id13 ? editU : null} depts={depts.data.filter((d) => d.active)} onClose={() => setEditU(null)} onSaved={() => { setEditU(null); reloadAll(); }} />}
      {editD && <DeptEditor d={editD.id ? editD : null} users={users.data} onClose={() => setEditD(null)} onSaved={() => { setEditD(null); reloadAll(); }} />}
    </div>
  );
}

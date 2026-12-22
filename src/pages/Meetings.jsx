import React, { useState } from 'react';
import { api, thDate, today } from '../api.js';
import { go } from '../App.jsx';
import { Loading, ErrorBox, Empty, Modal, Field, useAsync } from '../components.jsx';

export function MeetingEditor({ m, onClose, onSaved }) {
  const [v, setV] = useState(m || { title: '', meeting_date: today(), location: '', attendees: '', notes: '', auto_agenda: true });
  const [error, setError] = useState('');
  const set = (k) => (e) => setV({ ...v, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const save = async () => {
    setError('');
    try { const r = await api.post('/api/meetings', v); onSaved(r.id); } catch (e) { setError(e.message); }
  };
  return (
    <Modal title={m ? 'แก้ไขข้อมูลการประชุม' : 'สร้างการประชุมกรรมการ'} onClose={onClose} width="640px">
      <Field label="ชื่อการประชุม" required><input value={v.title} onChange={set('title')} placeholder="เช่น ประชุมคณะกรรมการพิจารณาการพัฒนาโปรแกรม ครั้งที่ 1/2570" /></Field>
      <div className="grid-2">
        <Field label="วันที่ประชุม" required><input type="date" value={v.meeting_date} onChange={set('meeting_date')} /></Field>
        <Field label="สถานที่"><input value={v.location || ''} onChange={set('location')} /></Field>
      </div>
      <Field label="ผู้เข้าประชุม" hint="หนึ่งชื่อต่อบรรทัด"><textarea rows={4} value={v.attendees || ''} onChange={set('attendees')} /></Field>
      <Field label="บันทึกการประชุม / เรื่องอื่น ๆ"><textarea rows={3} value={v.notes || ''} onChange={set('notes')} /></Field>
      {m && (
        <Field label="สถานะการประชุม">
          <select value={v.status} onChange={set('status')}><option value="open">เปิด (กำลังพิจารณา)</option><option value="closed">ปิดการประชุมแล้ว</option></select>
        </Field>
      )}
      {!m && <label className="check"><input type="checkbox" checked={v.auto_agenda} onChange={set('auto_agenda')} /> ดึงคำขอที่ "รอกรรมการพิจารณา" ทั้งหมดเข้าวาระอัตโนมัติ (เรียงตามคะแนน)</label>}
      <ErrorBox error={error} />
      <div className="form-actions"><button className="btn btn-ghost" onClick={onClose}>ยกเลิก</button><button className="btn btn-primary" onClick={save}>บันทึก</button></div>
    </Modal>
  );
}

export default function Meetings() {
  const { data, loading, error } = useAsync(() => api.get('/api/meetings'), []);
  const [open, setOpen] = useState(false);
  return (
    <div className="page">
      <div className="page-head">
        <div><h1>การประชุมคณะกรรมการ</h1><p className="muted">จัดวาระ พิจารณาคำขอ และพิมพ์รายงานการประชุม</p></div>
        <button className="btn btn-primary" onClick={() => setOpen(true)}>+ สร้างการประชุม</button>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : data.length === 0 ? <Empty>ยังไม่มีการประชุม</Empty> : (
        <div className="card table-card">
          <table className="tbl tbl-hover">
            <thead><tr><th>วันที่</th><th>การประชุม</th><th>สถานที่</th><th className="num">วาระ</th><th>สถานะ</th></tr></thead>
            <tbody>{data.map((m) => (
              <tr key={m.id} onClick={() => go(`/meetings/${m.id}`)}>
                <td>{thDate(m.meeting_date)}</td><td><b>{m.title}</b></td><td>{m.location || '–'}</td><td className="num">{m.item_count}</td>
                <td>{m.status === 'open' ? <span className="badge" style={{ '--c': '#1d4ed8' }}>เปิด</span> : <span className="badge" style={{ '--c': '#6b7280' }}>ปิดแล้ว</span>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {open && <MeetingEditor onClose={() => setOpen(false)} onSaved={(id) => go(`/meetings/${id}`)} />}
    </div>
  );
}

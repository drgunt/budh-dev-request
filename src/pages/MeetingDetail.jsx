import React, { useState } from 'react';
import { api, thDate, fmtNum } from '../api.js';
import { useAuth, can } from '../App.jsx';
import { Loading, ErrorBox, Modal, StatusBadge, UrgencyBadge, useAsync, Empty } from '../components.jsx';
import { REQ_TYPES, URGENCY_REASONS, COMMITTEE_DECISIONS, SIZES } from '../shared/constants.js';
import { DecideForm, ScoreEditor } from './ActionForms.jsx';
import { MeetingEditor } from './Meetings.jsx';

export default function MeetingDetail({ id }) {
  const { user } = useAuth();
  const { data: m, loading, error, reload } = useAsync(() => api.get(`/api/meetings/${id}`), [id]);
  const [deciding, setDeciding] = useState(null);
  const openDecide = async (it) => setDeciding(await api.get(`/api/requests/${it.id}`));
  const [editing, setEditing] = useState(false);
  const [adding, setAdding] = useState(null);
  const [msg, setMsg] = useState('');
  const isCom = can(user, 'committee');

  if (loading && !m) return <Loading />;
  if (error) return <div className="page"><ErrorBox error={error} /></div>;

  const openAdd = async () => {
    const list = await api.get('/api/requests?status=pending_committee&sort=score');
    setAdding(list.filter((r) => !m.items.some((i) => i.id === r.id)));
  };
  const addItem = async (rid) => { await api.post(`/api/meetings/${id}/items`, { request_ids: [rid] }); setAdding(adding.filter((r) => r.id !== rid)); reload(); };
  const removeItem = async (rid) => {
    if (!window.confirm('นำคำขอนี้ออกจากวาระ?')) return;
    try { await api.del(`/api/meetings/${id}/items/${rid}`); reload(); } catch (e) { setMsg(e.message); }
  };
  const decided = m.items.filter((i) => i.decision).length;

  return (
    <div className="page meeting-page">
      <div className="page-head no-print">
        <div>
          <div className="crumbs"><a href="#/meetings">การประชุมคณะกรรมการ</a> › {thDate(m.meeting_date)}</div>
          <h1>{m.title}</h1>
          <p className="muted">{thDate(m.meeting_date)}{m.location ? ` · ${m.location}` : ''} · พิจารณาแล้ว {decided}/{m.items.length} วาระ</p>
        </div>
        <div className="btn-row">
          {isCom && <button className="btn btn-ghost" onClick={() => setEditing(true)}>แก้ไขข้อมูลการประชุม</button>}
          {isCom && m.status === 'open' && <button className="btn btn-ghost" onClick={openAdd}>+ เพิ่มวาระ</button>}
          <button className="btn btn-primary" onClick={() => window.print()}>🖨 พิมพ์ / บันทึก PDF</button>
        </div>
      </div>

      <div className="print-only print-head">
        <h2>รายงานการประชุม</h2>
        <h3>{m.title}</h3>
        <p>วันที่ {thDate(m.meeting_date)}{m.location ? ` ณ ${m.location}` : ''}</p>
        <p>กลุ่มงานสุขภาพดิจิทัล โรงพยาบาลพุทธชินราช พิษณุโลก</p>
      </div>

      <ErrorBox error={msg} />

      {m.attendees && (
        <section className="card"><h2>ผู้เข้าประชุม</h2><ol className="attendees">{m.attendees.split('\n').filter(Boolean).map((a, i) => <li key={i}>{a}</li>)}</ol></section>
      )}

      <section className="card">
        <h2>วาระการพิจารณาคำขอพัฒนาโปรแกรม</h2>
        {m.items.length === 0 ? <Empty>ยังไม่มีวาระ</Empty> : (
          <ol className="agenda">
            {m.items.map((it, idx) => (
              <li key={it.id} className="agenda-item">
                <div className="agenda-head">
                  <span className="agenda-no">{idx + 1}</span>
                  <div className="grow">
                    <a href={`#/requests/${it.id}`} className="agenda-title">{it.code} · {it.title}</a>
                    <div className="small muted">{REQ_TYPES[it.req_type]} · {it.department_name} · {it.requester_name}</div>
                  </div>
                  <div className="agenda-tags no-print"><UrgencyBadge level={it.urgency_level} /><StatusBadge status={it.status} /></div>
                </div>
                <div className="agenda-facts">
                  <span>คะแนน <b>{it.score}</b>{!it.score_by_committee && <small className="muted"> (อัตโนมัติ)</small>}</span>
                  <span>เร่งด่วน: {URGENCY_REASONS[it.urgency_reason]?.label}</span>
                  <span>ลดภาระงาน <b>{fmtNum(it.man_hours_month, 1)}</b> ชม./เดือน</span>
                  {(it.license_cost_year > 0 || it.purchase_cost > 0) && <span>ลดค่าใช้จ่าย {fmtNum(it.license_cost_year)} บ./ปี · {fmtNum(it.purchase_cost)} บ.</span>}
                </div>
                <p className="small agenda-reason"><b>เหตุผล:</b> {it.reason}</p>
                {(it.strategy_code || it.strategy_name || it.strategy_sub) && (
                  <p className="small"><b>ยุทธศาสตร์:</b> {[it.strategy_code, it.strategy_name].filter(Boolean).join(' ')}{it.strategy_sub ? ` › ${it.strategy_sub}` : ''}</p>
                )}
                {(it.screen_note || it.existing_system) && <p className="small muted"><b>IT คัดกรอง:</b> {it.screen_note}{it.existing_system ? ` · ระบบเดิม: ${it.existing_system}` : ''}</p>}
                {it.decision ? (
                  <div className={`decision decision-${it.decision.data.decision}`}>
                    <b>มติ: {COMMITTEE_DECISIONS[it.decision.data.decision]}</b>
                    {it.decision.data.decision?.startsWith('approve') && (
                      <span> · ขนาด {SIZES[it.decision.data.size]?.split(' ')[0] || '–'} · {it.decision.data.est_days || '–'} วัน · P4P {it.decision.data.p4p_points ?? '–'}
                        {it.dev_names && ` · Dev: ${it.dev_names}`}{it.decision.data.due_date && ` · กำหนดเสร็จ ${thDate(it.decision.data.due_date)}`}</span>
                    )}
                    {it.decision.note && <div>{it.decision.note}</div>}
                  </div>
                ) : (
                  <div className="btn-row no-print">
                    {it.can_decide && <button className="btn btn-primary btn-sm" onClick={() => openDecide(it)}>พิจารณา</button>}
                    {isCom && m.status === 'open' && <button className="btn btn-ghost btn-sm" onClick={() => removeItem(it.id)}>นำออกจากวาระ</button>}
                    {!it.can_decide && it.status !== 'pending_committee' && <span className="muted small">สถานะปัจจุบัน: <StatusBadge status={it.status} /> (พิจารณานอกการประชุมนี้)</span>}
                  </div>
                )}
              </li>
            ))}
          </ol>
        )}
      </section>

      {m.notes && <section className="card"><h2>บันทึกการประชุม / เรื่องอื่น ๆ</h2><p className="pre">{m.notes}</p></section>}

      <div className="print-only print-sign">
        <div>ลงชื่อ ............................................ ผู้จดรายงานการประชุม</div>
        <div>ลงชื่อ ............................................ ประธานกรรมการ</div>
      </div>

      {deciding && (
        <Modal title={`พิจารณา ${deciding.code} · ${deciding.title}`} onClose={() => setDeciding(null)} width="760px">
          <h4 style={{ marginTop: 0 }}>1. คะแนนความสำคัญ</h4>
          <ScoreEditor r={deciding} meetingId={m.id} onDone={reload} compact />
          <h4>2. ผลการพิจารณา</h4>
          <DecideForm r={deciding} meetingId={m.id} onDone={() => { setDeciding(null); reload(); }} />
        </Modal>
      )}
      {editing && <MeetingEditor m={m} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); reload(); }} />}
      {adding && (
        <Modal title="เพิ่มวาระจากคำขอที่รอกรรมการพิจารณา" onClose={() => setAdding(null)} width="760px">
          {adding.length === 0 ? <Empty>ไม่มีคำขอที่รอพิจารณาเพิ่มเติม</Empty> : (
            <table className="tbl">
              <tbody>{adding.map((r) => (
                <tr key={r.id}><td className="mono">{r.code}</td><td>{r.title}<div className="small muted">{r.department_name}</div></td><td className="num">{r.score}</td>
                  <td><button className="btn btn-ghost btn-sm" onClick={() => addItem(r.id)}>+ เพิ่ม</button></td></tr>
              ))}</tbody>
            </table>
          )}
        </Modal>
      )}
    </div>
  );
}

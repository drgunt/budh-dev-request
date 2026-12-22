import React, { useEffect, useState } from 'react';
import { api, today, thDate } from '../api.js';
import { Field, ErrorBox } from '../components.jsx';
import { COMMITTEE_DECISIONS, SIZES, SCORE_MAX, SCORE_LABELS, SCORE_HINTS } from '../shared/constants.js';

function useAction(id, onDone) {
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const send = async (body) => {
    setError(''); setBusy(true);
    try { await api.post(`/api/requests/${id}/action`, body); onDone(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return { error, busy, send };
}

// ส่วนกำหนด Dev / ระยะเวลา / P4P ใช้ทั้งตอนกรรมการอนุมัติและมอบหมายภายหลัง
function AssignFields({ v, set, required }) {
  const [devs, setDevs] = useState([]);
  useEffect(() => { api.get('/api/devs').then(setDevs).catch(() => {}); }, []);
  const toggle = (id) => set({ ...v, devs: v.devs.includes(id) ? v.devs.filter((x) => x !== id) : [...v.devs, id] });
  const autoDue = (start, days) => {
    if (!start || !days) return v.due_date;
    const d = new Date(start); d.setDate(d.getDate() + Number(days));
    return d.toISOString().slice(0, 10);
  };
  return (
    <>
      <div className="grid-3">
        <Field label="ขนาดงาน">
          <select value={v.size} onChange={(e) => set({ ...v, size: e.target.value })}>
            <option value="">—</option>
            {Object.entries(SIZES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="ระยะเวลาพัฒนา (วัน)">
          <input type="number" min="1" value={v.est_days}
            onChange={(e) => set({ ...v, est_days: e.target.value, due_date: autoDue(v.start_date, e.target.value) })} />
        </Field>
        <Field label="ค่าแต้ม P4P" hint="เกณฑ์การคิดแต้มจะกำหนดภายหลัง">
          <input type="number" min="0" step="0.5" value={v.p4p_points} onChange={(e) => set({ ...v, p4p_points: e.target.value })} />
        </Field>
      </div>
      <Field label="ผู้พัฒนา (Dev)" required={required}>
        {devs.length === 0 ? <span className="muted small">ยังไม่มีผู้ใช้ที่มีสิทธิ์ Dev — ไปเพิ่มที่หน้าตั้งค่า</span> : (
          <div className="chips">
            {devs.map((d) => (
              <label key={d.id13} className={`chip ${v.devs.includes(d.id13) ? 'on' : ''}`}>
                <input type="checkbox" checked={v.devs.includes(d.id13)} onChange={() => toggle(d.id13)} />{d.name}
              </label>
            ))}
          </div>
        )}
      </Field>
      <div className="grid-2">
        <Field label="วันเริ่มพัฒนา">
          <input type="date" value={v.start_date} onChange={(e) => set({ ...v, start_date: e.target.value, due_date: autoDue(e.target.value, v.est_days) })} />
        </Field>
        <Field label="กำหนดเสร็จ" required={required}>
          <input type="date" value={v.due_date} onChange={(e) => set({ ...v, due_date: e.target.value })} />
        </Field>
      </div>
    </>
  );
}

const initAssign = (r) => ({
  size: r.size || '', est_days: r.est_days || '', p4p_points: r.p4p_points ?? '',
  devs: (r.devs || []).map((d) => d.id13), start_date: r.start_date || today(), due_date: r.due_date || '',
});

export function DecideForm({ r, meetingId, onDone }) {
  const [v, setV] = useState({ decision: '', note: '', ...initAssign(r) });
  const { error, busy, send } = useAction(r.id, onDone);
  const approve = v.decision.startsWith('approve');
  return (
    <div className="action-form">
      <Field label="ผลการพิจารณา" required>
        <div className="chips">
          {Object.entries(COMMITTEE_DECISIONS).map(([k, l]) => (
            <label key={k} className={`chip chip-${k} ${v.decision === k ? 'on' : ''}`}>
              <input type="radio" name={`dec${r.id}`} checked={v.decision === k} onChange={() => setV({ ...v, decision: k })} />{l}
            </label>
          ))}
        </div>
      </Field>
      {approve && <AssignFields v={v} set={setV} required={v.decision === 'approve_now'} />}
      {v.decision === 'approve_queue' && <p className="muted small">รอคิว: กำหนด Dev และวันเสร็จภายหลังได้ (สถานะจะเป็น "อนุมัติ · รอคิวพัฒนา")</p>}
      <Field label={v.decision === 'return' || v.decision === 'reject' ? 'เหตุผล / สิ่งที่ต้องแก้ไข' : 'มติ / หมายเหตุ'} required={v.decision === 'return' || v.decision === 'reject'}>
        <textarea rows={2} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} />
      </Field>
      <ErrorBox error={error} />
      <button className="btn btn-primary" disabled={busy || !v.decision} onClick={() => send({ action: 'decide', ...v, meeting_id: meetingId })}>
        บันทึกผลการพิจารณา
      </button>
    </div>
  );
}

export function AssignForm({ r, onDone }) {
  const [v, setV] = useState({ note: '', ...initAssign(r) });
  const { error, busy, send } = useAction(r.id, onDone);
  return (
    <div className="action-form">
      <AssignFields v={v} set={setV} required />
      <Field label="หมายเหตุ"><input value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
      <ErrorBox error={error} />
      <button className="btn btn-primary" disabled={busy} onClick={() => send({ action: 'assign', ...v })}>
        {r.status === 'queued' ? 'มอบหมายและเริ่มพัฒนา' : 'บันทึกการมอบหมาย'}
      </button>
    </div>
  );
}

// ฟอร์มที่มีปุ่มหลายทาง + หมายเหตุ (หัวหน้ารับรอง / IT คัดกรอง / UAT)
export function ChoiceForm({ r, onDone, choices, extra, noteLabel = 'หมายเหตุ' }) {
  const [note, setNote] = useState('');
  const [ex, setEx] = useState('');
  const { error, busy, send } = useAction(r.id, onDone);
  return (
    <div className="action-form">
      {extra && <Field label={extra.label} hint={extra.hint}><input value={ex} onChange={(e) => setEx(e.target.value)} /></Field>}
      <Field label={noteLabel}><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <ErrorBox error={error} />
      <div className="btn-row">
        {choices.map((c) => (
          <button key={c.action} className={`btn ${c.cls || 'btn-ghost'}`} disabled={busy}
            onClick={() => {
              if (c.confirm && !window.confirm(c.confirm)) return;
              send({ action: c.action, note, ...(extra ? { [extra.key]: ex } : {}) });
            }}>{c.label}</button>
        ))}
      </div>
    </div>
  );
}

export function ProgressForm({ r, onDone }) {
  const [p, setP] = useState(r.progress || 0);
  const [note, setNote] = useState('');
  const { error, busy, send } = useAction(r.id, onDone);
  return (
    <div className="action-form">
      <Field label={`ความคืบหน้า ${p}%`}>
        <input type="range" min="0" max="100" step="5" value={p} onChange={(e) => setP(Number(e.target.value))} />
      </Field>
      <Field label="บันทึกความคืบหน้า"><textarea rows={2} value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      <ErrorBox error={error} />
      <div className="btn-row">
        <button className="btn btn-ghost" disabled={busy} onClick={() => send({ action: 'progress', progress: p, note })}>บันทึกความคืบหน้า</button>
        <button className="btn btn-primary" disabled={busy}
          onClick={() => window.confirm('ยืนยันว่าพัฒนาเสร็จแล้ว และส่งให้ผู้ขอทดสอบ?') && send({ action: 'submit_uat', note })}>
          พัฒนาเสร็จ · ส่งผู้ขอทดสอบ (UAT)
        </button>
      </div>
    </div>
  );
}

export function ChangeDueForm({ r, onDone }) {
  const [due, setDue] = useState(r.due_date || '');
  const [note, setNote] = useState('');
  const { error, busy, send } = useAction(r.id, onDone);
  return (
    <div className="action-form">
      <div className="grid-2">
        <Field label="กำหนดเสร็จใหม่" required><input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></Field>
        <Field label="เหตุผล" required><input value={note} onChange={(e) => setNote(e.target.value)} /></Field>
      </div>
      <ErrorBox error={error} />
      <button className="btn btn-ghost" disabled={busy} onClick={() => send({ action: 'change_due', due_date: due, note })}>บันทึกกำหนดเสร็จใหม่</button>
    </div>
  );
}

export function EvaluateForm({ r, onDone }) {
  const [v, setV] = useState({ actual_man_hours: r.man_hours_month || '', satisfaction: 0, note: '' });
  const { error, busy, send } = useAction(r.id, onDone);
  return (
    <div className="action-form">
      <p className="muted small">กรอกหลังใช้งานจริงประมาณ 1–3 เดือน เพื่อวัดผลว่าลดภาระงานได้จริงเท่าไร</p>
      <div className="grid-2">
        <Field label="ลดภาระงานได้จริง (man-hours / เดือน)" hint={`ตอนยื่นคำขอประมาณไว้ ${r.man_hours_month || 0} ชม./เดือน`}>
          <input type="number" min="0" step="0.5" value={v.actual_man_hours} onChange={(e) => setV({ ...v, actual_man_hours: e.target.value })} />
        </Field>
        <Field label="ความพึงพอใจ" required>
          <div className="stars">
            {[1, 2, 3, 4, 5].map((n) => (
              <button type="button" key={n} className={n <= v.satisfaction ? 'on' : ''} onClick={() => setV({ ...v, satisfaction: n })}>★</button>
            ))}
          </div>
        </Field>
      </div>
      <Field label="ความคิดเห็น"><textarea rows={2} value={v.note} onChange={(e) => setV({ ...v, note: e.target.value })} /></Field>
      <ErrorBox error={error} />
      <button className="btn btn-primary" disabled={busy} onClick={() => send({ action: 'evaluate', ...v })}>บันทึกผลและปิดงาน</button>
    </div>
  );
}

// กรรมการให้คะแนนความสำคัญ: ค่าเริ่มต้นมาจากการคำนวณอัตโนมัติ กรอกเกินคะแนนเต็มได้
export function ScoreEditor({ r, meetingId, onDone, compact }) {
  const auto = r.score_detail?.parts || {};
  const start = r.committee_score || Object.fromEntries(Object.keys(SCORE_MAX).map((k) => [k, Math.round((auto[k] || 0) * 10) / 10]));
  const [parts, setParts] = useState(Object.fromEntries(Object.entries(start).map(([k, v]) => [k, String(v)])));
  const [note, setNote] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const editable = r.actions?.includes('score');
  const total = Math.round(Object.values(parts).reduce((a, v) => a + (Number(v) || 0), 0) * 10) / 10;
  const send = async (body) => {
    setError(''); setBusy(true); setSaved(false);
    try { await api.post(`/api/requests/${r.id}/action`, { action: 'score', meeting_id: meetingId, ...body }); setSaved(true); onDone && onDone(); }
    catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  return (
    <div className={`score-editor ${compact ? 'compact' : ''}`}>
      <div className="score-big">{total}<small>/100</small></div>
      <p className="small muted score-src">
        {r.committee_score ? <>คะแนนที่กรรมการกำหนด · {r.scored_by} · {thDate(r.scored_at, true)}</> : <>ยังไม่ได้ให้คะแนน · แสดงค่าที่ระบบคำนวณให้</>}
      </p>
      <table className="score-table">
        <thead><tr><th>ด้าน</th><th className="num">ระบบแนะนำ</th><th className="num">คะแนน</th></tr></thead>
        <tbody>
          {Object.keys(SCORE_MAX).map((k) => {
            const over = Number(parts[k]) > SCORE_MAX[k];
            return (
              <tr key={k}>
                <td>{SCORE_LABELS[k]} <small className="muted">(เต็ม {SCORE_MAX[k]})</small><div className="small muted">{SCORE_HINTS[k]}</div></td>
                <td className="num muted">{Math.round((auto[k] || 0) * 10) / 10}</td>
                <td className="num">
                  {editable ? (
                    <input type="number" min="0" step="0.5" value={parts[k]} className={over ? 'over' : ''}
                      onChange={(e) => { setParts({ ...parts, [k]: e.target.value }); setSaved(false); }} />
                  ) : <b>{parts[k]}</b>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {Object.keys(SCORE_MAX).some((k) => Number(parts[k]) > SCORE_MAX[k]) && <p className="small over-note">มีด้านที่ให้เกินคะแนนเต็ม (กรอกเกินได้)</p>}
      {editable && (
        <>
          <input className="mt" placeholder="เหตุผลประกอบ (ถ้ามี)" value={note} onChange={(e) => setNote(e.target.value)} />
          <ErrorBox error={error} />
          <div className="btn-row mt">
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={() => send({ parts, note })}>บันทึกคะแนน</button>
            {r.committee_score && <button className="btn btn-ghost btn-sm" disabled={busy}
              onClick={() => window.confirm('ล้างคะแนนกรรมการและกลับไปใช้คะแนนอัตโนมัติ?') && send({ reset: true })}>ใช้ค่าอัตโนมัติ</button>}
            {saved && <span className="small saved">✓ บันทึกแล้ว</span>}
          </div>
        </>
      )}
    </div>
  );
}

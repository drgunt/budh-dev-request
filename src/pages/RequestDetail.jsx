import React, { useState } from 'react';
import { api, thDate, fmtNum } from '../api.js';
import { useAuth, go } from '../App.jsx';
import { StatusBadge, UrgencyBadge, Stepper, Loading, ErrorBox, Modal, useAsync, FileUploader, AttachmentThumb } from '../components.jsx';
import { REQ_TYPES, URGENCY_REASONS, STATUS, SIZES, SCORE_LABELS, COMMITTEE_DECISIONS, PAGE_LEVELS, PDPA_DOCS, BENEFIT_NOTE, orderPages } from '../shared/constants.js';
import { DecideForm, AssignForm, ChoiceForm, ProgressForm, ChangeDueForm, EvaluateForm, ScoreEditor } from './ActionForms.jsx';

const ACTION_LABELS = {
  submit: 'ยื่นคำขอ', edit: 'แก้ไขคำขอ', attach: 'ไฟล์แนบ', head_approve: 'หัวหน้าหน่วยงานรับรอง', head_return: 'หัวหน้าส่งกลับแก้ไข',
  head_reject: 'หัวหน้าไม่รับรอง', screen_pass: 'IT คัดกรองผ่าน', screen_return: 'IT ส่งกลับแก้ไข', screen_reject: 'IT ไม่ผ่านการคัดกรอง',
  decide: 'กรรมการพิจารณา', assign: 'มอบหมายผู้พัฒนา', change_due: 'เปลี่ยนกำหนดเสร็จ', progress: 'อัปเดตความคืบหน้า',
  submit_uat: 'ส่งผู้ขอทดสอบ', uat_pass: 'ผู้ขอทดสอบผ่าน', uat_fail: 'ผู้ขอทดสอบไม่ผ่าน', evaluate: 'ประเมินผลหลังใช้งาน',
  resubmit: 'ส่งคำขออีกครั้ง', score: 'กรรมการให้คะแนนความสำคัญ', cancel: 'ยกเลิกคำขอ', comment: 'ความคิดเห็น',
};

function Info({ label, children }) {
  return <div className="info"><span>{label}</span><div>{children || '–'}</div></div>;
}

function LogItem({ l }) {
  const d = l.data || {};
  return (
    <li className={`log log-${l.action}`}>
      <div className="log-head">
        <b>{ACTION_LABELS[l.action] || l.action}</b>
        {l.to_status && l.to_status !== l.from_status && <StatusBadge status={l.to_status} />}
        <small>{l.actor_name} · {thDate(l.created_at, true)}</small>
      </div>
      {l.action === 'decide' && d.decision && <div className="small">มติ: <b>{COMMITTEE_DECISIONS[d.decision]}</b></div>}
      {(l.action === 'decide' || l.action === 'assign') && d.due_date && (
        <div className="small muted">ขนาด {d.size || '–'} · {d.est_days || '–'} วัน · P4P {d.p4p_points ?? '–'} · กำหนดเสร็จ {thDate(d.due_date)}</div>
      )}
      {l.action === 'change_due' && <div className="small muted">{thDate(d.from)} → <b>{thDate(d.to)}</b></div>}
      {l.action === 'score' && (d.reset ? <div className="small muted">กลับไปใช้คะแนนอัตโนมัติ</div> : (
        <div className="small muted">รวม <b>{d.total}</b> · {Object.entries(d.parts || {}).map(([k, v]) => `${SCORE_LABELS[k]} ${v}`).join(' · ')}</div>
      ))}
      {l.action === 'progress' && <div className="small muted">ความคืบหน้า {d.progress}%</div>}
      {l.action === 'evaluate' && <div className="small muted">ลดได้จริง {d.actual_man_hours} ชม./เดือน · พึงพอใจ {'★'.repeat(d.satisfaction)}</div>}
      {l.note && <p>{l.note}</p>}
    </li>
  );
}

export default function RequestDetail({ id }) {
  const { user } = useAuth();
  const { data: r, loading, error, reload } = useAsync(() => api.get(`/api/requests/${id}`), [id]);
  const [view, setView] = useState(null);
  const [comment, setComment] = useState('');
  const [msg, setMsg] = useState('');

  if (loading && !r) return <Loading />;
  if (error) return <div className="page"><ErrorBox error={error} /></div>;

  const has = (a) => r.actions.includes(a);
  const act = async (body, confirmMsg) => {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setMsg('');
    try { await api.post(`/api/requests/${id}/action`, body); reload(); } catch (e) { setMsg(e.message); }
  };
  const cancelReq = () => {
    const note = window.prompt('เหตุผลการยกเลิกคำขอ');
    if (note) act({ action: 'cancel', note });
  };
  const uploadNow = (pageKey) => async (files) => {
    try { await api.post(`/api/requests/${id}/attachments`, { files: files.map(({ kind, name, data }) => ({ kind, name, data, page_key: pageKey })) }); reload(); }
    catch (err) { setMsg(err.message); }
  };
  const delFile = async (a) => {
    if (!window.confirm(`ลบไฟล์ ${a.filename}?`)) return;
    try { await api.del(`/api/attachments/${a.id}`); reload(); } catch (err) { setMsg(err.message); }
  };
  // แสดงไฟล์แต่ละชนิด: ถ้าผู้ขอยังแก้ไขได้ ให้เพิ่ม/ลบได้ตรงนี้
  const pages = orderPages(r.pages);
  const files = (kind, camera, pageKey) => {
    const list = r.attachments.filter((a) => a.kind === kind && (!pageKey || a.page_key === pageKey));
    if (has('attach')) {
      return <FileUploader kind={kind} camera={camera} existing={list} onAdd={uploadNow(pageKey)} onRemoveExisting={delFile} onError={setMsg} onOpen={setView} />;
    }
    return list.length ? <div className="thumbs">{list.map((a) => <AttachmentThumb key={a.id} a={a} onOpen={setView} />)}</div> : <p className="muted">–</p>;
  };
  const ur = URGENCY_REASONS[r.urgency_reason];
  const overdue = r.status === 'in_dev' && r.due_date && r.due_date < new Date().toISOString().slice(0, 10);

  // แผงงานที่ผู้ใช้คนนี้ต้องทำ
  const panels = [];
  if (has('head')) panels.push(['รับรองโดยหัวหน้าหน่วยงาน', <ChoiceForm key="h" r={r} onDone={reload} choices={[
    { action: 'head_approve', label: 'รับรอง · ส่ง IT คัดกรอง', cls: 'btn-primary' },
    { action: 'head_return', label: 'ส่งกลับแก้ไข' },
    { action: 'head_reject', label: 'ไม่รับรอง', cls: 'btn-danger', confirm: 'ยืนยันไม่รับรองคำขอนี้?' },
  ]} />]);
  if (has('screen')) panels.push(['IT คัดกรองเบื้องต้น', <ChoiceForm key="s" r={r} onDone={reload} noteLabel="ผลการคัดกรอง (ความเป็นไปได้ทางเทคนิค, ข้อมูลที่ต้องใช้, PDPA)"
    extra={{ key: 'existing_system', label: 'ระบบเดิมที่ทำได้อยู่แล้ว / ใกล้เคียง (ถ้ามี)', hint: 'เช่น HOSxP มีรายงานนี้แล้วที่เมนู…' }}
    choices={[
      { action: 'screen_pass', label: 'ผ่าน · ส่งกรรมการพิจารณา', cls: 'btn-primary' },
      { action: 'screen_return', label: 'ส่งกลับให้ผู้ขอเพิ่มข้อมูล' },
      { action: 'screen_reject', label: 'ไม่ผ่าน (มีระบบเดิมรองรับ / ทำไม่ได้)', cls: 'btn-danger', confirm: 'ยืนยันไม่ผ่านการคัดกรอง?' },
    ]} />]);
  if (has('decide')) panels.push(['กรรมการพิจารณา', <DecideForm key="d" r={r} onDone={reload} meetingId={r.meetings.find((m) => m.status === 'open')?.id} />]);
  if (has('assign') && r.status === 'queued') panels.push(['มอบหมายผู้พัฒนา (จากคิว)', <AssignForm key="a" r={r} onDone={reload} />]);
  if (has('progress')) panels.push(['การพัฒนา', <ProgressForm key="p" r={r} onDone={reload} />]);
  if (has('uat')) panels.push(['ผู้ขอทดสอบระบบ (UAT)', <ChoiceForm key="u" r={r} onDone={reload} noteLabel="ผลการทดสอบ / สิ่งที่ต้องแก้ไข" choices={[
    { action: 'uat_pass', label: 'ทดสอบผ่าน · ใช้งานจริง', cls: 'btn-primary', confirm: 'ยืนยันว่าทดสอบแล้วใช้งานได้ถูกต้อง?' },
    { action: 'uat_fail', label: 'ยังไม่ผ่าน · ส่งกลับ Dev' },
  ]} />]);
  if (has('evaluate')) panels.push(['ประเมินผลหลังใช้งานจริง', <EvaluateForm key="e" r={r} onDone={reload} />]);
  if (has('resubmit')) panels.push(['คำขอถูกส่งกลับแก้ไข', (
    <div key="rs" className="action-form">
      <p>กรุณาแก้ไขตามความเห็นด้านล่าง แล้วกด "ส่งคำขออีกครั้ง" คำขอจะกลับไปที่ขั้น <b>{STATUS[r.returned_from]?.label || 'หัวหน้าแผนก'}</b></p>
      <div className="btn-row">
        <a className="btn btn-ghost" href={`#/requests/${id}/edit`}>แก้ไขคำขอ</a>
        <button className="btn btn-primary" onClick={() => act({ action: 'resubmit' }, 'ยืนยันส่งคำขออีกครั้ง?')}>ส่งคำขออีกครั้ง</button>
      </div>
    </div>
  )]);

  return (
    <div className="page detail-page">
      <div className="page-head">
        <div>
          <div className="crumbs"><a href="#/requests">รายการคำขอ</a> › {r.code}</div>
          <h1>{r.title}</h1>
          <div className="head-meta">
            <StatusBadge status={r.status} /> <UrgencyBadge level={r.urgency_level} />
            <span className="muted">{REQ_TYPES[r.req_type]} · ยื่นเมื่อ {thDate(r.created_at, true)}</span>
          </div>
        </div>
        <div className="btn-row">
          <a className="btn btn-ghost" href={`#/requests/${id}/print`}>🖨 พิมพ์หนังสือภายใน</a>
          {has('edit') && r.status !== 'returned' && <a className="btn btn-ghost" href={`#/requests/${id}/edit`}>แก้ไข</a>}
          {has('cancel') && <button className="btn btn-ghost danger-text" onClick={cancelReq}>ยกเลิกคำขอ</button>}
        </div>
      </div>

      <div className="card stepper-card"><Stepper status={r.status} /></div>

      <ErrorBox error={msg} />

      {panels.map(([title, node]) => (
        <section key={title} className="card action-card">
          <h2>⚡ {title}</h2>
          {node}
        </section>
      ))}

      <div className="detail-grid">
        <div>
          <section className="card">
            <h2>ข้อมูลคำขอ</h2>
            <div className="info-grid">
              <Info label="ผู้ขอ">{r.requester_name}</Info>
              <Info label="หน่วยงาน">{r.department_name}</Info>
              <Info label="หัวหน้าหน่วยงาน">{r.head?.name || <span className="muted">ยังไม่กำหนด (ผู้ดูแลระบบรับรองแทน)</span>}</Info>
              {r.requester_is_head === 1 && <Info label="สถานะผู้ขอ">เป็นหัวหน้ากลุ่มงาน</Info>}
              {r.project_head_name && <Info label="ชื่อหัวหน้ากลุ่มงาน (ผู้ลงนามอนุมัติ)">{r.project_head_name}{r.project_head_position && ` (${r.project_head_position})`}</Info>}
              <Info label="เบอร์ติดต่อผู้ประสานงาน">{r.phone}</Info>
              <Info label="จำนวนผู้ใช้โดยประมาณ">{r.expected_users ? `${fmtNum(r.expected_users)} คน` : null}</Info>
            </div>
            {r.description && <><h4>สภาพปัญหา / สิ่งที่ต้องการ</h4><p className="pre">{r.description}</p></>}
            <h4>เหตุผลความจำเป็น</h4><p className="pre">{r.reason}</p>
          </section>

          <section className="card">
            <h2>ความสัมพันธ์กับยุทธศาสตร์โรงพยาบาล</h2>
            <div className="info-grid">
              <Info label="รหัสยุทธศาสตร์">{r.strategy_code}</Info>
              <Info label="ชื่อยุทธศาสตร์">{r.strategy_name}</Info>
              <Info label="ยุทธศาสตร์ย่อย">{r.strategy_sub}</Info>
              <Info label="เป้าหมาย หรือ ตัวชี้วัด">{r.strategy_goal && <span className="pre">{r.strategy_goal}</span>}</Info>
            </div>
          </section>

          <section className="card">
            <h2>ความเร่งด่วน</h2>
            <div className="info-grid">
              <Info label="ลักษณะ">{ur?.label} <UrgencyBadge level={r.urgency_level} /></Info>
              <Info label={r.urgency_level === 'normal' ? 'รายละเอียดเพิ่มเติม' : 'หลักฐาน'}><span className="pre">{r.urgency_evidence}</span></Info>
              <Info label="วันที่ต้องการใช้งาน">{r.needed_date && thDate(r.needed_date)}</Info>
              <Info label="ความปลอดภัยผู้ป่วย">{r.patient_safety ? 'เกี่ยวข้อง' : 'ไม่เกี่ยวข้อง'}</Info>
            </div>
            <h4>เอกสาร / รูปถ่ายหลักฐาน</h4>
            {files('evidence', true)}
          </section>

          <section className="card">
            <h2>หน้าจอและข้อมูล</h2>
            {pages.map((p) => (
              <div key={p.key} className={`page-view page-${p.level}`}>
                <h3>{p.no} {p.name} <small className="muted">· {PAGE_LEVELS[p.level]}</small></h3>
                <h4>ลักษณะหน้าจอที่ต้องการ</h4><p className="pre">{p.desc || '–'}</p>
                <h4>ข้อมูลที่นำมาแสดง / ข้อมูลที่ต้องกรอก</h4><p className="pre">{p.data || '–'}</p>
                <h4>ภาพประกอบ</h4>
                {files('image', true, p.key)}
                <h4>ไฟล์ตัวอย่างหน้าจอ (HTML)</h4>
                {files('html', false, p.key)}
              </div>
            ))}
            {!pages.length && (
              <>
                <h4>ลักษณะหน้าจอที่ต้องการ</h4><p className="pre">{r.mockup_desc || '–'}</p>
                <h4>ข้อมูลที่นำมาแสดง / ข้อมูลที่ต้องกรอก</h4><p className="pre">{r.data_desc || '–'}</p>
                <h4>ภาพประกอบ</h4>
                {files('image', true)}
                <h4>ไฟล์ตัวอย่างหน้าจอ (HTML)</h4>
                {files('html', false)}
              </>
            )}
            {r.data_sources.length > 0 && (
              <table className="tbl"><thead><tr><th>ข้อมูล</th><th>มาจากระบบ</th><th>หน้าจอ / เมนูเดิม</th><th>การใช้งาน</th></tr></thead>
                <tbody>{r.data_sources.map((d, i) => <tr key={i}><td>{d.item}</td><td>{d.system}</td><td>{d.screen}</td><td>{d.access}</td></tr>)}</tbody></table>
            )}
            {r.input_fields.length > 0 && (
              <table className="tbl"><thead><tr><th>ชื่อช่อง</th><th>ชนิด</th><th>บังคับ</th><th>หมายเหตุ</th></tr></thead>
                <tbody>{r.input_fields.map((d, i) => <tr key={i}><td>{d.field}</td><td>{d.type}</td><td>{d.required}</td><td>{d.note}</td></tr>)}</tbody></table>
            )}
          </section>

          <section className="card">
            <h2>ข้อมูลส่วนบุคคลของผู้ป่วย (PDPA)</h2>
            {r.has_patient_data
              ? <div className="alert alert-warn small">มีการใช้ หรือแสดง ข้อมูลส่วนบุคคลของผู้ป่วย · ต้องประเมินตาม PDPA</div>
              : <p>ไม่มีการใช้ข้อมูลส่วนบุคคลของผู้ป่วย</p>}
            {Object.entries(PDPA_DOCS).filter(([k]) => r.has_patient_data || r.attachments.some((a) => a.kind === k)).map(([k, label]) => (
              <React.Fragment key={k}><h4>{label}</h4>{files(k, true)}</React.Fragment>
            ))}
          </section>

          <section className="card">
            <h2>Source Code</h2>
            <Info label="URL ของ Git">
              {r.git_url && (/^https?:/.test(r.git_url) ? <a className="break" href={r.git_url} target="_blank" rel="noreferrer">{r.git_url}</a> : <span className="break">{r.git_url}</span>)}
            </Info>
            <h4>ไฟล์ Source Code</h4>
            {files('source', false)}
          </section>

          <section className="card">
            <h2>ประวัติการดำเนินการ</h2>
            <ul className="timeline">{r.logs.map((l) => <LogItem key={l.id} l={l} />)}</ul>
            <div className="comment-box">
              <textarea rows={2} placeholder="พิมพ์ความคิดเห็น / สอบถามเพิ่มเติม" value={comment} onChange={(e) => setComment(e.target.value)} />
              <button className="btn btn-ghost" disabled={!comment.trim()} onClick={async () => { await act({ action: 'comment', note: comment }); setComment(''); }}>ส่งความคิดเห็น</button>
            </div>
          </section>
        </div>

        <aside>
          {r.score_detail && (
            <section className="card score-card">
              <h3>คะแนนความสำคัญ <small className="muted">· เห็นเฉพาะกรรมการ</small></h3>
              <ScoreEditor key={r.scored_at || 'auto'} r={r} onDone={reload} />
            </section>
          )}
          <section className="card">
            <h3>ประโยชน์ที่คาดว่าจะได้รับ</h3>
            <p className="muted small">{BENEFIT_NOTE}</p>
            <Info label="ลดภาระงาน">{fmtNum(r.man_hours_month, 1)} man-hours / เดือน</Info>
            <Info label="ลดค่า license เดิม">{fmtNum(r.license_cost_year)} บาท / ปี</Info>
            <Info label="ลดค่าซื้อโปรแกรมใหม่">{fmtNum(r.purchase_cost)} บาท</Info>
            {r.cost_note && <Info label="รายละเอียด"><span className="pre">{r.cost_note}</span></Info>}
            {r.status === 'closed' && (
              <>
                <hr />
                <Info label="ลดได้จริง (หลังใช้งาน)"><b>{fmtNum(r.actual_man_hours, 1)}</b> man-hours / เดือน</Info>
                <Info label="ความพึงพอใจ">{'★'.repeat(r.satisfaction || 0)}{'☆'.repeat(5 - (r.satisfaction || 0))}</Info>
              </>
            )}
          </section>
          {(r.screen_note || r.existing_system) && (
            <section className="card">
              <h3>ผลการคัดกรองของ IT</h3>
              {r.existing_system && <Info label="ระบบเดิมที่เกี่ยวข้อง">{r.existing_system}</Info>}
              {r.screen_note && <Info label="ความเห็น"><span className="pre">{r.screen_note}</span></Info>}
            </section>
          )}
          {(r.devs.length > 0 || r.due_date || r.p4p_points != null) && (
            <section className="card">
              <h3>การพัฒนา</h3>
              <Info label="ผู้พัฒนา">{r.devs.map((d) => d.name).join(', ')}</Info>
              <Info label="ขนาดงาน">{SIZES[r.size]}</Info>
              <Info label="ระยะเวลาพัฒนา">{r.est_days ? `${r.est_days} วัน` : null}</Info>
              <Info label="วันเริ่ม – กำหนดเสร็จ">{thDate(r.start_date)} – <b className={overdue ? 'danger-text' : ''}>{thDate(r.due_date)}</b>{overdue && ' (เลยกำหนด)'}</Info>
              <Info label="ค่าแต้ม P4P">{r.p4p_points ?? null}</Info>
              {['in_dev', 'uat', 'live', 'closed'].includes(r.status) && (
                <div className="progress"><div style={{ width: `${r.progress}%` }} /><span>{r.progress}%</span></div>
              )}
              {r.live_date && <Info label="วันที่ใช้งานจริง">{thDate(r.live_date)}</Info>}
              {has('change_due') && <details className="mt"><summary>เปลี่ยนกำหนดเสร็จ</summary><ChangeDueForm r={r} onDone={reload} /></details>}
              {has('assign') && r.status === 'in_dev' && <details className="mt"><summary>เปลี่ยนผู้พัฒนา / P4P</summary><AssignForm r={r} onDone={reload} /></details>}
            </section>
          )}
          {r.meetings.length > 0 && (
            <section className="card">
              <h3>วาระการประชุม</h3>
              <ul className="plain">{r.meetings.map((m) => <li key={m.id}><a href={`#/meetings/${m.id}`}>{m.title}</a> <small className="muted">{thDate(m.meeting_date)}</small></li>)}</ul>
            </section>
          )}
        </aside>
      </div>

      {view && (
        <Modal title={view.filename} onClose={() => setView(null)} width="1200px">
          {view.mime?.startsWith('image/')
            ? <img className="img-preview" src={`/api/attachments/${view.id}/view`} alt={view.filename} />
            : view.kind === 'html'
              ? <iframe className="html-preview" title={view.filename} sandbox="allow-scripts allow-forms allow-modals" src={`/api/attachments/${view.id}/view`} />
              : <iframe className="html-preview" title={view.filename} src={`/api/attachments/${view.id}/view`} />}
        </Modal>
      )}
    </div>
  );
}

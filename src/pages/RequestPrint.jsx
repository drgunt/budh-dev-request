import React, { useEffect, useState } from 'react';
import { api, today, fmtNum } from '../api.js';
import { Loading, ErrorBox, Field, useAsync } from '../components.jsx';
import { REQ_TYPES, URGENCY_REASONS, URGENCY_LEVELS, PDPA_DOCS, BENEFIT_NOTE } from '../shared/constants.js';

const MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
const longDate = (s) => {
  const [y, m, d] = String(s || '').slice(0, 10).split('-').map(Number);
  return y ? `${d} ${MONTHS[m - 1]} ${y + 543}` : '';
};
// แปลงเป็นเลขไทย ยกเว้นคำที่มีตัวอักษรอังกฤษปน (URL, รหัส, ชื่อระบบ)
const toThai = (s) => String(s).replace(/[A-Za-z0-9_\-./:@#?=&%]+/g, (w) => (/[A-Za-z]/.test(w) ? w : w.replace(/\d/g, (d) => '๐๑๒๓๔๕๖๗๘๙'[d])));

function Sign({ role, name, position }) {
  return (
    <div className="memo-sign">
      <div>ลงชื่อ<span className="memo-dots" />{role}</div>
      <div>({name || <span className="memo-dots wide" />})</div>
      <div>ตำแหน่ง {position || <span className="memo-dots" />}</div>
      <div>วันที่<span className="memo-dots short" />/<span className="memo-dots short" />/<span className="memo-dots short" /></div>
    </div>
  );
}

// พิมพ์คำขอเป็นหนังสือภายใน (บันทึกข้อความ) · ไม่รวมรายละเอียดหน้าจอ UX/UI
export default function RequestPrint({ id }) {
  const { data: r, loading, error } = useAsync(() => api.get(`/api/requests/${id}`), [id]);
  const [m, setM] = useState({ no: '', date: today(), to: 'หัวหน้ากลุ่มงานสุขภาพดิจิทัล', requesterPos: null, headName: null, headPos: null, thai: true });
  const set = (k) => (e) => setM({ ...m, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  useEffect(() => {
    if (!r) return undefined;
    const old = document.title;
    document.title = `บันทึกข้อความ ${r.code}`; // ใช้เป็นชื่อไฟล์ตอนบันทึก PDF
    return () => { document.title = old; };
  }, [r]);

  if (loading && !r) return <Loading />;
  if (error) return <div className="page"><ErrorBox error={error} /></div>;

  const t = (s) => (m.thai ? toThai(s) : String(s));
  // คำขอเก่าที่ยังไม่มีช่องติ๊ก ให้ดูจากหัวหน้าหน่วยงานในระบบ
  const requesterIsHead = r.requester_is_head == null ? r.head?.id13 === r.requester_id13 && !r.project_head_name : !!r.requester_is_head;
  const requesterPos = m.requesterPos ?? (requesterIsHead ? 'หัวหน้ากลุ่มงาน' : '');
  const headName = m.headName ?? (r.project_head_name || r.head?.name || '');
  const headPos = m.headPos ?? (r.project_head_position || '');
  const filesOf = (kind) => r.attachments.filter((a) => a.kind === kind).map((a) => a.filename);
  const n = (v, unit) => (Number(v) > 0 ? `${fmtNum(v, 1)} ${unit}` : '');

  // [หัวข้อ, [[ชื่อรายการ, ค่า]]] · รายการที่ไม่มีข้อมูลจะไม่พิมพ์
  const sections = [
    ['ข้อมูลผู้ขอ', [
      ['ผู้ขอ', r.requester_name],
      ['หน่วยงาน', r.department_name],
      ['เบอร์ติดต่อผู้ประสานงาน', r.phone],
      ['หัวหน้ากลุ่มงาน', requesterIsHead ? r.requester_name : headName],
    ]],
    ['รายละเอียดคำขอ', [
      ['ประเภทคำขอ', REQ_TYPES[r.req_type]],
      ['สภาพปัญหาปัจจุบัน / สิ่งที่ต้องการให้ระบบทำ', r.description],
      ['เหตุผลความจำเป็น', r.reason],
      ['จำนวนผู้ใช้งานโดยประมาณ', n(r.expected_users, 'คน')],
    ]],
    ['ความสัมพันธ์กับยุทธศาสตร์โรงพยาบาล', [
      ['ยุทธศาสตร์', [r.strategy_code, r.strategy_name].filter(Boolean).join(' ')],
      ['ยุทธศาสตร์ย่อย', r.strategy_sub],
      ['เป้าหมาย หรือตัวชี้วัด', r.strategy_goal],
    ]],
    ['ลักษณะความเร่งด่วน', [
      ['ความเร่งด่วน', `${URGENCY_LEVELS[r.urgency_level]?.label}${r.urgency_level === 'normal' ? '' : ` (${URGENCY_REASONS[r.urgency_reason]?.label})`}`],
      [r.urgency_level === 'normal' ? 'รายละเอียดเพิ่มเติม' : 'หลักฐาน', r.urgency_evidence],
      ['เอกสารหลักฐานที่แนบ', filesOf('evidence').join(', ')],
      ['วันที่ต้องการใช้งาน', longDate(r.needed_date)],
      ['ความปลอดภัยของผู้ป่วย', r.patient_safety ? 'เกี่ยวข้อง' : ''],
    ]],
    ['ข้อมูลส่วนบุคคลของผู้ป่วย', [
      ['การใช้หรือแสดงข้อมูล', r.has_patient_data ? 'มีการใช้ หรือแสดงข้อมูลส่วนบุคคลของผู้ป่วย' : 'ไม่มี'],
      ...(r.has_patient_data ? Object.entries(PDPA_DOCS).map(([k, label]) => [label, filesOf(k).join(', ')]) : []),
    ]],
    ['Source Code', [
      ['URL ของ Git', r.git_url],
      ['ไฟล์ที่แนบในระบบ', filesOf('source').join(', ')],
    ]],
    ['ประโยชน์ที่คาดว่าจะได้รับ', [
      ['ลดภาระงาน', n(r.man_hours_month, 'man-hours ต่อเดือน')],
      ['ลดค่า license โปรแกรมเดิม', n(r.license_cost_year, 'บาทต่อปี')],
      ['ลดค่าซื้อโปรแกรมใหม่', n(r.purchase_cost, 'บาท')],
      ['รายละเอียดค่าใช้จ่าย / ประโยชน์อื่น ๆ', r.cost_note],
    ]],
  ].map(([title, rows]) => [title, rows.filter(([, v]) => v)]).filter(([, rows]) => rows.length);

  return (
    <div className="page memo-page">
      <style>{'@page { size: A4; margin: 1.5cm 2cm 2cm 3cm; }'}</style>
      <div className="no-print">
        <div className="page-head">
          <div>
            <div className="crumbs"><a href={`#/requests/${id}`}>{r.code}</a> › พิมพ์หนังสือภายใน</div>
            <h1>พิมพ์หนังสือภายใน (บันทึกข้อความ)</h1>
            <p className="muted">แก้ช่องด้านล่างได้ก่อนพิมพ์ ค่าที่แก้ใช้กับการพิมพ์ครั้งนี้เท่านั้น</p>
          </div>
          <button className="btn btn-primary" onClick={() => window.print()}>🖨 พิมพ์ / บันทึก PDF</button>
        </div>
        <section className="card">
          <div className="grid-3">
            <Field label="ที่ (เลขที่หนังสือ)" hint="เว้นว่างได้ ถ้าจะเขียนหรือออกเลขภายหลัง"><input value={m.no} onChange={set('no')} /></Field>
            <Field label="วันที่"><input type="date" value={m.date} onChange={set('date')} /></Field>
            <Field label="เรียน"><input value={m.to} onChange={set('to')} /></Field>
            <Field label="ตำแหน่งผู้ขอ"><input value={requesterPos} onChange={set('requesterPos')} /></Field>
            {!requesterIsHead && <Field label="หัวหน้ากลุ่มงานผู้ลงนามอนุมัติ"><input value={headName} onChange={set('headName')} /></Field>}
            {!requesterIsHead && <Field label="ตำแหน่งของหัวหน้ากลุ่มงาน"><input value={headPos} onChange={set('headPos')} /></Field>}
          </div>
          <label className="check"><input type="checkbox" checked={m.thai} onChange={set('thai')} /> ใช้เลขไทย</label>
        </section>
      </div>

      <article className="memo">
        <header className="memo-head">
          <span className="memo-garuda">(ตราครุฑ)</span>
          <h1>บันทึกข้อความ</h1>
        </header>
        <div className="memo-line"><b>ส่วนราชการ</b><span>{t(`${r.department_name || ''} โรงพยาบาลพุทธชินราช พิษณุโลก${r.phone ? ` โทร. ${r.phone}` : ''}`)}</span></div>
        <div className="memo-two">
          <div className="memo-line"><b>ที่</b><span>{t(m.no)}</span></div>
          <div className="memo-line"><b>วันที่</b><span>{t(longDate(m.date))}</span></div>
        </div>
        <div className="memo-line"><b>เรื่อง</b><span>{t(`ขอพัฒนาโปรแกรม ${r.title}`)}</span></div>
        <p className="memo-to"><b>เรียน</b> {t(m.to)}</p>

        <p className="memo-para">{t(`ด้วย ${r.department_name || 'หน่วยงาน'} มีความประสงค์ขอพัฒนาโปรแกรม “${r.title}” ตามคำขอเลขที่ ${r.code} โดยมีรายละเอียดดังต่อไปนี้`)}</p>
        {sections.map(([title, rows], i) => (
          <section key={title} className="memo-sec">
            <h2>{t(`${i + 1}. ${title}`)}</h2>
            {rows.map(([label, v]) => <p key={label}><b>{label}:</b> <span className="pre">{t(v)}</span></p>)}
            {title === 'ประโยชน์ที่คาดว่าจะได้รับ' && <p>{BENEFIT_NOTE}</p>}
          </section>
        ))}
        <div className="memo-end">
          <p className="memo-para">จึงเรียนมาเพื่อโปรดพิจารณา</p>
          {!requesterIsHead && <Sign role="ผู้ขอ" name={r.requester_name} position={requesterPos} />}
        </div>
        <div className="memo-approve">
          <b>ความเห็นของหัวหน้ากลุ่มงาน</b>
          <div className="memo-checks"><span>☐ อนุมัติ</span><span>☐ ไม่อนุมัติ เนื่องจาก<span className="memo-dots wide" /></span></div>
          {requesterIsHead
            ? <Sign role="หัวหน้ากลุ่มงาน / ผู้ขอ" name={r.requester_name} position={requesterPos} />
            : <Sign role="หัวหน้ากลุ่มงาน" name={headName} position={headPos} />}
        </div>
      </article>
    </div>
  );
}

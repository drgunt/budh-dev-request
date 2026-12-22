import React, { useEffect, useState } from 'react';
import { api, MAX_SEND_MB } from '../api.js';
import { useAuth, go } from '../App.jsx';
import { Field, ErrorBox, Loading, UrgencyBadge, FileUploader } from '../components.jsx';
import { REQ_TYPES, URGENCY_REASONS, STAFF_NOTE, BENEFIT_NOTE, PDPA_DOCS, gitUrlError } from '../shared/constants.js';
import PagesEditor, { newPage } from './PagesEditor.jsx';

const EMPTY = {
  title: '', req_type: '', description: '', reason: '', expected_users: '',
  strategy_code: '', strategy_name: '', strategy_sub: '', strategy_goal: '',
  urgency_reason: '', urgency_evidence: '', needed_date: '', patient_safety: false,
  has_patient_data: false, git_url: '', requester_is_head: false, project_head_name: '', project_head_position: '',
  man_hours_month: '', staff_ack: false, license_cost_year: '', purchase_cost: '', cost_note: '',
  phone: '',
};

export default function RequestForm({ id }) {
  const { user } = useAuth();
  // เป็นหัวหน้าตามที่ตั้งค่าในระบบ (มีผลต่อขั้นตอนรับรอง) ใช้เป็นค่าเริ่มต้นของช่องติ๊กด้วย
  const isHead = !!user.head_of?.some((d) => d.id === user.department_id);
  const [f, setF] = useState({ ...EMPTY, phone: user.phone || '', requester_is_head: isHead });
  const [pages, setPages] = useState(() => [newPage()]);
  const [existing, setExisting] = useState([]);
  const [pending, setPending] = useState([]); // ไฟล์ใหม่ทุกชนิด {kind, name, data, ...}
  const [loading, setLoading] = useState(!!id);
  const [error, setError] = useState('');
  const [fileErr, setFileErr] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    api.get(`/api/requests/${id}`).then((r) => {
      if (!r.actions.includes('edit')) { setError('คำขอนี้ไม่อยู่ในสถานะที่แก้ไขได้'); setLoading(false); return; }
      const pick = Object.fromEntries(Object.keys(EMPTY).map((k) => [k, r[k] ?? EMPTY[k]]));
      pick.patient_safety = !!r.patient_safety; pick.has_patient_data = !!r.has_patient_data; pick.staff_ack = !!r.staff_ack;
      pick.requester_is_head = r.requester_is_head == null ? isHead && !r.project_head_name : !!r.requester_is_head;
      ['expected_users', 'man_hours_month', 'license_cost_year', 'purchase_cost'].forEach((k) => { pick[k] = r[k] ? String(r[k]) : ''; });
      setF(pick);
      // คำขอเก่าที่ยังไม่แยกหน้า: ย้ายรายละเอียดและไฟล์เดิมมาไว้ในหน้าแรก
      const legacy = r.mockup_desc || r.data_desc || r.attachments.some((a) => ['html', 'image'].includes(a.kind));
      const ps = r.pages.length ? r.pages : [{ ...newPage(), name: legacy ? 'หน้าหลัก' : '', desc: r.mockup_desc || '', data: r.data_desc || '' }];
      setPages(ps);
      setExisting(r.attachments.map((a) => (['html', 'image'].includes(a.kind) ? { ...a, page_key: a.page_key || ps[0].key } : a)));
      setLoading(false);
    }).catch((e) => { setError(e.message); setLoading(false); });
  }, [id]);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const ur = URGENCY_REASONS[f.urgency_reason];
  const urgent = ur && ur.level !== 'normal';

  async function removeExisting(a) {
    if (!window.confirm(`ลบไฟล์ ${a.filename}?`)) return;
    try { await api.del(`/api/attachments/${a.id}`); setExisting(existing.filter((x) => x.id !== a.id)); }
    catch (e) { setError(e.message); }
  }
  const uploader = (kind, camera, pageKey) => {
    const mine = (x) => x.kind === kind && (!pageKey || x.page_key === pageKey);
    const pend = pending.filter(mine);
    const errKey = `${kind}${pageKey || ''}`;
    return (
      <>
        <FileUploader
          kind={kind}
          camera={camera}
          existing={existing.filter(mine)}
          pending={pend}
          onAdd={(files) => setPending((ps) => [...ps, ...files.map((x) => ({ ...x, page_key: pageKey }))])}
          onRemovePending={(i) => { const target = pend[i]; setPending(pending.filter((p) => p !== target)); }}
          onRemoveExisting={id ? removeExisting : null}
          onError={(m) => setFileErr((fe) => ({ ...fe, [errKey]: m }))}
        />
        <ErrorBox error={fileErr[errKey]} />
      </>
    );
  };

  async function submit(e) {
    e.preventDefault();
    const next = e.nativeEvent.submitter?.value === 'print' ? '/print' : ''; // ปุ่มพิมพ์: บันทึกแล้วไปหน้าพิมพ์
    setError(''); setBusy(true);
    try {
      if (!f.requester_is_head && !f.project_head_name.trim()) throw new Error('หัวข้อ 1: กรุณากรอกชื่อหัวหน้ากลุ่มงาน');
      const has = (kind, key) => [...pending, ...existing].some((x) => x.kind === kind && (!key || x.page_key === key));
      // หน้าที่เพิ่มไว้แต่ไม่ได้กรอกอะไรเลย ไม่ต้องส่ง
      const used = pages.filter((p) => p.name.trim() || p.desc.trim() || p.data.trim() || has('image', p.key) || has('html', p.key) || pages.some((s) => s.parent === p.key));
      if (used.some((p) => !p.name.trim())) throw new Error('หัวข้อ 5: กรุณากรอกชื่อหน้าให้ครบทุกหน้า (หรือลบหน้าที่ไม่ใช้ออก)');
      if (f.has_patient_data) {
        for (const [k, label] of Object.entries(PDPA_DOCS)) if (!has(k)) throw new Error(`หัวข้อ 6: กรุณาแนบ${label}`);
      }
      const gitErr = gitUrlError(f.git_url.trim());
      if (gitErr) throw new Error(`หัวข้อ 7: ${gitErr}`);
      if (pending.reduce((n, p) => n + p.size, 0) > MAX_SEND_MB * 1024 * 1024) throw new Error(`ไฟล์ใหม่รวมกันใหญ่เกิน ${MAX_SEND_MB} MB กรุณาบันทึกคำขอก่อน แล้วแนบไฟล์ที่เหลือเพิ่มภายหลัง`);
      const body = { ...f, pages: used, attachments: pending.map(({ kind, name, data, page_key }) => ({ kind, name, data, page_key })) };
      if (id) { await api.put(`/api/requests/${id}`, body); go(`/requests/${id}${next}`); }
      else { const r = await api.post('/api/requests', body); go(`/requests/${r.id}${next}`); }
    } catch (err) { setError(err.message); window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }); }
    finally { setBusy(false); }
  }

  if (loading) return <Loading />;

  return (
    <form className="page form-page" onSubmit={submit}>
      <div className="page-head">
        <div>
          <h1>{id ? 'แก้ไขคำขอพัฒนาโปรแกรม' : 'ยื่นคำขอพัฒนาโปรแกรม'}</h1>
          <p className="muted">ช่องที่มี <b className="req">*</b> จำเป็นต้องกรอก · ยิ่งให้รายละเอียดครบ ทีม IT ยิ่งประเมินได้เร็ว</p>
        </div>
      </div>

      <div className="form-single">
        <section className="card">
          <h2><span className="sec-no">1</span>ข้อมูลผู้ขอ</h2>
          <div className="grid-3">
            <Field label="ชื่อผู้ขอ"><input value={user.name} disabled /></Field>
            <Field label="หน่วยงานผู้ขอ"><input value={user.department_name || '—'} disabled /></Field>
            <Field label="เบอร์ติดต่อผู้ประสานงาน" hint="เบอร์ที่ทีม IT โทรสอบถามรายละเอียดได้">
              <input value={f.phone} onChange={set('phone')} inputMode="tel" />
            </Field>
          </div>
          <label className="check">
            <input type="checkbox" checked={f.requester_is_head} onChange={set('requester_is_head')} />
            ผู้ขอเป็นหัวหน้ากลุ่มงาน
          </label>
          {!f.requester_is_head && (
            <>
              <div className="alert alert-warn small">
                ผู้ขอไม่ใช่หัวหน้ากลุ่มงาน ต้องทำเป็นหนังสือภายใน และให้หัวหน้ากลุ่มงานลงนามอนุมัติในหนังสือนั้น · กด "ส่งคำขอและพิมพ์หนังสือภายใน" ท้ายแบบฟอร์มได้เลย
              </div>
              <div className="grid-2">
                <Field label="ชื่อหัวหน้ากลุ่มงาน" required>
                  <input value={f.project_head_name} onChange={set('project_head_name')} />
                </Field>
                <Field label="ตำแหน่งของหัวหน้ากลุ่มงาน (ถ้ามี)">
                  <input value={f.project_head_position} onChange={set('project_head_position')} />
                </Field>
              </div>
            </>
          )}
        </section>

        <section className="card">
          <h2><span className="sec-no">2</span>รายละเอียดคำขอ</h2>
          <Field label="ชื่อเรื่อง / ชื่อโปรแกรมที่ต้องการ" required>
            <input value={f.title} onChange={set('title')} placeholder="เช่น ระบบบันทึกการเบิกจ่ายวัสดุทางการแพทย์ ห้องผ่าตัด" />
          </Field>
          <Field label="ประเภทคำขอ" required>
            <div className="chips">
              {Object.entries(REQ_TYPES).map(([k, v]) => (
                <label key={k} className={`chip ${f.req_type === k ? 'on' : ''}`}>
                  <input type="radio" name="req_type" value={k} checked={f.req_type === k} onChange={set('req_type')} />{v}
                </label>
              ))}
            </div>
          </Field>
          <Field label="สภาพปัญหาปัจจุบัน / สิ่งที่ต้องการให้ระบบทำ" hint="ตอนนี้ทำงานอย่างไร ติดปัญหาตรงไหน อยากให้โปรแกรมช่วยอะไร">
            <textarea rows={4} value={f.description} onChange={set('description')} />
          </Field>
          <Field label="เหตุผลความจำเป็น" required>
            <textarea rows={3} value={f.reason} onChange={set('reason')} />
          </Field>
          <div className="grid-3">
            <Field label="จำนวนผู้ใช้งานโดยประมาณ (คน)">
              <input type="number" min="0" value={f.expected_users} onChange={set('expected_users')} />
            </Field>
          </div>
        </section>

        <section className="card">
          <h2><span className="sec-no">3</span>ความสัมพันธ์กับยุทธศาสตร์โรงพยาบาล</h2>
          <div className="grid-strategy">
            <Field label="รหัสยุทธศาสตร์ (ถ้ามี)"><input value={f.strategy_code} onChange={set('strategy_code')} /></Field>
            <Field label="ชื่อยุทธศาสตร์ (ถ้ามี)"><input value={f.strategy_name} onChange={set('strategy_name')} /></Field>
          </div>
          <Field label="ยุทธศาสตร์ย่อย (ถ้ามี)"><input value={f.strategy_sub} onChange={set('strategy_sub')} /></Field>
          <Field label="เป้าหมาย หรือ ตัวชี้วัด (ถ้ามี)"><textarea rows={2} value={f.strategy_goal} onChange={set('strategy_goal')} /></Field>
        </section>

        <section className="card">
          <h2><span className="sec-no">4</span>ลักษณะความเร่งด่วน</h2>
          <p className="muted small">เลือกเหตุผลที่ตรงที่สุด กรณีไม่อยู่ในรายการ ระบบจะจัดเป็น <b>ไม่เร่งด่วน</b></p>
          <div className="urgency-grid">
            {Object.entries(URGENCY_REASONS).map(([k, v]) => (
              <label key={k} className={`urgency-opt ${f.urgency_reason === k ? 'on' : ''}`}>
                <input type="radio" name="urgency" value={k} checked={f.urgency_reason === k} onChange={set('urgency_reason')} />
                <span>{v.label}</span>
                <UrgencyBadge level={v.level} />
              </label>
            ))}
          </div>
          <div className="grid-urg mt">
            <Field label={urgent ? 'หลักฐานประกอบความเร่งด่วน' : 'รายละเอียดเพิ่มเติม (ถ้ามี)'} required={urgent}
              hint={urgent ? `${ur.evidence} — พิมพ์ หรือแนบเอกสาร/ถ่ายรูปด้านล่างอย่างใดอย่างหนึ่ง` : null}>
              <textarea rows={2} value={f.urgency_evidence} onChange={set('urgency_evidence')} />
            </Field>
            <Field label={urgent ? 'วันที่ต้องการใช้งาน' : 'วันที่ต้องการใช้งาน (ถ้ามี)'} required={urgent}>
              <input type="date" value={f.needed_date} onChange={set('needed_date')} />
            </Field>
          </div>
          <span className="field-label">แนบเอกสาร / รูปถ่ายหลักฐาน {urgent ? '' : '(ถ้ามี)'}</span>
          <p className="small muted" style={{ margin: '2px 0 8px' }}>เช่น หนังสือสั่งการ บันทึกข้อความ หนังสือแจ้งการตรวจประเมิน ถ่ายรูปจากมือถือได้เลย</p>
          {uploader('evidence', true)}
          {f.urgency_reason !== 'patient_safety' && (
            <label className="check mt">
              <input type="checkbox" checked={f.patient_safety} onChange={set('patient_safety')} />
              คำขอนี้เกี่ยวข้องกับความปลอดภัยของผู้ป่วย
            </label>
          )}
        </section>

        <section className="card">
          <h2><span className="sec-no">5</span>หน้าจอ (UX/UI) และข้อมูล</h2>
          <div className="alert alert-warn small">
            <b>หมายเหตุ:</b> ห้ามส่งเอกสารวิชาการทั้งเล่ม กรุณาย่อยข้อมูลเป็นภาษาที่เข้าใจง่ายก่อน
            เขียนเป็นข้อ ๆ ว่าต้องการเห็นอะไร กรอกอะไร และข้อมูลมาจากไหน
          </div>
          <p className="muted small">เพิ่มได้หลายหน้า กำหนดเป็น <b>Main</b> (หน้าหลัก) หรือ <b>Sub-menu</b> (เมนูย่อย) แล้วกรอกรายละเอียดและแนบไฟล์ของแต่ละหน้า</p>
          <PagesEditor pages={pages} onChange={setPages} uploader={uploader}
            onRemoveFiles={(keys) => {
              setPending((ps) => ps.filter((p) => !keys.includes(p.page_key)));
              setExisting((xs) => xs.filter((a) => !keys.includes(a.page_key)));
            }} />
        </section>

        <section className="card">
          <h2><span className="sec-no">6</span>ข้อมูลส่วนบุคคลของผู้ป่วย (PDPA)</h2>
          <label className="check">
            <input type="checkbox" checked={f.has_patient_data} onChange={set('has_patient_data')} />
            มีการใช้ หรือแสดง ข้อมูลส่วนบุคคลของผู้ป่วย (ชื่อ, HN, เลขบัตร, ผลตรวจ ฯลฯ)
          </label>
          {f.has_patient_data && (
            <>
              <div className="alert alert-warn small">
                ต้องแนบเอกสารของหน่วยงานตนเองทั้ง 2 รายการ · ทีม IT จะประเมินเรื่องสิทธิ์การเข้าถึงข้อมูลตาม พ.ร.บ.คุ้มครองข้อมูลส่วนบุคคล (PDPA) เพิ่มเติม
              </div>
              {Object.entries(PDPA_DOCS).map(([k, label]) => (
                <div key={k} className="mt">
                  <span className="field-label">{label}<b className="req">*</b></span>
                  <div className="file-note" />
                  {uploader(k, true)}
                </div>
              ))}
            </>
          )}
        </section>

        <section className="card">
          <h2><span className="sec-no">7</span>Source Code (ถ้ามี)</h2>
          <p className="muted small">ถ้ามีโปรแกรมหรือต้นแบบเดิมอยู่แล้ว ใส่ URL ของ Git หรืออัปโหลด Source Code อย่างใดอย่างหนึ่ง หรือทั้งสองอย่าง</p>
          <Field label="URL ของ Git" hint="ถ้าเป็น repository ส่วนตัว ให้เพิ่มสิทธิ์ทีม IT แยกต่างหาก ห้ามใส่รหัสผ่านหรือ token ใน URL">
            <input value={f.git_url} onChange={set('git_url')} placeholder="https://github.com/ชื่อ/โครงการ" />
          </Field>
          <span className="field-label">อัปโหลด Source Code</span>
          <p className="small muted file-note">ลบรหัสผ่าน และข้อมูลผู้ป่วยจริงออกจากไฟล์ก่อนอัปโหลด</p>
          {uploader('source', false)}
        </section>

        <section className="card">
          <h2><span className="sec-no">8</span>ประโยชน์ที่คาดว่าจะได้รับ</h2>
          <p className="muted small">{BENEFIT_NOTE}</p>
          <div className="grid-3">
            <Field label="ลดภาระงานได้ (man-hours / เดือน)" hint="รวมทุกคนที่เกี่ยวข้อง เช่น 3 คน × 20 ชม. = 60">
              <input type="number" min="0" step="0.5" value={f.man_hours_month} onChange={set('man_hours_month')} />
            </Field>
            <Field label="ลดค่า license โปรแกรมเดิม (บาท / ปี)">
              <input type="number" min="0" value={f.license_cost_year} onChange={set('license_cost_year')} />
            </Field>
            <Field label="ลดค่าซื้อโปรแกรมใหม่ (บาท · ครั้งแรก)">
              <input type="number" min="0" value={f.purchase_cost} onChange={set('purchase_cost')} />
            </Field>
          </div>
          {Number(f.man_hours_month) > 0 && (
            <div className="alert alert-warn">
              <p>{STAFF_NOTE}</p>
              <label className="check"><input type="checkbox" checked={f.staff_ack} onChange={set('staff_ack')} /> รับทราบ</label>
            </div>
          )}
          <Field label="รายละเอียดค่าใช้จ่าย / ประโยชน์อื่น ๆ" hint="เช่น ชื่อโปรแกรมเดิมและบริษัท, ใบเสนอราคาที่เคยได้รับ, ลดกระดาษ, ลดความผิดพลาด">
            <textarea rows={2} value={f.cost_note} onChange={set('cost_note')} />
          </Field>
        </section>

        <p className="small muted next-step"><b>ขั้นตอนถัดไป:</b> {isHead
          ? 'ท่านเป็นหัวหน้าหน่วยงาน คำขอจะส่งไปที่ IT คัดกรองทันที'
          : 'คำขอจะส่งให้หัวหน้าหน่วยงานรับรองก่อน แล้วจึงส่ง IT คัดกรองและคณะกรรมการพิจารณา'}</p>
        <ErrorBox error={error} />
        <div className="form-actions">
          <button type="button" className="btn btn-ghost" onClick={() => history.back()}>ยกเลิก</button>
          {/* ปุ่มหลักต้องมาก่อนใน DOM เพื่อให้กด Enter แล้วเป็นการส่งคำขอปกติ */}
          <button className="btn btn-primary" style={{ order: 1 }} disabled={busy}>{busy ? 'กำลังบันทึก…' : id ? 'บันทึกการแก้ไข' : 'ส่งคำขอ'}</button>
          <button className="btn btn-ghost" value="print" disabled={busy}>🖨 {id ? 'บันทึกและพิมพ์หนังสือภายใน' : 'ส่งคำขอและพิมพ์หนังสือภายใน'}</button>
        </div>
      </div>
    </form>
  );
}

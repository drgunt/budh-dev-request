import React from 'react';
import { Field } from '../components.jsx';
import { PAGE_LEVELS, MAX_PAGES, orderPages } from '../shared/constants.js';

export const newPage = (level = 'main', parent = null) => ({
  key: Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join(''),
  level, parent, name: '', desc: '', data: '',
});

// รายการหน้าจอ: เพิ่มหน้าหลัก (Main) และเมนูย่อย (Sub-menu) กรอกรายละเอียดและแนบไฟล์แยกแต่ละหน้า
export default function PagesEditor({ pages, onChange, onRemoveFiles, uploader }) {
  const mains = pages.filter((p) => p.level === 'main');
  const subsOf = (key) => pages.filter((p) => p.parent === key);
  const ordered = orderPages(pages);
  const full = pages.length >= MAX_PAGES;
  const patch = (key, v) => onChange(pages.map((p) => (p.key === key ? { ...p, ...v } : p)));
  const add = (level, parent) => {
    const p = newPage(level, parent);
    onChange([...pages, p]);
    setTimeout(() => document.getElementById(`page-${p.key}`)?.querySelector('.page-name')?.focus(), 0);
  };
  const setLevel = (p, level) => patch(p.key, { level, parent: level === 'sub' ? mains.find((m) => m.key !== p.key)?.key : null });
  const remove = (p) => {
    const gone = [p, ...subsOf(p.key)];
    const extra = gone.length > 1 ? ` และเมนูย่อยอีก ${gone.length - 1} หน้า` : '';
    if (!window.confirm(`ลบหน้า "${p.name || 'ยังไม่ตั้งชื่อ'}"${extra} พร้อมไฟล์แนบของหน้านั้น?`)) return;
    const keys = gone.map((x) => x.key);
    onChange(pages.filter((x) => !keys.includes(x.key)));
    onRemoveFiles(keys);
  };

  return (
    <div className="pages-editor">
      {ordered.map((p) => {
        const hasSubs = subsOf(p.key).length > 0;
        const canBeSub = !hasSubs && mains.some((m) => m.key !== p.key);
        return (
          <div key={p.key} id={`page-${p.key}`} className={`page-item page-${p.level}`}>
            <div className="page-item-head">
              <span className="page-no">{p.no}</span>
              <div className="chips grow">
                {Object.entries(PAGE_LEVELS).map(([k, label]) => {
                  const off = k === 'sub' && p.level !== 'sub' && !canBeSub;
                  return (
                    <label key={k} className={`chip ${p.level === k ? 'on' : ''} ${off ? 'off' : ''}`}
                      title={off ? (hasSubs ? 'หน้านี้มีเมนูย่อยอยู่' : 'ต้องมีหน้าหลักอื่นก่อน') : undefined}>
                      <input type="radio" name={`level-${p.key}`} checked={p.level === k} disabled={off} onChange={() => setLevel(p, k)} />{label}
                    </label>
                  );
                })}
              </div>
              <button type="button" className="btn btn-sm btn-danger" onClick={() => remove(p)}>ลบหน้า</button>
            </div>
            <div className={p.level === 'sub' ? 'grid-2' : ''}>
              <Field label="ชื่อหน้า / ชื่อเมนู" required>
                <input className="page-name" value={p.name} onChange={(e) => patch(p.key, { name: e.target.value })}
                  placeholder={p.level === 'main' ? 'เช่น หน้าแรก, รายการผู้ป่วยนัดผ่าตัด' : 'เช่น บันทึกการเบิกวัสดุ'} />
              </Field>
              {p.level === 'sub' && (
                <Field label="อยู่ใต้หน้าหลัก">
                  <select value={p.parent} onChange={(e) => patch(p.key, { parent: e.target.value })}>
                    {mains.map((m) => <option key={m.key} value={m.key}>{ordered.find((o) => o.key === m.key).no}. {m.name || '(ยังไม่ตั้งชื่อ)'}</option>)}
                  </select>
                </Field>
              )}
            </div>
            <Field label="ลักษณะหน้าจอที่ต้องการ" hint="มีปุ่ม/เมนูอะไร ขั้นตอนการใช้งานเป็นอย่างไร">
              <textarea rows={3} value={p.desc} onChange={(e) => patch(p.key, { desc: e.target.value })}
                placeholder={'เช่น\n1. เป็นตารางรายชื่อผู้ป่วยนัดผ่าตัดวันนี้\n2. กดที่ชื่อแล้วเปิดหน้าบันทึกการเบิกวัสดุ'} />
            </Field>
            <Field label="ข้อมูลที่นำมาแสดง / ข้อมูลที่ต้องกรอก" hint="ถ้าดึงจากข้อมูลเดิม บอกด้วยว่ามาจากระบบไหน หน้าไหน (เช่น HOSxP › ห้องผ่าตัด › ตารางนัด)">
              <textarea rows={3} value={p.data} onChange={(e) => patch(p.key, { data: e.target.value })}
                placeholder={'เช่น\n- แสดง: HN, ชื่อผู้ป่วย, วันที่นัด (ดึงจาก HOSxP › ห้องผ่าตัด › นัดหมาย)\n- กรอก: รายการวัสดุ, จำนวน, หน่วย (ชิ้น/กล่อง)'} />
            </Field>
            <div className="grid-2">
              <div>
                <span className="field-label">ภาพประกอบ (ถ้ามี)</span>
                <p className="small muted file-note">เช่น ภาพร่างบนกระดาษ ภาพหน้าจอโปรแกรมเดิม แบบฟอร์มกระดาษที่ใช้อยู่</p>
                {uploader('image', true, p.key)}
              </div>
              <div>
                <span className="field-label">ไฟล์ตัวอย่างหน้าจอ (HTML) (ถ้ามี)</span>
                <p className="small muted file-note">เปิดดูในโหมดแยก (sandbox) ที่เข้าถึงข้อมูลในระบบไม่ได้</p>
                {uploader('html', false, p.key)}
              </div>
            </div>
            {p.level === 'main' && (
              <button type="button" className="btn btn-sm btn-ghost mt" disabled={full} onClick={() => add('sub', p.key)}>+ เพิ่ม Sub-menu ใต้หน้านี้</button>
            )}
          </div>
        );
      })}
      <button type="button" className="btn btn-ghost" disabled={full} onClick={() => add('main', null)}>+ เพิ่มหน้าหลัก (Main)</button>
      {full && <span className="small muted"> เพิ่มได้สูงสุด {MAX_PAGES} หน้า</span>}
    </div>
  );
}

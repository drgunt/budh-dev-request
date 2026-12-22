import React, { useEffect, useRef, useState } from 'react';
import { ATTACH_KINDS, prepareFiles } from './api.js';
import { STATUS, URGENCY_LEVELS, FLOW_STEPS, fileExt } from './shared/constants.js';

export function StatusBadge({ status }) {
  const s = STATUS[status] || { label: status, color: '#555' };
  return <span className="badge" style={{ '--c': s.color }}>{s.label}</span>;
}

export function UrgencyBadge({ level }) {
  const u = URGENCY_LEVELS[level];
  if (!u) return null;
  return <span className={`urg urg-${level}`}>{u.label}</span>;
}

export function Field({ label, hint, required, children, wide }) {
  return (
    <label className={`field ${wide ? 'wide' : ''}`}>
      <span className="field-label">{label}{required && <b className="req">*</b>}</span>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </label>
  );
}

export function Modal({ title, onClose, children, width }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-bg" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" style={width ? { maxWidth: width } : undefined}>
        <div className="modal-head">
          <h3>{title}</h3>
          <button className="icon-btn" onClick={onClose} aria-label="ปิด">✕</button>
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}

export function ErrorBox({ error }) {
  if (!error) return null;
  return <div className="alert alert-error">{error}</div>;
}

export function Empty({ children }) {
  return <div className="empty">{children}</div>;
}

export function Stepper({ status }) {
  const s = STATUS[status];
  const step = s?.step ?? 0;
  const ended = step === -1;
  return (
    <ol className={`stepper ${ended ? 'ended' : ''}`}>
      {FLOW_STEPS.map((label, i) => {
        const cls = ended ? '' : i < step ? 'done' : i === step ? 'current' : '';
        return (
          <li key={label} className={cls}>
            <span className="dot">{i < step && !ended ? '✓' : i + 1}</span>
            <span className="lbl">{label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function useAsync(fn, deps) {
  const [state, set] = useState({ loading: true, data: null, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    set((s) => ({ ...s, loading: true }));
    fn().then((data) => alive && set({ loading: false, data, error: null }))
      .catch((e) => alive && set({ loading: false, data: null, error: e.message }));
    return () => { alive = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);
  return { ...state, reload: () => setTick((t) => t + 1) };
}

export function Loading() {
  return <div className="loading">กำลังโหลด…</div>;
}

// ช่องแนบไฟล์ พร้อมปุ่มถ่ายรูป (มือถือจะเปิดกล้อง)
export function FileUploader({ kind, camera, existing = [], pending = [], onAdd, onRemovePending, onRemoveExisting, onError, onOpen }) {
  const k = ATTACH_KINDS[kind];
  const pick = useRef();
  const cam = useRef();
  const add = async (e) => {
    const files = [...e.target.files];
    e.target.value = '';
    if (!files.length) return;
    if (existing.length + pending.length + files.length > k.max) { onError(`${k.label} แนบได้ไม่เกิน ${k.max} ไฟล์`); return; }
    try { onAdd(await prepareFiles(files, kind)); onError(''); } catch (err) { onError(err.message); }
  };
  return (
    <div className="uploader">
      {(existing.length > 0 || pending.length > 0) && (
        <div className="thumbs">
          {existing.map((a) => (
            <AttachmentThumb key={a.id} a={a} onOpen={onOpen} onRemove={onRemoveExisting ? () => onRemoveExisting(a) : null} />
          ))}
          {pending.map((a, i) => (
            <div key={`p${i}`} className="thumb pending">
              {a.preview ? <img src={a.preview} alt="" /> : <span className="thumb-ic">{fileExt(a.name).toUpperCase()}</span>}
              <span className="thumb-name" title={a.name}>{a.name}</span>
              <small>ยังไม่บันทึก</small>
              <button type="button" className="thumb-x" onClick={() => onRemovePending(i)} aria-label="ลบ">✕</button>
            </div>
          ))}
        </div>
      )}
      <div className="btn-row">
        {camera && (
          <>
            <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={add} />
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => cam.current.click()}>📷 ถ่ายรูป</button>
          </>
        )}
        <input ref={pick} type="file" accept={k.accept} multiple hidden onChange={add} />
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => pick.current.click()}>📎 เลือกไฟล์</button>
        <span className="small muted">
          {k.hint} · สูงสุด {k.max} ไฟล์ · ไฟล์ละไม่เกิน {k.mb} MB
        </span>
      </div>
    </div>
  );
}

// แสดงไฟล์แนบที่บันทึกแล้ว: รูปเป็นภาพย่อ ชนิดอื่นเป็นไอคอน (Source Code และ Office ดาวน์โหลดเท่านั้น)
export function AttachmentThumb({ a, onRemove, onOpen }) {
  const url = `/api/attachments/${a.id}/view`;
  const isImg = a.mime?.startsWith('image/');
  const label = fileExt(a.filename).toUpperCase();
  const viewable = isImg || a.mime === 'application/pdf' || a.kind === 'html';
  const open = (e) => { if (onOpen && viewable) { e.preventDefault(); onOpen(a); } };
  return (
    <div className="thumb">
      <a href={viewable ? url : `${url}?download=1`} target="_blank" rel="noreferrer" onClick={open}>
        {isImg ? <img src={url} alt={a.filename} loading="lazy" /> : <span className="thumb-ic">{label}</span>}
      </a>
      <span className="thumb-name" title={a.filename}>{a.filename}</span>
      <small>{(a.size / 1024).toLocaleString('th-TH', { maximumFractionDigits: 0 })} KB · <a href={`${url}?download=1`}>ดาวน์โหลด</a></small>
      {onRemove && <button type="button" className="thumb-x" onClick={onRemove} aria-label="ลบ">✕</button>}
    </div>
  );
}

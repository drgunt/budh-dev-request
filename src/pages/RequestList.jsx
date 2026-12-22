import React, { useState } from 'react';
import { api, thDate, fmtNum } from '../api.js';
import { useAuth, can, go } from '../App.jsx';
import { StatusBadge, UrgencyBadge, Loading, ErrorBox, Empty, useAsync } from '../components.jsx';
import { STATUS, REQ_TYPES } from '../shared/constants.js';

export default function RequestList({ query }) {
  const { user } = useAuth();
  const showScore = can(user, 'committee');
  const tab = query.get('tab') || 'todo';
  const [q, setQ] = useState('');
  const [status, setStatus] = useState(query.get('status') || '');
  const [sort, setSort] = useState('new');
  const params = new URLSearchParams();
  if (tab === 'todo') params.set('todo', 1);
  if (tab === 'mine') params.set('mine', 1);
  if (tab === 'dev') params.set('dev', 1);
  if (status) params.set('status', status);
  if (q) params.set('q', q);
  if (sort === 'score') params.set('sort', 'score');
  const { data, loading, error } = useAsync(() => api.get(`/api/requests?${params}`), [params.toString()]);

  const tabs = [['todo', 'งานรอฉันดำเนินการ'], ['mine', 'คำขอของฉัน']];
  if (can(user, 'dev')) tabs.push(['dev', 'งานพัฒนาของฉัน']);
  tabs.push(['all', 'ทั้งหมด']);

  return (
    <div className="page">
      <div className="page-head">
        <h1>รายการคำขอ</h1>
        <a className="btn btn-primary" href="#/new">+ ยื่นคำขอใหม่</a>
      </div>
      <div className="tabs">
        {tabs.map(([k, l]) => <a key={k} href={`#/requests?tab=${k}`} className={tab === k ? 'on' : ''}>{l}</a>)}
      </div>
      <div className="filters">
        <input placeholder="ค้นหา เลขที่ / ชื่อเรื่อง / ผู้ขอ / หน่วยงาน" value={q} onChange={(e) => setQ(e.target.value)} />
        <select value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">ทุกสถานะ</option>
          {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="new">ล่าสุดก่อน</option>
          {showScore && <option value="score">คะแนนความสำคัญสูงสุดก่อน</option>}
        </select>
      </div>
      <ErrorBox error={error} />
      {loading && !data ? <Loading /> : data && data.length === 0 ? (
        <Empty>{tab === 'todo' ? 'ไม่มีงานที่รอท่านดำเนินการ 🎉' : 'ไม่พบคำขอ'}</Empty>
      ) : data && (
        <div className="card table-card">
          <table className="tbl tbl-hover">
            <thead>
              <tr><th>เลขที่</th><th>ชื่อเรื่อง</th><th>หน่วยงาน / ผู้ขอ</th><th>ความเร่งด่วน</th>{showScore && <th className="num">คะแนน</th>}<th className="num">ชม./เดือน</th><th>สถานะ</th><th>กำหนดเสร็จ</th></tr>
            </thead>
            <tbody>
              {data.map((r) => (
                <tr key={r.id} onClick={() => go(`/requests/${r.id}`)}>
                  <td className="mono">{r.code}</td>
                  <td><b>{r.title}</b><div className="small muted">{REQ_TYPES[r.req_type]}{r.dev_names ? ` · Dev: ${r.dev_names}` : ''}</div></td>
                  <td>{r.department_name}<div className="small muted">{r.requester_name}</div></td>
                  <td><UrgencyBadge level={r.urgency_level} /></td>
                  {showScore && <td className="num"><b>{r.score}</b>{!r.score_by_committee && <div className="small muted">อัตโนมัติ</div>}</td>}
                  <td className="num">{fmtNum(r.man_hours_month, 1)}</td>
                  <td><StatusBadge status={r.status} />{r.status === 'in_dev' && <div className="mini-progress"><div style={{ width: `${r.progress}%` }} /></div>}</td>
                  <td className="small">{r.due_date ? thDate(r.due_date) : r.needed_date ? <span className="muted">ต้องการ {thDate(r.needed_date)}</span> : '–'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

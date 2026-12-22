import React from 'react';
import { api, thDate, fmtNum } from '../api.js';
import { useAuth, can } from '../App.jsx';
import { Loading, ErrorBox, useAsync } from '../components.jsx';
import { STATUS } from '../shared/constants.js';

const GROUPS = [
  ['รอพิจารณา', ['pending_head', 'pending_screen', 'pending_committee', 'returned'], '#b45309'],
  ['รอคิว / กำลังพัฒนา', ['queued', 'in_dev', 'uat'], '#1d4ed8'],
  ['ใช้งานจริงแล้ว', ['live', 'closed'], '#15803d'],
  ['ไม่อนุมัติ / ยกเลิก', ['rejected', 'cancelled'], '#6b7280'],
];

export default function Dashboard() {
  const { user } = useAuth();
  const { data: d, loading, error } = useAsync(() => api.get('/api/dashboard'), []);
  if (loading && !d) return <Loading />;
  if (error) return <div className="page"><ErrorBox error={error} /></div>;
  const sum = (ks) => ks.reduce((a, k) => a + (d.byStatus[k] || 0), 0);

  return (
    <div className="page">
      <div className="page-head">
        <div>
          <h1>สวัสดี {user.name}</h1>
          <p className="muted">ภาพรวมคำขอพัฒนาโปรแกรมทั้งโรงพยาบาล</p>
        </div>
        <a className="btn btn-primary" href="#/new">+ ยื่นคำขอใหม่</a>
      </div>

      <a href="#/requests?tab=todo" className={`todo-banner ${d.todo ? 'has' : ''}`}>
        <span className="todo-n">{d.todo}</span>
        <span><b>งานที่รอท่านดำเนินการ</b><small>{d.todo ? 'คลิกเพื่อดูรายการ' : 'ไม่มีงานค้าง'}</small></span>
        <span className="arrow">→</span>
      </a>

      <div className="stat-row">
        <div className="stat"><span>คำขอทั้งหมด</span><b>{fmtNum(d.total)}</b></div>
        {GROUPS.map(([l, ks, c]) => (
          <a key={l} className="stat" style={{ '--c': c }} href={`#/requests?tab=all&status=${ks.join(',')}`}><span>{l}</span><b>{fmtNum(sum(ks))}</b></a>
        ))}
      </div>

      <div className="dash-grid">
        <section className="card">
          <h2>สถานะคำขอ</h2>
          <ul className="status-bars">
            {Object.entries(STATUS).map(([k, s]) => {
              const n = d.byStatus[k] || 0;
              const max = Math.max(1, ...Object.values(d.byStatus));
              return (
                <li key={k}>
                  <a href={`#/requests?tab=all&status=${k}`}>{s.label}</a>
                  <div className="bar"><div style={{ width: `${(n / max) * 100}%`, background: s.color }} /></div>
                  <b>{n}</b>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="card">
          <h2>ผลลัพธ์จากระบบที่ใช้งานจริงแล้ว</h2>
          <div className="kpis">
            <div><b>{fmtNum(d.hours.claimed_done, 1)}</b><span>man-hours/เดือน ที่คาดว่าลดได้</span></div>
            <div><b>{fmtNum(d.hours.actual, 1)}</b><span>man-hours/เดือน ที่ลดได้จริง <small>(จากงานที่ประเมินแล้ว · คาดไว้ {fmtNum(d.hours.claimed_closed, 1)})</small></span></div>
            <div><b>{fmtNum(d.hours.money_done)}</b><span>บาท ค่าโปรแกรมที่ไม่ต้องจ่าย</span></div>
            <div><b>{d.avgDays != null ? fmtNum(d.avgDays, 1) : '–'}</b><span>วันเฉลี่ย ตั้งแต่ยื่นจนใช้งานจริง</span></div>
            <div><b>{d.hours.satisfaction != null ? fmtNum(d.hours.satisfaction, 2) : '–'}</b><span>คะแนนความพึงพอใจเฉลี่ย (เต็ม 5)</span></div>
          </div>
        </section>

        {(can(user, 'committee') || can(user, 'dev')) && (
          <section className="card">
            <h2>ภาระงานนักพัฒนา</h2>
            {d.devLoad.length === 0 ? <p className="muted">ยังไม่มีผู้ใช้ที่มีสิทธิ์ Dev</p> : (
              <table className="tbl">
                <thead><tr><th>ผู้พัฒนา</th><th className="num">กำลังทำ</th><th className="num">เลยกำหนด</th><th className="num">รอ UAT</th><th className="num">เสร็จแล้ว</th><th className="num">แต้ม P4P</th></tr></thead>
                <tbody>{d.devLoad.map((x) => (
                  <tr key={x.id13}><td>{x.name}</td><td className="num">{x.in_dev || 0}</td><td className={`num ${x.overdue ? 'danger-text' : ''}`}>{x.overdue || 0}</td>
                    <td className="num">{x.uat || 0}</td><td className="num">{x.done || 0}</td><td className="num"><b>{fmtNum(x.p4p, 1)}</b></td></tr>
                ))}</tbody>
              </table>
            )}
            <p className="muted small">แต้ม P4P นับเมื่อผู้ขอทดสอบผ่านและใช้งานจริงแล้ว</p>
          </section>
        )}

        {d.overdue.length > 0 && (
          <section className="card">
            <h2 className="danger-text">งานเลยกำหนดเสร็จ</h2>
            <ul className="plain">
              {d.overdue.map((o) => (
                <li key={o.id}><a href={`#/requests/${o.id}`}>{o.code} {o.title}</a>
                  <div className="small muted">กำหนด {thDate(o.due_date)} · {o.progress}% · {o.dev_names}</div></li>
              ))}
            </ul>
          </section>
        )}

        <section className="card">
          <h2>คำขอแยกตามหน่วยงาน</h2>
          {d.byDept.length === 0 ? <p className="muted">ยังไม่มีคำขอ</p> : (
            <table className="tbl">
              <thead><tr><th>หน่วยงาน</th><th className="num">คำขอ</th><th className="num">ใช้งานจริงแล้ว</th></tr></thead>
              <tbody>{d.byDept.map((x) => <tr key={x.name}><td>{x.name}</td><td className="num">{x.total}</td><td className="num">{x.done}</td></tr>)}</tbody>
            </table>
          )}
        </section>
      </div>
    </div>
  );
}

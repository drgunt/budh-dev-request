import React, { useEffect, useState, createContext, useContext } from 'react';
import { api } from './api.js';
import { ROLES } from './shared/constants.js';
import Login from './pages/Login.jsx';
import Dashboard from './pages/Dashboard.jsx';
import RequestList from './pages/RequestList.jsx';
import RequestForm from './pages/RequestForm.jsx';
import RequestDetail from './pages/RequestDetail.jsx';
import RequestPrint from './pages/RequestPrint.jsx';
import Meetings from './pages/Meetings.jsx';
import MeetingDetail from './pages/MeetingDetail.jsx';
import Settings from './pages/Settings.jsx';

export const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);
export const can = (user, role) => !!user && (user.roles.includes('admin') || user.roles.includes(role));

// hash router อย่างง่าย: #/requests/12
function useRoute() {
  const [hash, setHash] = useState(window.location.hash || '#/');
  useEffect(() => {
    const f = () => { setHash(window.location.hash || '#/'); window.scrollTo(0, 0); };
    window.addEventListener('hashchange', f);
    return () => window.removeEventListener('hashchange', f);
  }, []);
  const [pathPart, query = ''] = hash.slice(1).split('?');
  return { parts: pathPart.split('/').filter(Boolean), query: new URLSearchParams(query) };
}
export const go = (path) => { window.location.hash = path; };

export default function App() {
  const [user, setUser] = useState(undefined);
  const route = useRoute();

  useEffect(() => { api.get('/api/me').then((r) => setUser(r.user)).catch(() => setUser(null)); }, []);

  if (user === undefined) return <div className="loading full">กำลังโหลด…</div>;
  if (!user) return <Login onLogin={setUser} />;

  const [p0, p1, p2] = route.parts;
  let page;
  if (!p0) page = <Dashboard />;
  else if (p0 === 'new') page = <RequestForm />;
  else if (p0 === 'requests' && p1 && p2 === 'edit') page = <RequestForm id={p1} />;
  else if (p0 === 'requests' && p1 && p2 === 'print') page = <RequestPrint id={p1} />;
  else if (p0 === 'requests' && p1) page = <RequestDetail id={p1} />;
  else if (p0 === 'requests') page = <RequestList query={route.query} />;
  else if (p0 === 'meetings' && p1) page = <MeetingDetail id={p1} />;
  else if (p0 === 'meetings') page = <Meetings />;
  else if (p0 === 'settings' && can(user, 'admin')) page = <Settings />;
  else page = <div className="page"><h2>ไม่พบหน้าที่ต้องการ</h2></div>;

  const logout = async () => { await api.post('/api/logout'); setUser(null); go('/'); };
  const active = (k) => (p0 || '') === k ? 'active' : '';

  return (
    <AuthCtx.Provider value={{ user, setUser }}>
      <header className="topbar no-print">
        <a href="#/" className="brand">
          <span className="logo">{'</>'}</span>
          <span>
            <b>ระบบขอพัฒนาโปรแกรม</b>
            <small>กลุ่มงานสุขภาพดิจิทัล · โรงพยาบาลพุทธชินราช พิษณุโลก</small>
          </span>
        </a>
        <nav>
          <a href="#/" className={active('')}>หน้าหลัก</a>
          <a href="#/requests" className={active('requests')}>รายการคำขอ</a>
          {can(user, 'committee') && <a href="#/meetings" className={active('meetings')}>ประชุมกรรมการ</a>}
          {can(user, 'admin') && <a href="#/settings" className={active('settings')}>ตั้งค่า</a>}
          <a href="#/new" className="btn btn-primary btn-sm nav-cta">+ ยื่นคำขอใหม่</a>
        </nav>
        <div className="me">
          <div>
            <b>{user.name}</b>
            <small>{user.department_name || '–'}{user.roles.length ? ' · ' + user.roles.map((r) => ROLES[r]).join(', ') : ''}</small>
          </div>
          <button className="btn btn-ghost btn-sm" onClick={logout}>ออกจากระบบ</button>
        </div>
      </header>
      <main>{page}</main>
    </AuthCtx.Provider>
  );
}

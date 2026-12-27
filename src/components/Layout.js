import React from 'react';
import { Outlet, Link, NavLink } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { IS_DEMO } from '../demoMode';
import './Layout.css';

// 아래 탭바 아이콘 (선만 그린 단순한 모양)
const CalendarIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="3.5" y="5" width="17" height="15" rx="3" />
    <path d="M3.5 10h17M8 3v4M16 3v4" />
  </svg>
);

const AdminIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true">
    <rect x="3.5" y="3.5" width="7" height="7" rx="2" />
    <rect x="13.5" y="3.5" width="7" height="7" rx="2" />
    <rect x="3.5" y="13.5" width="7" height="7" rx="2" />
    <rect x="13.5" y="13.5" width="7" height="7" rx="2" />
  </svg>
);

const Layout = ({ user, isAdmin }) => {
  const handleLogout = async () => {
    // 페이지 이동은 App.js의 상태 변화가 알아서 처리해 줄 것입니다.
    await supabase.auth.signOut();
  };

  const tabClass = ({ isActive }) => (isActive ? 'glass-tab active' : 'glass-tab');

  return (
    <div className="app-layout">
      <header className="app-header">
        <div className="logo">
          {/* 로고가 보이지 않도록 Link만 남겨둡니다. */}
          <Link to="/"></Link>
        </div>
        {IS_DEMO ? (
          <span className="demo-pill">체험 모드</span>
        ) : (
          <button onClick={handleLogout} className="logout-btn">로그아웃</button>
        )}
      </header>
      <main className="app-content">
        <Outlet />
      </main>
      {/* 메인 탭: 화면 아래 유리 느낌 탭바 */}
      <nav className="glass-tabbar" aria-label="메인 탭">
        <NavLink to="/" end className={tabClass}>
          <CalendarIcon />
          <span>내 시간표</span>
        </NavLink>
        {isAdmin && (
          <NavLink to="/admin" className={tabClass}>
            <AdminIcon />
            <span>관리자 페이지</span>
          </NavLink>
        )}
      </nav>
    </div>
  );
};

export default Layout;

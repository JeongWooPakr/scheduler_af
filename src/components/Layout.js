import React, { useEffect, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { logoutHere } from '../sessionGuard';
import { IS_DEMO } from '../demoMode';
import { resolveAdminView } from './admin/adminViews';
import './Layout.css';

// 아래 탭바 아이콘 (선만 그린 단순한 모양)
const Icon = ({ children }) => (
  <svg viewBox="0 0 24 24" aria-hidden="true">{children}</svg>
);
const ICONS = {
  myTimetable: (
    <Icon>
      <rect x="3.5" y="5" width="17" height="15" rx="3" />
      <path d="M3.5 10h17M8 3v4M16 3v4" />
    </Icon>
  ),
  attendance: (
    <Icon>
      <circle cx="12" cy="12" r="8.5" />
      <path d="M8 12.3l2.7 2.7L16.2 9.5" />
    </Icon>
  ),
  timetable: (
    <Icon>
      <rect x="3.5" y="5" width="13" height="13" rx="2.5" />
      <path d="M3.5 9.5h13M7.5 3v4M12.5 3v4" />
      <circle cx="17" cy="17" r="3.2" />
      <path d="M19.4 19.4l1.8 1.8" />
    </Icon>
  ),
  conduct: (
    <Icon>
      <path d="M12 3.8l2.5 5.1 5.6.8-4 3.9.9 5.6-5-2.6-5 2.6.9-5.6-4-3.9 5.6-.8z" />
    </Icon>
  ),
  studentInfo: (
    <Icon>
      <circle cx="12" cy="8.5" r="4" />
      <path d="M4.5 20c.8-3.8 3.9-6 7.5-6s6.7 2.2 7.5 6" />
    </Icon>
  ),
};

// 관리자에게만 보이는 아래 탭 (관리자 페이지 안의 탭들)
const ADMIN_TABS = [
  { view: 'attendance', label: '등원 확인' },
  { view: 'timetable', label: '학생 시간표 조회' },
  { view: 'conduct', label: '상벌점' },
  { view: 'studentInfo', label: '학생 정보 관리' },
];

const Layout = ({ user, isAdmin }) => {
  const handleLogout = async () => {
    // 이 기기만 로그아웃하고(예전에는 같은 코드로 들어온 다른 기기까지 모두 로그아웃됐어요),
    // 서버가 거절해도 이 브라우저에 남은 로그인 정보는 지운 뒤 로그인 화면으로 갑니다.
    await logoutHere(supabase.auth);
  };

  const location = useLocation();
  const onAdmin = location.pathname.startsWith('/admin');
  const adminView = onAdmin ? resolveAdminView(location.search) : null;
  const tabClass = (active) => (active ? 'glass-tab active' : 'glass-tab');

  // iOS처럼 아래로 스크롤하면 탭바를 작게 줄이고, 위로 올리거나 맨 위면 다시 펼칩니다.
  // (줄어든 모양은 휴대폰 폭에서만 CSS로 보여 줍니다)
  const [shrunk, setShrunk] = useState(false);
  useEffect(() => {
    setShrunk(false);
  }, [location.pathname, location.search]);
  useEffect(() => {
    let lastTarget = null;
    let lastY = 0;
    const onScroll = (e) => {
      const target = e.target === document || e.target === document.documentElement ? window : e.target;
      const y = target === window ? window.scrollY : target.scrollTop;
      if (target !== lastTarget) {
        lastTarget = target;
        lastY = y;
      }
      if (y < 24) setShrunk(false);
      else if (y > lastY + 6) setShrunk(true);
      else if (y < lastY - 6) setShrunk(false);
      else return;
      lastY = y;
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => document.removeEventListener('scroll', onScroll, { capture: true });
  }, []);
  const barClass = ['glass-tabbar', isAdmin && 'many', shrunk && 'shrunk'].filter(Boolean).join(' ');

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
      <main className={onAdmin ? 'app-content admin-content' : 'app-content'}>
        <Outlet />
      </main>
      {/* 메인 탭: 화면 아래 유리 느낌 탭바 */}
      <nav className={barClass} aria-label="메인 탭">
        <Link to="/" className={tabClass(!onAdmin)} aria-current={!onAdmin ? 'page' : undefined}>
          {ICONS.myTimetable}
          <span>내 시간표</span>
        </Link>
        {isAdmin && ADMIN_TABS.map((tab) => {
          const active = adminView === tab.view;
          return (
            <Link
              key={tab.view}
              to={`/admin?view=${tab.view}`}
              className={tabClass(active)}
              aria-current={active ? 'page' : undefined}
            >
              {ICONS[tab.view]}
              <span>{tab.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
};

export default Layout;

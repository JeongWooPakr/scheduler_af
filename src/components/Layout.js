import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Outlet, Link, useLocation } from 'react-router-dom';
import { supabase } from '../supabaseClient';
import { logoutHere } from '../sessionGuard';
import { IS_DEMO } from '../demoMode';
import { resolveAdminView } from './admin/adminViews';
import { smoothRectPath } from './glass/smoothCorners';
import { ease, prefersReducedMotion } from './glass/motion';
import { LG_FILTER_ID, makeDisplacementMap, supportsRefraction } from './glass/liquidGlass';
import './Layout.css';

// 모서리 부드러움 (0이면 원호, 클수록 직선에서 곡선으로 더 길게 이어짐)
const SMOOTHING = 0.6;
const MOVE_MS = 460;
const lerp = (a, b, t) => a + (b - a) * t;
const sameRect = (a, b) =>
  a && b && Math.abs(a.x - b.x) < 0.5 && Math.abs(a.y - b.y) < 0.5 && Math.abs(a.w - b.w) < 0.5 && Math.abs(a.h - b.h) < 0.5;

// 탭바 크기와 선택 표시 위치를 재고, 탭을 바꾸면 선택 표시를 베지어 곡선으로 옮깁니다.
function useGlassBar(navRef, activeKey) {
  const [geo, setGeo] = useState(null);
  const [ind, setInd] = useState(null);
  const indRef = useRef(null);
  const animRef = useRef(0);

  const target = useCallback(() => {
    const nav = navRef.current;
    const tab = nav && nav.querySelector('.glass-tab.active');
    if (!tab) return null;
    return { x: tab.offsetLeft, y: tab.offsetTop, w: tab.offsetWidth, h: tab.offsetHeight };
  }, [navRef]);

  const place = useCallback((r) => {
    indRef.current = r;
    setInd((prev) => (sameRect(prev, r) ? prev : r));
  }, []);

  const measure = useCallback(() => {
    const nav = navRef.current;
    if (!nav) return;
    const cs = window.getComputedStyle(nav);
    const w = nav.offsetWidth;
    const h = nav.offsetHeight;
    const R = Math.min(parseFloat(cs.borderTopLeftRadius) || 0, h / 2);
    const pad = parseFloat(cs.paddingTop) || 0;
    setGeo((prev) =>
      prev && prev.w === w && prev.h === h && prev.R === R && prev.pad === pad ? prev : { w, h, R, pad }
    );
    if (!animRef.current) place(target());
  }, [navRef, place, target]);

  useLayoutEffect(() => {
    const nav = navRef.current;
    if (!nav) return undefined;
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => measure());
    ro.observe(nav);
    nav.querySelectorAll('.glass-tab').forEach((t) => ro.observe(t));
    return () => ro.disconnect();
  }, [navRef, measure]);

  useLayoutEffect(() => {
    const to = target();
    const from = indRef.current;
    if (!to) return undefined;
    if (!from || !from.w || prefersReducedMotion()) {
      place(to);
      return undefined;
    }
    const start = performance.now();
    const dx = Math.abs(to.x - from.x);
    let raf = 0;
    const step = (now) => {
      const p = Math.min(1, (now - start) / MOVE_MS);
      const t = ease(p);
      const goal = target() || to;
      // 움직이는 동안 살짝 늘어났다 돌아옴 (물방울처럼)
      const stretch = Math.sin(Math.PI * p) * Math.min(18, dx * 0.12);
      const w = lerp(from.w, goal.w, t) + stretch;
      place({
        x: lerp(from.x, goal.x, t) - stretch / 2,
        y: lerp(from.y, goal.y, t) + stretch * 0.08,
        w,
        h: lerp(from.h, goal.h, t) - stretch * 0.16,
      });
      if (p < 1) {
        raf = requestAnimationFrame(step);
        animRef.current = raf;
      } else {
        animRef.current = 0;
        place(goal);
      }
    };
    raf = requestAnimationFrame(step);
    animRef.current = raf;
    return () => {
      cancelAnimationFrame(raf);
      animRef.current = 0;
    };
  }, [activeKey, target, place]);

  return { geo, ind };
}

// 크기가 멈췄을 때만 굴절 지도를 다시 그림
function useRefractionMap(geo, enabled) {
  const [map, setMap] = useState('');
  const key = geo ? `${geo.w}x${geo.h}r${geo.R}` : '';
  useEffect(() => {
    if (!enabled || !geo || !geo.w) return undefined;
    const id = setTimeout(() => setMap(makeDisplacementMap(geo.w, geo.h, geo.R)), 120);
    return () => clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key]);
  return map;
}

const GlassFilter = ({ geo, map }) => {
  if (!geo || !map) return null;
  const S = 26;
  const disp = (scale, result) => (
    <feDisplacementMap in="SourceGraphic" in2="map" scale={scale} xChannelSelector="R" yChannelSelector="G" result={result} />
  );
  return (
    <svg className="glass-defs" width="0" height="0" aria-hidden="true" focusable="false">
      <filter id={LG_FILTER_ID} x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
        <feImage href={map} x="0" y="0" width={geo.w} height={geo.h} preserveAspectRatio="none" result="map" />
        {disp(S, 'dr')}
      </filter>
    </svg>
  );
};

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
  const navRef = useRef(null);
  const activeKey = onAdmin ? adminView || 'admin' : 'my';
  const { geo, ind } = useGlassBar(navRef, activeKey);
  const [refract] = useState(supportsRefraction);
  const map = useRefractionMap(geo, refract);
  const hasInd = !!(geo && ind && ind.w);
  const barPath = geo ? smoothRectPath(geo.w, geo.h, geo.R, SMOOTHING) : '';
  const indR = geo ? Math.max(0, geo.R - geo.pad) : 0;

  const barClass = ['glass-tabbar', isAdmin && 'many', shrunk && 'shrunk', hasInd && 'has-ind', refract && map && 'refract']
    .filter(Boolean)
    .join(' ');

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
      <nav ref={navRef} className={barClass} aria-label="메인 탭">
        {/* 뒤 배경이 비쳐 보이는 유리 (모서리는 베지어 곡선 경로로 자름) */}
        <span className="glass-warp" aria-hidden="true" style={barPath ? { clipPath: `path('${barPath}')` } : undefined} />
        {geo && geo.w > 0 && (
          <svg className="glass-rim" width={geo.w} height={geo.h} viewBox={`0 0 ${geo.w} ${geo.h}`} aria-hidden="true" focusable="false">
            <defs>
              <linearGradient id="glass-sheen" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#fff" stopOpacity="0.5" />
                <stop offset="0.5" stopColor="#fff" stopOpacity="0.06" />
                <stop offset="1" stopColor="#fff" stopOpacity="0" />
              </linearGradient>
              <linearGradient id="glass-edge" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="#fff" stopOpacity="0.95" />
                <stop offset="0.55" stopColor="#fff" stopOpacity="0.3" />
                <stop offset="1" stopColor="#fff" stopOpacity="0.7" />
              </linearGradient>
            </defs>
            <path d={barPath} fill="url(#glass-sheen)" />
            <path
              d={smoothRectPath(geo.w - 1, geo.h - 1, Math.max(0, geo.R - 0.5), SMOOTHING, 0.5, 0.5)}
              fill="none"
              stroke="url(#glass-edge)"
              strokeWidth="1"
            />
            {/* 흰 화면 위에서도 유리 모양이 보이게 아주 옅은 테두리 (그림자 아님) */}
            <path
              d={smoothRectPath(geo.w - 1, geo.h - 1, Math.max(0, geo.R - 0.5), SMOOTHING, 0.5, 0.5)}
              className="glass-hairline"
            />
          </svg>
        )}
        {hasInd && (
          <svg
            className="glass-indicator"
            width={ind.w}
            height={ind.h}
            viewBox={`0 0 ${ind.w} ${ind.h}`}
            style={{ transform: `translate(${ind.x}px, ${ind.y}px)` }}
            aria-hidden="true"
            focusable="false"
          >
            <path d={smoothRectPath(ind.w, ind.h, indR, SMOOTHING)} className="glass-indicator-fill" />
            <path
              d={smoothRectPath(ind.w - 1, ind.h - 1, Math.max(0, indR - 0.5), SMOOTHING, 0.5, 0.5)}
              className="glass-indicator-edge"
            />
          </svg>
        )}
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
        {refract && <GlassFilter geo={geo} map={map} />}
      </nav>
    </div>
  );
};

export default Layout;

import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { CUTLINE } from './conductRules';
import { makeSeatFinder, seatTag } from '../../lib/studentName';
import './StudentInfo.css';
import { friendlyError } from '../../friendlyError';

// Awesome Manager 좌석 배치도를 그대로 그립니다. 좌석 위치는 AF의 seat_x / seat_y(픽셀)를 씁니다.
const SEAT_W = 74;
const SEAT_H = 56;
// 배치도는 화면 폭에 맞춰 자동으로 키우거나 줄입니다.
// 너무 작아지면 글자가 안 읽히므로 최소 배율 아래로는 줄이지 않고 옆으로 스크롤합니다.
const MIN_SCALE = 0.85;
const FIT_ALL_MIN_SCALE = 0.75; // fitAll(등원 확인 한눈에 보기)일 때 최소 배율
const MAX_SCALE = 2; // 넓은 화면에서 최대로 키우는 배율
const WIDE_MIN = 769; // 이 폭 이상이면 태블릿·PC로 봄
const WIDE_RESERVED_H = 300; // 머리글·버튼·아래 탭바가 차지하는 높이

// 하루 한 번 캐시 (cacheDaily). 브라우저 localStorage에 한국 날짜와 함께 저장합니다.
export const LAYOUT_CACHE_KEY = 'seatmap-layout:v1';
const kstDate = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
const readCachedLayout = () => {
  try {
    const saved = JSON.parse(window.localStorage.getItem(LAYOUT_CACHE_KEY) || 'null');
    if (saved?.date === kstDate() && saved.data?.seats?.length) return saved;
  } catch (e) {
    // 깨진 값이면 새로 받습니다.
  }
  return null;
};
const writeCachedLayout = (data) => {
  const saved = { date: kstDate(), fetchedAt: new Date().toISOString(), data };
  try {
    window.localStorage.setItem(LAYOUT_CACHE_KEY, JSON.stringify(saved));
  } catch (e) {
    // 저장 공간이 없으면 캐시 없이 씁니다.
  }
  return saved;
};

// 선택 props (등원 확인 탭에서 씀)
//   hint       : 도면 위 안내 문구 (없으면 상벌점용 기본 문구)
//   legend     : 범례 노드 (없으면 상벌점용 기본 범례)
//   liveState  : false면 AF 실시간 입실/외출 왼쪽 띠를 그리지 않음 (기본 true)
//   liveStates : Map(좌석 번호 → AF 좌석 상태 '입실'/'외출'/...). 있으면 왼쪽 띠를 배치도 대신 이 값으로 그림
//                (배치도는 하루 한 번 캐시라 상태가 지난 것일 수 있어서, 지금 받은 AF 상태를 따로 넘김)
//   cacheDaily : true면 배치도를 하루 한 번만 AF에서 받고, 그날은 저장해 둔 것을 씀 (새로고침 버튼은 강제로 받음)
//   pinned     : Map(학생 id → 좌석 번호). 이 학생들은 이름 매칭보다 먼저 그 좌석에 앉힘
//                (오늘 등원 확인에서 찾은 좌석. 캐시된 배치도의 이름이 하루 지난 것이어도 위치가 틀리지 않게)
//   student.label이 있으면 좌석에 그 이름을 보여 줍니다 (매칭은 student.name으로).
const SeatMap = ({
  students,
  seatNoById,
  managedIds,
  renderBadge,
  seatClass,
  selectedId,
  selectedSeatNo,
  onPick,
  onPickEmpty,
  hint,
  legend,
  liveState = true,
  liveStates,
  cacheDaily = false,
  pinned,
  fitAll = false, // true면 도면 전체가 화면 폭에 들어오게 더 작게 줄임 (한 눈에 보기)
}) => {
  const [layout, setLayout] = useState(null);
  const [fetchedAt, setFetchedAt] = useState(null); // cacheDaily일 때 배치도를 받은 시각
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [scale, setScale] = useState(1);
  const wrapRef = useRef(null);

  const load = useCallback(async (force = false) => {
    if (cacheDaily && !force) {
      const saved = readCachedLayout();
      if (saved) {
        setLayout(saved.data);
        setFetchedAt(saved.fetchedAt);
        return;
      }
    }
    setLoading(true);
    setError('');
    const { data, error: invokeError } = await supabase.functions.invoke('attendance-check', {
      body: { action: 'layout' },
    });
    setLoading(false);
    if (invokeError || data?.error) {
      let detail = data?.error || invokeError?.message;
      try {
        const body = await invokeError?.context?.json?.();
        if (body?.error) detail = body.error;
      } catch (e) {
        // 본문이 없으면 기본 메시지
      }
      setError(`좌석 배치도를 불러오지 못했습니다. ${friendlyError(detail)}`);
      return;
    }
    setLayout(data);
    if (cacheDaily) setFetchedAt(writeCachedLayout(data).fetchedAt);
  }, [cacheDaily]);

  useEffect(() => {
    load();
  }, [load]);

  // 좌석이 있는 방만 보이도록 도면을 잘라냅니다.
  const bounds = useMemo(() => {
    const seatList = layout?.seats || [];
    if (!seatList.length) return { x0: 0, y0: 0, w: 0, h: 0 };
    const seatRooms = new Set(seatList.map((s) => String(s.room)));
    const boxes = [
      ...seatList.map((s) => ({ x: s.x, y: s.y, w: SEAT_W, h: SEAT_H })),
      ...(layout.rooms || []).filter((r) => seatRooms.has(String(r.no))),
    ];
    const pad = 10;
    const x0 = Math.min(...boxes.map((b) => b.x)) - pad;
    const y0 = Math.min(...boxes.map((b) => b.y)) - pad;
    const x1 = Math.max(...boxes.map((b) => b.x + b.w)) + pad;
    const y1 = Math.max(...boxes.map((b) => b.y + b.h)) + pad;
    return { x0, y0, w: x1 - x0, h: y1 - y0 };
  }, [layout]);
  const at = (b) => ({ left: b.x - bounds.x0, top: b.y - bounds.y0 });

  // 화면 폭에 맞게 줄이기
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (!el || !bounds.w) return undefined;
    const min = fitAll ? FIT_ALL_MIN_SCALE : MIN_SCALE;
    const fit = () => {
      const byWidth = (el.clientWidth - 2) / bounds.w;
      // 넓은 화면에서 키울 때는 세로가 화면을 넘지 않을 만큼만 (줄일 때는 폭 기준)
      const byHeight = bounds.h ? (window.innerHeight * 0.8) / bounds.h : byWidth;
      let next = byWidth > 1 ? Math.min(byWidth, Math.max(1, byHeight)) : byWidth;
      // 태블릿·PC(769px 이상)의 한눈에 보기: 세로도 화면 안에 들어오게 맞춤 (휴대폰은 그대로)
      if (fitAll && window.innerWidth >= WIDE_MIN && bounds.h) {
        const byScreen = (window.innerHeight - WIDE_RESERVED_H) / bounds.h;
        next = Math.min(byWidth, byScreen);
      }
      setScale(Math.max(min, Math.min(MAX_SCALE, next)));
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    window.addEventListener('resize', fit);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', fit);
    };
  }, [bounds.w, bounds.h, fitAll]);

  // AF가 같은 좌석을 두 번 보내는 경우가 있어 방+번호로 한 번만 남깁니다.
  const seats = useMemo(() => {
    const seen = new Set();
    return (layout?.seats || []).filter((seat) => {
      const key = `${seat.room}|${seat.seatNo}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }, [layout]);

  // 좌석 → 학생. 한 학생은 배치도에 한 번만 나옵니다.
  // 1) AF에 실제로 앉아 있는 이름이 우선
  // 2) AF에서 비어 있는 좌석은 학생 정보의 좌석 번호로 채우되, 이미 이름으로 자리를 찾은 학생은 빼고
  const studentBySeat = useMemo(() => {
    const findSeat = makeSeatFinder(seats, students.map((s) => s.name));
    const map = new Map();
    const placed = new Set();
    // 0) 오늘 확인된 좌석 번호가 있는 학생
    if (pinned) {
      students.forEach((s) => {
        const no = Number(pinned.get(s.id));
        if (no && !map.has(no)) {
          map.set(no, s);
          placed.add(s.id);
        }
      });
    }
    students.forEach((s) => {
      if (placed.has(s.id)) return;
      const seat = findSeat(s.name, seatNoById.get(s.id));
      if (seat && !map.has(seat.seatNo)) {
        map.set(seat.seatNo, s);
        placed.add(s.id);
      }
    });
    const bySeatNo = new Map();
    students.forEach((s) => {
      const no = seatNoById.get(s.id) || seatTag(s.name);
      if (no && !placed.has(s.id) && !bySeatNo.has(Number(no))) bySeatNo.set(Number(no), s);
    });
    seats.forEach((seat) => {
      if (seat.name || map.has(seat.seatNo)) return;
      const st = bySeatNo.get(seat.seatNo);
      if (st && !placed.has(st.id)) {
        map.set(seat.seatNo, st);
        placed.add(st.id);
      }
    });
    return map;
  }, [seats, students, seatNoById, pinned]);

  if (error)
    return (
      <div className="seatmap-status">
        <p className="info-message">{error}</p>
        <button className="info-btn secondary small" onClick={() => load(true)}>
          다시 시도
        </button>
      </div>
    );
  if (!layout) return <p className="info-message subtle">좌석 배치도를 불러오는 중입니다...</p>;

  return (
    <div className="seatmap">
      <div className="seatmap-tools">
        {(hint ?? '좌석을 누르면 벌점을 주거나 관리형으로 지정할 수 있어요. 빈 좌석을 누르면 학생을 앉힐 수 있어요.') && (
          <span className="info-message subtle">
            {hint ?? '좌석을 누르면 벌점을 주거나 관리형으로 지정할 수 있어요. 빈 좌석을 누르면 학생을 앉힐 수 있어요.'}
          </span>
        )}
        <span className="seatmap-refresh">
          {cacheDaily && fetchedAt && (
            <span className="info-message subtle" title="좌석 배치도는 하루 한 번 받아 옵니다">
              {`배치도 ${new Date(fetchedAt).toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit',
                timeZone: 'Asia/Seoul',
              })}`}
            </span>
          )}
          <button className="info-btn secondary small" onClick={() => load(true)} disabled={loading}>
            {loading ? '불러오는 중…' : '새로고침'}
          </button>
        </span>
      </div>
      <div className="seatmap-scroll" ref={wrapRef}>
        <div className="seatmap-sizer" style={{ width: bounds.w * scale, height: bounds.h * scale }}>
          <div
            className="seatmap-canvas"
            style={{ width: bounds.w, height: bounds.h, transform: `scale(${scale})` }}
          >
            {(layout.rooms || []).map((b, i) => (
              <div key={`r${i}`} className="seatmap-room" style={{ ...at(b), width: b.w, height: b.h }} />
            ))}
            {(layout.walls || []).map((b, i) => (
              <div key={`w${i}`} className="seatmap-wall" style={{ ...at(b), width: b.w, height: b.h }} />
            ))}
            {(layout.etc || []).map((b, i) => (
              <div key={`e${i}`} className="seatmap-etc" style={{ ...at(b), width: b.w, height: b.h }}>
                {b.name}
              </div>
            ))}
            {seats.map((seat) => {
              const student = studentBySeat.get(seat.seatNo);
              const managed = !!student && !!managedIds?.has(student.id);
              const canPickEmpty = !student && !!onPickEmpty;
              const cls = ['seatmap-seat'];
              if (!student) {
                cls.push(seat.name ? 'unknown' : 'empty');
                if (canPickEmpty) cls.push('pickable');
                if (seat.seatNo === selectedSeatNo) cls.push('selected');
              } else {
                const extra = seatClass?.(student);
                if (extra) cls.push(extra);
                if (managed) cls.push('managed');
                if (student.id === selectedId) cls.push('selected');
              }
              // 왼쪽 띠 = Awesome Manager 실제 좌석 상태 (입실 초록, 외출 주황)
              const live = liveStates ? liveStates.get(seat.seatNo) : liveState ? seat.state : '';
              if (live === '입실') cls.push('in');
              else if (live === '외출') cls.push('out');
              return (
                <button
                  key={`${seat.room}|${seat.seatNo}`}
                  data-seat={seat.seatNo}
                  type="button"
                  className={cls.join(' ')}
                  style={{ ...at(seat), width: SEAT_W, height: SEAT_H }}
                  disabled={!student && !canPickEmpty}
                  title={
                    student
                      ? `${seat.seatNo}번 ${student.label || student.name}${managed ? ' (관리형)' : ''}`
                      : seat.name
                        ? `${seat.seatNo}번 ${seat.name} (명단에 없음)`
                        : `${seat.seatNo}번 빈 좌석`
                  }
                  onClick={() => (student ? onPick(student, seat) : canPickEmpty && onPickEmpty(seat))}
                >
                  <span className="seat-no">{seat.seatNo}</span>
                  {managed && <span className="seat-managed">관리</span>}
                  <span className="seat-name">{student?.label || student?.name || seat.name || ''}</span>
                  {student && <span className="seat-badge">{renderBadge?.(student)}</span>}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      {legend ?? (
      <div className="seatmap-legend">
        <span>
          <i className="lg in" /> 입실
        </span>
        <span>
          <i className="lg out" /> 외출
        </span>
        <span>
          <i className="lg managed" /> 관리형
        </span>
        <span>
          <i className="lg warn" /> 벌점 {CUTLINE / 2}점 이상
        </span>
        <span>
          <i className="lg over" /> 커트라인 초과
        </span>
      </div>
      )}
    </div>
  );
};

export default SeatMap;

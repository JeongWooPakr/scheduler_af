import React, { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import Pager, { usePaged } from './Pager';

// 오늘 등원 현황판: 관리형 학생 전원을 한 표로, 09:10 · 13:40 · 19:10 · 지금 상태를 한눈에 봅니다.
// 구글 시트에서 "등원"으로 보이던 학생 = 이 표의 "등원 대상".

const SLOTS = [
  { key: 'morning', time: '09:10' },
  { key: 'lunch', time: '13:40' },
  { key: 'dinner', time: '19:10' },
];
const REFRESH_MS = 2 * 60 * 1000;

const kstNow = () => {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return { date: d.toISOString().slice(0, 10), dow: d.getUTCDay(), minutes: d.getUTCHours() * 60 + d.getUTCMinutes() };
};
const toMin = (t) => {
  const [h, m] = (t || '0:0').split(':').map(Number);
  return h * 60 + (m || 0);
};
// 의무 자습: 월~토 09:00~22:00
const inStudyHours = (k) => k.dow !== 0 && k.minutes >= 9 * 60 && k.minutes < 22 * 60;
const isAway = (r) => r === '외부일정' || r === '예외';

// 서버에 board가 아직 없으면(예전 함수) 세 시각을 check로 따로 받아 합칩니다.
const loadRows = async () => {
  const { data, error } = await supabase.functions.invoke('attendance-check', { body: { action: 'board' } });
  if (error || data?.error) throw new Error(data?.error || error.message);
  if (data?.times) return data;

  // 예전 함수는 action을 모르고 "지금" 기준 확인 결과를 돌려줍니다 (기록은 안 남김).
  const parts = await Promise.all(
    SLOTS.map(async (s) => {
      const res = await supabase.functions.invoke('attendance-check', { body: { time: s.time, slot: s.key } });
      if (res.error || res.data?.error) throw new Error(res.data?.error || res.error.message);
      return [s.key, res.data];
    })
  );
  const bySlot = Object.fromEntries(parts.map(([key, d]) => [key, new Map(d.rows.map((r) => [r.user_id, r]))]));
  const pick = (r) => (r ? { result: r.result, busy_title: r.busy_title, exception_reason: r.exception_reason } : null);
  return {
    date: data.date,
    day: data.day,
    now: data.time,
    rows: data.rows.map((r) => ({
      ...r,
      slots: {
        ...Object.fromEntries(SLOTS.map((s) => [s.key, pick(bySlot[s.key].get(r.user_id))])),
        now: pick(r),
      },
    })),
  };
};

const BADGE = {
  등원: ['b-in', '입실'],
  미등원: ['b-miss', '미입실'],
  외출: ['b-out', '외출'],
  좌석없음: ['b-muted', '좌석?'],
};

const Cell = ({ cell, slotMin, nowMin, record, late }) => {
  if (!cell) return <span className="b b-faint">–</span>;
  if (isAway(cell.result)) {
    const text = cell.busy_title || cell.exception_reason || cell.result;
    return (
      <span className="b b-away" title={text}>
        {text}
      </span>
    );
  }
  let main;
  if (slotMin > nowMin) main = <span className="b b-soon">등원 예정</span>;
  else if (record) {
    const [tone, label] = BADGE[record] || ['b-muted', record];
    main = <span className={`b ${tone}`}>{label}</span>;
  } else main = <span className="b b-faint">대상</span>;
  return (
    <>
      {main}
      {late && <span className="b b-late">지각</span>}
    </>
  );
};

const AttendanceBoard = ({ lateVersion = 0 }) => {
  const [board, setBoard] = useState(null);
  const [late, setLate] = useState(new Map()); // user_id → Set(slot)
  const [records, setRecords] = useState(new Map()); // `${user_id}|${slot}` → 마지막 결과
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState(null);
  const [search, setSearch] = useState('');
  const [updatedAt, setUpdatedAt] = useState('');
  const busyRef = useRef(false);

  const loadMarks = useCallback(async (date) => {
    const [{ data: points }, { data: checks }] = await Promise.all([
      supabase.from('student_points').select('user_id, check_slot').eq('kind', '지각').eq('occurred_on', date),
      supabase
        .from('attendance_checks')
        .select('user_id, slot, result')
        .eq('check_date', date)
        .order('checked_at', { ascending: true }),
    ]);
    const lateMap = new Map();
    (points || []).forEach((p) => {
      if (!lateMap.has(p.user_id)) lateMap.set(p.user_id, new Set());
      lateMap.get(p.user_id).add(p.check_slot || 'any');
    });
    setLate(lateMap);
    const rec = new Map();
    (checks || []).forEach((c) => rec.set(`${c.user_id}|${c.slot}`, c.result));
    setRecords(rec);
  }, []);

  const refresh = useCallback(async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setLoading(true);
    setError('');
    try {
      const data = await loadRows();
      setBoard(data);
      await loadMarks(data.date || kstNow().date);
      setUpdatedAt(data.now || '');
    } catch (e) {
      setError(e.message || String(e));
    } finally {
      busyRef.current = false;
      setLoading(false);
    }
  }, [loadMarks]);

  useEffect(() => {
    refresh();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') refresh();
    }, REFRESH_MS);
    return () => clearInterval(id);
  }, [refresh]);

  // 지각 처리 후에는 지각 표시만 다시 읽습니다.
  useEffect(() => {
    if (lateVersion && board) loadMarks(board.date || kstNow().date);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lateVersion]);

  const k = kstNow();
  const nowMin = board?.now ? toMin(board.now) : k.minutes;
  const studying = inStudyHours({ dow: k.dow, minutes: nowMin });
  const rows = board?.rows || [];
  const nowOf = (r) => r.slots?.now?.result || r.result;
  const isExpected = (r) => studying && !isAway(nowOf(r));
  const isMissing = (r) => isExpected(r) && nowOf(r) === '미등원';

  const FILTERS = [
    { key: 'missing', label: '지금 와야 하는데 없음', tone: 'danger', match: isMissing },
    { key: 'expected', label: '지금 등원 대상', tone: '', match: isExpected },
    { key: 'in', label: '입실', tone: 'ok', match: (r) => nowOf(r) === '등원' },
    { key: 'out', label: '외출', tone: 'warn', match: (r) => nowOf(r) === '외출' },
    { key: 'away', label: '외부일정', tone: 'muted', match: (r) => isAway(nowOf(r)) },
    { key: 'all', label: '전체', tone: '', match: () => true },
  ];
  const missingCount = rows.filter(isMissing).length;
  const activeKey = filter || (missingCount ? 'missing' : 'all');
  const active = FILTERS.find((f) => f.key === activeKey);
  const keyword = search.trim().toLowerCase();

  const list = rows
    .filter(active.match)
    .filter((r) => !keyword || (r.name || '').toLowerCase().includes(keyword) || String(r.seat_no ?? '').includes(keyword))
    .sort((a, b) => Number(isMissing(b)) - Number(isMissing(a)) || (a.seat_no ?? 999) - (b.seat_no ?? 999));
  const paged = usePaged(list, `${activeKey}|${keyword}`);

  return (
    <section className="att-board">
      <div className="att-board-head">
        <h3>오늘 등원 현황</h3>
        <span className="att-board-meta">
          {board ? `${board.date.slice(5).replace('-', '/')} (${board.day}) ${updatedAt} 기준 · 2분마다 새로고침` : ''}
        </span>
        <button className="info-btn secondary" onClick={refresh} disabled={loading}>
          {loading ? '불러오는 중…' : '새로고침'}
        </button>
      </div>
      <p className="info-message subtle">구글 시트에서 "등원"으로 보이는 학생 = 이 표의 "등원 대상"(외부 일정이 없는 시간)이에요.</p>
      {!studying && board && <p className="info-message subtle">지금은 의무 자습 시간(월~토 09:00~22:00)이 아니라 빨간 표시는 하지 않아요.</p>}
      {error && <p className="info-message error">현황판을 불러오지 못했어요: {error}</p>}

      {board && (
        <>
          <div className="chip-row">
            {FILTERS.map((f) => {
              const count = rows.filter(f.match).length;
              if (f.key === 'out' && !count) return null;
              return (
                <button
                  key={f.key}
                  className={`att-chip ${f.tone} ${activeKey === f.key ? 'active' : ''}`}
                  onClick={() => setFilter(f.key)}
                >
                  {f.label} <b>{count}</b>
                </button>
              );
            })}
          </div>
          <input
            type="search"
            className="student-search-input info-search"
            placeholder="이름·좌석 검색"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          <div className="att-board-scroll">
            <table className="att-board-table">
              <thead>
                <tr>
                  <th>좌석</th>
                  <th>이름</th>
                  {SLOTS.map((s) => (
                    <th key={s.key}>{s.time}</th>
                  ))}
                  <th>지금</th>
                </tr>
              </thead>
              <tbody>
                {paged.items.map((r) => {
                  const lateSet = late.get(r.user_id);
                  const nowCell = r.slots?.now || { result: r.result, busy_title: r.busy_title, exception_reason: r.exception_reason };
                  const [tone, label] = BADGE[nowCell.result] || ['b-away', nowCell.busy_title || nowCell.exception_reason || nowCell.result];
                  return (
                    <tr key={r.user_id} className={isMissing(r) ? 'row-missing' : ''}>
                      <td className="c-seat">{r.seat_no ?? '–'}</td>
                      <td className="c-name">{r.name}</td>
                      {SLOTS.map((s) => (
                        <td key={s.key}>
                          <Cell
                            cell={r.slots?.[s.key]}
                            slotMin={toMin(s.time)}
                            nowMin={nowMin}
                            record={records.get(`${r.user_id}|${s.key}`)}
                            late={lateSet?.has(s.key)}
                          />
                        </td>
                      ))}
                      <td>
                        <span className={`b ${tone === 'b-miss' && !studying ? 'b-faint' : tone}`} title={label}>
                          {label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {list.length === 0 && <p className="info-message subtle">{activeKey === 'missing' ? '지금 없는 학생이 없어요.' : '해당 학생 없음'}</p>}
          </div>
          <Pager {...paged} />
        </>
      )}
    </section>
  );
};

export default AttendanceBoard;

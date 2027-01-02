import React, { useCallback, useEffect, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { PENALTY_POINTS } from './conductRules';
import StudentConduct from './StudentConduct';
import AttendanceBoard from './AttendanceBoard';
import Pager, { usePaged } from './Pager';
import './StudentInfo.css';
import { friendlyError } from '../../friendlyError';

// 확인 시각 (교시 시작 + 10분 여유)
// 방학 의무 자습: 월~토 09:00~22:00. 0교시(08:00)는 확인하지 않습니다. 일요일은 의무 자습이 없습니다.
const PRESETS = [
  { slot: 'morning', label: '아침 09:10', time: '09:10' },
  { slot: 'lunch', label: '점심 후 13:40', time: '13:40' },
  { slot: 'dinner', label: '저녁 후 19:10', time: '19:10' },
];


const GROUPS = [
  { key: '미등원', title: '미등원', tone: 'danger' },
  { key: '외출', title: '외출 중', tone: 'warn' },
  { key: '좌석없음', title: '좌석 못 찾음', tone: 'muted' },
];

// 요약 칸을 누르면 해당 명단만 보여 줍니다.
const FILTERS = [
  { key: 'expected', label: '등원 대상', tone: '', match: (r) => r.result !== '외부일정' && r.result !== '예외' },
  { key: '등원', label: '등원', tone: 'ok', match: (r) => r.result === '등원' },
  { key: '미등원', label: '미등원', tone: 'danger', match: (r) => r.result === '미등원' },
  { key: '외출', label: '외출', tone: 'warn', match: (r) => r.result === '외출' },
  { key: '외부일정', label: '외부 일정', tone: 'muted', match: (r) => r.result === '외부일정' },
  { key: '예외', label: '예외', tone: 'muted', match: (r) => r.result === '예외' },
  { key: '좌석없음', label: '좌석 못 찾음', tone: 'muted', match: (r) => r.result === '좌석없음' },
];

// 지각 체크가 가능한 결과
const MARKABLE = ['미등원', '외출'];

// 확인 시각을 교시 구간으로 묶습니다. 같은 구간 안에서는 지각을 한 번만 기록합니다.
const PERIOD_LABEL = { morning: '아침', lunch: '점심 후', dinner: '저녁 후' };
const periodOf = (slot, time) => {
  if (PERIOD_LABEL[slot]) return slot;
  const [h, m] = (time || '00:00').split(':').map(Number);
  const minutes = h * 60 + (m || 0);
  if (minutes < 13 * 60 + 30) return 'morning';
  if (minutes < 19 * 60) return 'lunch';
  return 'dinner';
};

const todayKst = () => new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);

// 등원 확인 화면: 한 번 확인한 결과를 "좌석"(배치도)과 "목록" 두 보기로 봅니다. 탭은 그대로, 보기만 바뀝니다.
const VIEW_KEY = 'attendance-view';
const readView = () => {
  try {
    return window.localStorage.getItem(VIEW_KEY) === 'list' ? 'list' : 'seats';
  } catch (e) {
    return 'seats';
  }
};

const AttendanceCheck = ({ students = [], onOpenRecords }) => {
  const [view, setViewState] = useState(readView);
  const setView = (next) => {
    setViewState(next);
    try {
      window.localStorage.setItem(VIEW_KEY, next);
    } catch (e) {
      // 저장 못 해도 괜찮음
    }
  };
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [history, setHistory] = useState([]);
  const [lateCounts, setLateCounts] = useState({}); // 교시별 지각 처리 수
  const [selected, setSelected] = useState(null);
  const [lateIds, setLateIds] = useState(new Set());
  const [lateMessage, setLateMessage] = useState('');
  const [lateDone, setLateDone] = useState(new Set()); // 이 교시에 이미 지각 처리된 학생
  const [activeSlot, setActiveSlot] = useState(null);
  const [listSearch, setListSearch] = useState('');
  const [lateVersion, setLateVersion] = useState(0); // 지각 처리하면 현황판이 다시 읽음

  const loadLateDone = useCallback(async (date, period) => {
    const { data } = await supabase
      .from('student_points')
      .select('user_id')
      .eq('kind', '지각')
      .eq('occurred_on', date)
      .eq('check_slot', period);
    const done = new Set((data || []).map((r) => r.user_id));
    setLateDone(done);
    return done;
  }, []);

  const loadHistory = useCallback(async () => {
    // 두 목록을 한꺼번에 읽습니다 (예전에는 하나 끝나고 다음 하나)
    const [{ data }, { data: lates }] = await Promise.all([
      supabase
        .from('attendance_checks')
        .select('checked_at, check_time, slot, student_name, seat_no, result')
        .eq('check_date', todayKst())
        .order('checked_at', { ascending: true }),
      supabase
        .from('student_points')
        .select('check_slot')
        .eq('kind', '지각')
        .eq('occurred_on', todayKst()),
    ]);
    setHistory(data || []);
    setLateCounts(
      (lates || []).reduce((acc, r) => ({ ...acc, [r.check_slot]: (acc[r.check_slot] || 0) + 1 }), {})
    );
  }, []);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  // 탭을 열면 바로 "지금" 기준으로 확인해서 좌석표를 먼저 보여 줍니다. (기록은 남기지 않음)
  useEffect(() => {
    runCheck(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const runCheck = async (preset) => {
    setLoading(true);
    setError('');
    setActiveSlot(preset ? preset.slot : 'manual');
    // 09:10 · 13:40 · 19:10 버튼은 확인 기록을 남깁니다 (같은 교시를 다시 누르면 마지막 확인만 보여 줌)
    const body = preset ? { time: preset.time, slot: preset.slot, record: true } : { slot: 'manual' };
    const { data, error: invokeError } = await supabase.functions.invoke('attendance-check', { body });
    setLoading(false);
    if (invokeError || data?.error) {
      setError(friendlyError(data?.error || invokeError));
      return;
    }
    setResult(data);
    if (preset) loadHistory();
    setSelected(null);
    setLateIds(new Set());
    setLateMessage('');
    loadLateDone(data.date || todayKst(), periodOf(data.slot, data.time));
  };

  // 좌석 보기에서 지각을 주거나 되돌렸을 때
  const onLateChange = useCallback((id, done) => {
    setLateDone((prev) => {
      const next = new Set(prev);
      if (done) next.add(id);
      else next.delete(id);
      return next;
    });
  }, []);

  const toggleLate = (id) => {
    setLateIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // 표 머리의 전체 선택: 표 안의 선택 가능한 학생을 한꺼번에 켜거나 끕니다.
  const setLateMany = (ids, on) => {
    setLateIds((prev) => {
      const next = new Set(prev);
      ids.forEach((id) => (on ? next.add(id) : next.delete(id)));
      return next;
    });
  };

  // 체크한 미등원·외출 학생을 지각으로 표시 (같은 교시에 이미 지각이면 건너뜀)
  const markLate = async () => {
    const period = periodOf(result?.slot, result?.time);
    const ids = [...lateIds];
    if (!ids.length) return;
    // eslint-disable-next-line no-alert
    if (!window.confirm(`${ids.length}명을 지각으로 표시하겠습니까? (벌점 ${PENALTY_POINTS['지각']}점씩)`)) return;
    const date = result?.date || todayKst();
    const { data: existing } = await supabase
      .from('student_points')
      .select('user_id')
      .eq('kind', '지각')
      .eq('occurred_on', date)
      .eq('check_slot', period)
      .in('user_id', ids);
    const already = new Set((existing || []).map((r) => r.user_id));
    const toInsert = ids.filter((id) => !already.has(id));
    if (toInsert.length) {
      const { error: insertError } = await supabase.from('student_points').insert(
        toInsert.map((id) => ({
          user_id: id,
          kind: '지각',
          points: PENALTY_POINTS['지각'],
          note: `${PERIOD_LABEL[period]} ${result?.time || ''} 등원 확인`,
          occurred_on: date,
          check_slot: period,
        }))
      );
      if (insertError) {
        setLateMessage(`지각 기록 실패: ${friendlyError(insertError)}`);
        return;
      }
    }
    setLateIds(new Set());
    setLateDone((prev) => new Set([...prev, ...ids]));
    setLateVersion((v) => v + 1);
    loadHistory();
    setLateMessage(
      `${toInsert.length}명 지각 처리했습니다.${already.size ? ` (${already.size}명은 이 교시에 이미 지각으로 기록돼 있어 건너뜀)` : ''}`
    );
  };

  // 지각 취소: 그 학생의 오늘 이 교시 지각 기록을 지웁니다.
  const cancelLate = async (id) => {
    const period = periodOf(result?.slot, result?.time);
    const date = result?.date || todayKst();
    const name = (result?.rows || []).find((r) => r.user_id === id)?.name || '';
    const label = PRESETS.find((p) => p.slot === period)?.time || PERIOD_LABEL[period];
    // eslint-disable-next-line no-alert
    if (!window.confirm(`${name} 학생의 ${label} 지각을 지우시겠습니까?`)) return;
    const { data: found, error: findError } = await supabase
      .from('student_points')
      .select('id')
      .eq('kind', '지각')
      .eq('occurred_on', date)
      .eq('check_slot', period)
      .eq('user_id', id);
    let error = findError;
    for (const rec of found || []) {
      if (error) break;
      // eslint-disable-next-line no-await-in-loop
      ({ error } = await supabase.from('student_points').delete().eq('id', rec.id));
    }
    if (error) {
      setLateMessage(`지각 취소 실패: ${friendlyError(error)}`);
      return;
    }
    setLateDone((prev) => {
      const next = new Set(prev);
      next.delete(id);
      return next;
    });
    setLateVersion((v) => v + 1);
    loadHistory();
    setLateMessage(`${name} 학생의 ${label} 지각을 지웠습니다.`);
  };

  const rows = result?.rows || [];
  const keyword = listSearch.trim().toLowerCase();
  const matchesSearch = (r) =>
    !keyword || (r.name || '').toLowerCase().includes(keyword) || String(r.seat_no ?? '').includes(keyword);
  const expected = rows.filter((r) => r.result !== '외부일정' && r.result !== '예외');
  const present = expected.filter((r) => r.result === '등원');
  const selectedFilter = FILTERS.find((f) => f.key === selected);

  // 오늘 교시별 확인 기록: 교시마다 마지막으로 확인한 회차만
  const lastRunAt = history.reduce((acc, row) => ({ ...acc, [row.slot]: row.checked_at }), {});
  const historyByRun = history
    .filter((row) => PERIOD_LABEL[row.slot] && row.checked_at === lastRunAt[row.slot])
    .reduce((acc, row) => {
      if (!acc[row.slot]) acc[row.slot] = { time: row.check_time, total: 0, missing: [] };
      acc[row.slot].total += 1;
      if (row.result === '미등원') acc[row.slot].missing.push(`${row.seat_no ?? '-'} ${row.student_name}`);
      return acc;
    }, {});

  return (
    <div className={view === 'seats' ? 'info-page att-wide' : 'info-page'}>
      <div className="page-head">
        <h2>등원 확인</h2>
        <div className="seg seg-view" role="tablist" aria-label="보기">
          <button role="tab" aria-selected={view === 'seats'} className={view === 'seats' ? 'active' : ''} onClick={() => setView('seats')}>
            좌석
          </button>
          <button role="tab" aria-selected={view === 'list'} className={view === 'list' ? 'active' : ''} onClick={() => setView('list')}>
            목록
          </button>
        </div>
      </div>
      <div className="seg seg-time" role="group" aria-label="확인 시각">
        <button className={activeSlot === 'manual' ? 'active' : ''} onClick={() => runCheck(null)} disabled={loading}>
          지금
        </button>
        {PRESETS.map((preset) => (
          <button
            key={preset.slot}
            className={activeSlot === preset.slot ? 'active' : ''}
            onClick={() => runCheck(preset)}
            disabled={loading}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {loading && <p className="info-message subtle">확인 중…</p>}
      {error && (
        <p className="info-message error" role="alert">
          확인하지 못했어요. {error}{' '}
          <button type="button" className="info-btn small secondary" onClick={() => runCheck(null)} disabled={loading}>
            다시 시도
          </button>
        </p>
      )}

      {result && (
        <>
          <div className="chip-row">
            {FILTERS.map((f) => {
              const count = rows.filter(f.match).length;
              if (!count && ['외출', '좌석없음', '예외'].includes(f.key)) return null;
              return (
                <button
                  key={f.key}
                  className={`att-chip ${f.tone} ${selected === f.key ? 'active' : ''}`}
                  onClick={() => {
                    // 좌석 보기에서 숫자를 누르면 같은 화면에서 그 명단으로 넘어갑니다.
                    if (view === 'seats') {
                      setSelected(f.key);
                      setView('list');
                    } else setSelected(selected === f.key ? null : f.key);
                  }}
                >
                  {f.label} <b>{count}</b>
                </button>
              );
            })}
          </div>
          {view === 'seats' && (
            <StudentConduct
              mode="seats"
              embedded
              students={students}
              attendance={result}
              lateDone={lateDone}
              onLateChange={onLateChange}
              onOpenRecords={onOpenRecords}
              onShowMissingList={() => {
                setSelected(null);
                setView('list');
              }}
              checkedIds={lateIds}
              onToggleCheck={toggleLate}
              onClearChecks={() => setLateIds(new Set())}
              onMarkLate={markLate}
              onCancelLate={cancelLate}
            />
          )}
          {view === 'seats' && lateMessage && <p className="info-message">{lateMessage}</p>}
          {view !== 'seats' && (
          <>
          <AttendanceBoard lateVersion={lateVersion} />
          <input
            type="search"
            className="student-search-input info-search"
            placeholder="이름·좌석 검색"
            value={listSearch}
            onChange={(e) => setListSearch(e.target.value)}
          />
          {keyword &&
            !(selectedFilter ? rows.filter(selectedFilter.match) : rows.filter((r) => GROUPS.some((g) => g.key === r.result)))
              .some(matchesSearch) && <p className="info-message subtle">검색 결과 없음</p>}

          {selectedFilter ? (
            <AttendanceTable
              groupLabel={selectedFilter.label}
              resetKey={`${selected}|${keyword}`}
              title={`${selectedFilter.label} (${rows.filter(selectedFilter.match).length})`}
              tone={selectedFilter.tone}
              list={rows.filter(selectedFilter.match).filter(matchesSearch)}
              lateIds={lateIds}
              lateDone={lateDone}
              onToggleLate={toggleLate}
              onSetLateMany={setLateMany}
              onCancelLate={cancelLate}
              showResult={selectedFilter.key === 'expected'}
            />
          ) : (
            GROUPS.map((group) => {
              const list = rows.filter((r) => r.result === group.key).filter(matchesSearch);
              if (!list.length) return null;
              return (
                <AttendanceTable
                  key={group.key}
                  groupLabel={group.key}
                  resetKey={keyword}
                  title={`${group.title} (${list.length})`}
                  tone={group.tone}
                  list={list}
                  lateIds={lateIds}
                  lateDone={lateDone}
                  onToggleLate={toggleLate}
                  onSetLateMany={setLateMany}
                  onCancelLate={cancelLate}
                />
              );
            })
          )}

          {lateIds.size > 0 && (
            <div className="late-bar">
              <span>{lateIds.size}명 선택됨</span>
              <button className="info-btn secondary" onClick={() => setLateIds(new Set())}>
                취소
              </button>
              <button className="info-btn danger-btn" onClick={markLate}>
                선택한 {lateIds.size}명 지각 처리 (+{PENALTY_POINTS['지각']})
              </button>
            </div>
          )}
          {lateMessage && <p className="info-message">{lateMessage}</p>}

          {expected.length > 0 && expected.length === present.length && (
            <p className="info-message">모두 등원했어요.</p>
          )}
          </>
          )}
        </>
      )}


      {view === 'list' && (
      <section className="att-history">
        <h3>오늘 교시별 확인 기록</h3>
        {Object.keys(historyByRun).length === 0 ? (
          <p className="info-message subtle">아직 기록 없음</p>
        ) : (
          <ul>
            {PRESETS.filter((p) => historyByRun[p.slot]).map((p) => [p.slot, historyByRun[p.slot]]).map(([slot, info]) => (
              <li key={slot}>
                <strong>{info.time}</strong> · 대상 {info.total}명 · 미등원 {info.missing.length}명 · 지각 처리{' '}
                {lateCounts[slot] || 0}명
                {info.missing.length > 0 && <div className="att-missing">{info.missing.join(', ')}</div>}
              </li>
            ))}
          </ul>
        )}
      </section>
      )}
    </div>
  );
};

// 좌석 색 (좌석 · 상벌점 탭에서 씀)
//   등원 → 초록, 미등원 → 빨강, 외출 → 주황, 학원·다른 일정/예외 → 색 없음(흰색)
const SEAT_TONE = { 등원: 'att-in', 미등원: 'att-missing', 외출: 'att-out', 외부일정: 'att-away', 예외: 'att-away' };

// 명단: 한 줄에 [지각 체크] [좌석] [이름 · 일정] [전화] — 좌석 번호와 이름이 붙어 한눈에 읽히게
const AttendanceTable = ({ title, groupLabel = '', resetKey = '', tone, list, lateIds, lateDone, onToggleLate, onSetLateMany, onCancelLate, showResult = false }) => {
  const canMark = list.some((r) => MARKABLE.includes(r.result));
  const selectable = list.filter((r) => MARKABLE.includes(r.result) && !lateDone.has(r.user_id)).map((r) => r.user_id);
  const allChecked = selectable.length > 0 && selectable.every((id) => lateIds.has(id));
  const someChecked = selectable.some((id) => lateIds.has(id));
  const checkedCount = selectable.filter((id) => lateIds.has(id)).length;
  // 한 페이지 10명. 전체 선택은 페이지와 상관없이 묶음 전원
  const paged = usePaged(list, resetKey);
  return (
    <section className={`att-group ${tone}`}>
      <div className="att-group-head">
        <h3>{title}</h3>
        {canMark && selectable.length > 0 && (
          <button
            type="button"
            className={`info-btn secondary late-all-btn${someChecked ? ' on' : ''}`}
            onClick={() => onSetLateMany(selectable, !allChecked)}
          >
            {allChecked ? `${groupLabel} 전체 해제` : `${groupLabel} 전체 선택`}
          </button>
        )}
        {checkedCount > 0 && <span className="late-count">{checkedCount}명 선택됨</span>}
      </div>
      {list.length === 0 ? (
        <p className="info-message subtle">없음</p>
      ) : (
        <ul className={`att-list ${canMark ? 'markable' : ''}`}>
          {paged.items.map((r) => {
            const markable = MARKABLE.includes(r.result);
            const done = markable && lateDone.has(r.user_id);
            const sub = [
              showResult ? r.result : '',
              r.busy_title || r.exception_reason,
              r.af_name && r.af_name !== r.name ? `좌석 이름 ${r.af_name}` : '',
            ]
              .filter(Boolean)
              .join(' · ');
            const Row = markable && !done ? 'label' : 'div';
            return (
              <li key={r.user_id} className={lateIds.has(r.user_id) ? 'picked' : ''}>
                <Row className="att-row">
                  {canMark && (
                    <span className="att-row-check">
                      {markable &&
                        (done ? (
                          <span className="late-done">
                            지각
                            {onCancelLate && (
                              <button type="button" className="late-cancel" onClick={() => onCancelLate(r.user_id)}>
                                취소
                              </button>
                            )}
                          </span>
                        ) : (
                          <input
                            type="checkbox"
                            aria-label={`${r.name} 지각 선택`}
                            checked={lateIds.has(r.user_id)}
                            onChange={() => onToggleLate(r.user_id)}
                          />
                        ))}
                    </span>
                  )}
                  <span className="att-row-seat">{r.seat_no ?? '–'}</span>
                  <span className="att-row-main">
                    <span className="att-row-name">{r.name}</span>
                    {sub && <span className="att-row-sub">{sub}</span>}
                  </span>
                  <span className="att-row-call">
                    {r.student_phone && <a href={`tel:${r.student_phone}`}>학생</a>}
                    {r.parent_phone && <a href={`tel:${r.parent_phone}`}>부모</a>}
                  </span>
                </Row>
              </li>
            );
          })}
        </ul>
      )}
      <Pager {...paged} />
    </section>
  );
};

export default AttendanceCheck;

// 좌석 · 상벌점 탭이 같은 규칙을 쓰도록 내보냅니다.
export { PRESETS, PERIOD_LABEL, MARKABLE, SEAT_TONE, periodOf };

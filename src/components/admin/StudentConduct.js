import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { CUTLINE, PENALTIES, PENALTY_POINTS, todayKst, weekStartKst } from './conductRules';
import SeatMap from './SeatMap';
import { PRESETS, PERIOD_LABEL, MARKABLE, periodOf } from './AttendanceCheck';
import './StudentInfo.css';
import { friendlyError } from '../../friendlyError';

// 두 탭이 이 컴포넌트를 씁니다.
//   mode="seats" (좌석 탭): 좌석 배치도 하나. 지금 있어야 하는데 없는 좌석(미등원·외출)만 빨간색,
//                나머지는 연한 회색. 맨 위에 없는 학생 이름·좌석, 좌석을 누르면 아래에서 벌점 버튼이 올라옴.
//   mode="list"  (상벌점 탭): 벌점 입력, 학생별 누적, 기록 보기·지우기, 초기화.
//   embedded     : 등원 확인 화면 안의 "좌석" 보기로 들어갈 때. 등원 확인 결과(attendance)와
//                  지각 처리 상태(lateDone)는 부모가 갖고, 여기서는 제목·시각 버튼을 그리지 않습니다.

const NO_LATE = new Set();
const MISSING_CHIPS = 4; // 맨 위에 이름으로 보여 줄 최대 인원
const EXPECTED = ['등원', '미등원', '외출']; // 지금 자리에 있어야 하는 학생 (좌석에 이름이 보이고 체크할 수 있음)

const StudentConduct = ({
  students,
  mode = 'list',
  focusId = null,
  onOpenRecords,
  embedded = false,
  attendance = null,
  lateDone: lateDoneProp,
  onLateChange,
  onShowMissingList,
  // 등원 확인 화면에서 시트처럼 "안 온 학생 체크"할 때 (부모가 체크 목록과 지각 처리를 가짐)
  checkedIds,
  onToggleCheck,
  onClearChecks,
  onMarkLate,
  onCancelLate,
}) => {
  const [records, setRecords] = useState([]);
  const [managedIds, setManagedIds] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [targetId, setTargetId] = useState('');
  // 목록 보기: 이름 왼쪽 체크박스로 고른 학생들 (벌점 버튼을 누르면 한꺼번에 줌)
  const [listChecked, setListChecked] = useState(() => new Set());
  const [showOld, setShowOld] = useState(false); // 펼친 기록에서 초기화 이전 기록까지 보기
  const [pickSearch, setPickSearch] = useState('');
  const [date, setDate] = useState(todayKst());
  const [note, setNote] = useState('');
  const [detailId, setDetailId] = useState(focusId);
  const [busy, setBusy] = useState(false);
  const [resets, setResets] = useState([]);
  const [seatNoById, setSeatNoById] = useState(new Map());
  const [pickedSeat, setPickedSeat] = useState(null); // 배치도에서 누른 좌석
  const [emptySeat, setEmptySeat] = useState(null); // 배치도에서 누른 빈 좌석
  const [assignId, setAssignId] = useState('');
  // 등원 확인 결과 (좌석 색)
  const [attOwn, setAtt] = useState(null);
  const att = embedded ? attendance : attOwn;
  const [attLoading, setAttLoading] = useState(false);
  const [attError, setAttError] = useState('');
  const [lateDoneOwn, setLateDoneOwn] = useState(new Set()); // 이 교시에 이미 지각 처리된 학생
  const lateDone = embedded ? lateDoneProp || NO_LATE : lateDoneOwn;
  const setLateFor = useCallback(
    (userId, done) => {
      if (embedded) {
        onLateChange?.(userId, done);
        return;
      }
      setLateDoneOwn((prev) => {
        const next = new Set(prev);
        if (done) next.add(userId);
        else next.delete(userId);
        return next;
      });
    },
    [embedded, onLateChange]
  );
  const [lastAdded, setLastAdded] = useState(null); // 방금 준 벌점 (되돌리기용)
  const [justKind, setJustKind] = useState(''); // 방금 누른 벌점 버튼 (✓ 표시)
  const justTimer = useRef(null);
  const msgTimer = useRef(null);
  const attRequested = useRef(false);
  const [flashId, setFlashId] = useState(null); // 맨 위 이름을 눌렀을 때 깜빡일 좌석
  const flashTimer = useRef(null);
  const view = mode === 'seats' ? 'map' : 'list';

  const load = useCallback(async () => {
    const [{ data, error }, { data: infos }, { data: resetRows }] = await Promise.all([
      supabase
        .from('student_points')
        .select('id, user_id, kind, points, note, occurred_on, created_at')
        .order('occurred_on', { ascending: false })
        .order('created_at', { ascending: false }),
      supabase.from('student_info').select('user_id, is_managed, seat_no'),
      supabase.from('conduct_resets').select('user_id, reset_at'),
    ]);
    setResets(resetRows || []);
    if (error) setMessage(`상벌점을 불러오지 못했습니다. ${friendlyError(error)}`);
    setRecords(data || []);
    setManagedIds(new Set((infos || []).filter((i) => i.is_managed).map((i) => i.user_id)));
    setSeatNoById(new Map((infos || []).filter((i) => i.seat_no).map((i) => [i.user_id, i.seat_no])));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // 등원 상태 가져오기 (Awesome Manager 좌석 상태 + 시간표). 기록은 남기지 않습니다.
  const runAttendance = useCallback(async (preset) => {
    setAttLoading(true);
    setAttError('');
    const body = preset ? { time: preset.time, slot: preset.slot } : { slot: 'manual' };
    const { data, error } = await supabase.functions.invoke('attendance-check', { body });
    setAttLoading(false);
    if (error || data?.error) {
      setAttError(friendlyError(data?.error || error));
      return;
    }
    setAtt(data);
    const { data: done } = await supabase
      .from('student_points')
      .select('user_id')
      .eq('kind', '지각')
      .eq('occurred_on', data.date || todayKst())
      .eq('check_slot', periodOf(data.slot, data.time));
    setLateDoneOwn(new Set((done || []).map((r) => r.user_id)));
  }, []);

  // 좌석 배치도를 처음 볼 때 한 번 "지금" 기준으로 확인합니다.
  useEffect(() => {
    if (view === 'map' && !embedded && !attRequested.current) {
      attRequested.current = true;
      runAttendance(null);
    }
  }, [view, embedded, runAttendance]);

  const attById = useMemo(() => new Map((att?.rows || []).map((r) => [r.user_id, r])), [att]);
  const pinnedSeats = useMemo(
    () =>
      new Map(
        (att?.rows || []).filter((r) => r.result !== '좌석없음' && r.seat_no).map((r) => [r.user_id, r.seat_no])
      ),
    [att]
  );
  // 왼쪽 띠용 AF 실제 좌석 상태 (관리형이 아닌 학생 좌석까지). 등원 확인을 할 때마다 같이 받습니다.
  const [afSeats, setAfSeats] = useState(null);
  useEffect(() => {
    if (view !== 'map' || !att) return undefined;
    let alive = true;
    supabase.functions.invoke('attendance-check', { body: { action: 'seats' } }).then(({ data, error }) => {
      if (alive && !error && !data?.error && Array.isArray(data?.seats)) setAfSeats(data.seats);
    });
    return () => {
      alive = false;
    };
  }, [view, att]);
  const liveStates = useMemo(() => {
    const map = new Map((afSeats || []).map((s) => [Number(s.seatNo), s.state || '']));
    // 관리형 학생은 등원 확인 결과와 같은 순간의 AF 상태를 씀
    (att?.rows || []).forEach((r) => {
      if (r.seat_no && r.result !== '좌석없음') map.set(Number(r.seat_no), r.af_state || '');
    });
    return map;
  }, [afSeats, att]);
  const attPeriod = att ? periodOf(att.slot, att.time) : null;
  // 지금 있어야 하는데 없는 학생 (좌석이 있는 미등원·외출)
  const missing = useMemo(
    () =>
      (att?.rows || [])
        .filter((r) => MARKABLE.includes(r.result) && r.seat_no)
        .sort((a, b) => a.seat_no - b.seat_no),
    [att]
  );
  const isMissing = (userId) => MARKABLE.includes(attById.get(userId)?.result);

  // 이름을 누르면 그 좌석으로 스크롤하고 잠깐 깜빡입니다.
  const flashSeat = (r) => {
    setFlashId(r.user_id);
    clearTimeout(flashTimer.current);
    flashTimer.current = setTimeout(() => setFlashId(null), 2400);
    const el = document.querySelector(`.seatmap [data-seat="${r.seat_no}"]`);
    if (el?.scrollIntoView) el.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'center' });
  };
  useEffect(() => () => clearTimeout(flashTimer.current), []);

  const nameById = useMemo(() => new Map(students.map((s) => [s.id, s.name])), [students]);
  const weekStart = weekStartKst();

  // 학생별 마지막 초기화 시각 (전체 초기화와 개인 초기화 중 늦은 것)
  const resetAt = useMemo(() => {
    const globalReset = resets.filter((r) => !r.user_id).reduce((max, r) => (r.reset_at > max ? r.reset_at : max), '');
    const map = new Map();
    resets
      .filter((r) => r.user_id)
      .forEach((r) => {
        if (!map.has(r.user_id) || r.reset_at > map.get(r.user_id)) map.set(r.user_id, r.reset_at);
      });
    return (userId) => {
      const own = map.get(userId) || '';
      const latest = own > globalReset ? own : globalReset;
      return latest ? new Date(latest).getTime() : 0;
    };
  }, [resets]);
  const isActive = useCallback((r) => new Date(r.created_at).getTime() > resetAt(r.user_id), [resetAt]);

  const summary = useMemo(() => {
    const map = new Map();
    students.forEach((s) => map.set(s.id, { penalty: 0, merit: 0, week: 0, last: null }));
    records.forEach((r) => {
      const row = map.get(r.user_id);
      if (!row || !isActive(r)) return;
      const pts = Number(r.points);
      if (r.kind === '상점') row.merit += pts;
      else {
        row.penalty += pts;
        if (r.occurred_on >= weekStart) row.week += pts;
        if (!row.last) row.last = r;
      }
    });
    return map;
  }, [records, students, weekStart, isActive]);

  // 고른 날짜에 준 벌점 합계 (좌석에 "+1"처럼 바로 보이게)
  const dayPenalty = useMemo(() => {
    const map = new Map();
    records.forEach((r) => {
      if (r.kind === '상점' || r.occurred_on !== date || !isActive(r)) return;
      map.set(r.user_id, (map.get(r.user_id) || 0) + Number(r.points));
    });
    return map;
  }, [records, date, isActive]);

  const rows = useMemo(() => {
    // 검색칸은 하나: 위의 학생 이름 검색이 벌점 줄 학생 고르기와 아래 표를 같이 좁힙니다.
    const keyword = pickSearch.trim().toLowerCase();
    return students
      .filter((s) => !managedIds || managedIds.has(s.id))
      .filter((s) => !keyword || (s.name || '').toLowerCase().includes(keyword))
      .map((s) => ({ student: s, ...summary.get(s.id) }))
      .sort((a, b) => b.penalty - a.penalty || (a.student.name || '').localeCompare(b.student.name || ''));
  }, [students, summary, pickSearch, managedIds]);

  // 이 학생의 지각이 오늘 등원 확인과 연결되는지 (미등원·외출이면 교시를 같이 기록해 중복을 막음)
  const lateFromCheck = (userId) => {
    const row = attById.get(userId);
    return !!row && MARKABLE.includes(row.result) && date === (att?.date || todayKst());
  };

  const addPenalty = async (kind) => {
    const ids = view === 'list' ? [...listChecked] : targetId ? [targetId] : [];
    if (ids.length === 0) {
      setMessage(view === 'list' ? '먼저 학생을 체크하세요.' : '먼저 학생을 고르세요.');
      return;
    }
    const linkedIds = new Set(kind === '지각' ? ids.filter((id) => lateFromCheck(id)) : []);
    const skipped = ids.filter((id) => linkedIds.has(id) && lateDone.has(id));
    const giveIds = ids.filter((id) => !skipped.includes(id));
    if (giveIds.length === 0) {
      setMessage(`${skipped.map((id) => nameById.get(id)).join(', ')} · ${PERIOD_LABEL[attPeriod]} 교시 지각은 이미 기록됨`);
      return;
    }
    setBusy(true);
    const rowsToSave = giveIds.map((id) => {
      const linked = linkedIds.has(id);
      const row = {
        user_id: id,
        kind,
        points: PENALTY_POINTS[kind],
        note: note.trim() || (linked ? `${PERIOD_LABEL[attPeriod]} ${att.time} 등원 확인` : null),
        occurred_on: date,
      };
      if (linked) row.check_slot = attPeriod;
      return row;
    });
    const { data: saved, error } = await supabase
      .from('student_points')
      .insert(rowsToSave)
      .select('id, user_id, kind, points, note, occurred_on, created_at');
    setBusy(false);
    if (error) {
      setMessage(`저장 실패: ${friendlyError(error)}`);
      return;
    }
    const savedList = Array.isArray(saved) ? saved : saved ? [saved] : [];
    // 다시 불러오기를 기다리지 않고 바로 화면에 반영
    if (savedList.length) {
      setRecords((prev) => [
        ...savedList.map((sv) => ({ ...rowsToSave.find((r) => r.user_id === sv.user_id), ...sv })),
        ...prev,
      ]);
    }
    const names = giveIds.map((id) => nameById.get(id));
    const who = names.length > 2 ? `${names[0]} 외 ${names.length - 1}명` : names.join(', ');
    const text = `${who} · ${kind} +${PENALTY_POINTS[kind]}`;
    setMessage(skipped.length ? `${text} (이미 지각 처리: ${skipped.map((id) => nameById.get(id)).join(', ')})` : text);
    setJustKind(kind);
    clearTimeout(justTimer.current);
    justTimer.current = setTimeout(() => setJustKind(''), 1500);
    clearTimeout(msgTimer.current);
    msgTimer.current = setTimeout(() => {
      setMessage((m) => (m.startsWith(text) ? '' : m));
    }, 6000);
    const linkedGiven = giveIds.filter((id) => linkedIds.has(id));
    setLastAdded(
      savedList.length ? { ids: savedList.map((sv) => sv.id).filter(Boolean), text, linkedIds: linkedGiven } : null
    );
    linkedGiven.forEach((id) => setLateFor(id, true));
    setNote('');
    load();
  };

  // 방금 준 벌점 되돌리기 (잘못 누른 경우)
  const undoLast = async () => {
    if (!lastAdded) return;
    const { error } = await supabase.from('student_points').delete().in('id', lastAdded.ids);
    if (error) {
      setMessage(`되돌리기 실패: ${friendlyError(error)}`);
      return;
    }
    setRecords((prev) => prev.filter((r) => !lastAdded.ids.includes(r.id)));
    lastAdded.linkedIds.forEach((id) => setLateFor(id, false));
    setMessage(`되돌림: ${lastAdded.text}`);
    setLastAdded(null);
    load();
  };

  // 관리형 지정/해제. 좌석 번호를 같이 주면 학생 정보의 좌석도 그 번호로 바꿉니다.
  const saveManaged = async (userId, isManaged, seatNo) => {
    setBusy(true);
    const row = { user_id: userId, is_managed: isManaged };
    if (seatNo) row.seat_no = seatNo;
    const { error } = await supabase.from('student_info').upsert(row, { onConflict: 'user_id' });
    setBusy(false);
    if (error) {
      setMessage(`저장 실패: ${friendlyError(error)}`);
      return false;
    }
    const name = nameById.get(userId);
    setMessage(
      isManaged
        ? `${name} 학생을 ${seatNo ? `${seatNo}번 좌석 ` : ''}관리형으로 지정했습니다. 등원 확인·문자 대상에 들어갑니다.`
        : `${name} 학생을 관리형에서 뺐습니다. 등원 확인·문자 대상에서 빠집니다.`
    );
    load();
    return true;
  };

  const removeRecord = async (record) => {
    // eslint-disable-next-line no-alert
    if (!window.confirm(`${record.occurred_on} ${record.kind} ${record.points}점 기록을 지울까요?`)) return;
    const { error } = await supabase.from('student_points').delete().eq('id', record.id);
    if (error) {
      setMessage(`삭제 실패: ${friendlyError(error)}`);
      return;
    }
    load();
  };

  const toggleListCheck = (id) =>
    setListChecked((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const resetPoints = async (userId) => {
    const label = userId ? `${nameById.get(userId)} 학생의` : '전체 학생의';
    // eslint-disable-next-line no-alert
    if (!window.confirm(`${label} 상벌점을 0점으로 초기화할까요? 지난 기록은 "초기화 이전"으로 남습니다.`)) return;
    const { error } = await supabase.from('conduct_resets').insert({ user_id: userId || null });
    if (error) {
      setMessage(`초기화 실패: ${friendlyError(error)}`);
      return;
    }
    setMessage(`${label} 상벌점을 초기화했습니다.`);
    load();
  };

  if (loading) return <p className="info-message subtle">불러오는 중…</p>;

  const detailRecords = detailId ? records.filter((r) => r.user_id === detailId) : [];

  // 저장 결과 알림 (+ 방금 준 벌점 되돌리기)
  const toast = message ? (
    <p className="info-message toast">
      {message}
      {lastAdded && message.startsWith(lastAdded.text) && (
        <button className="link-btn" onClick={undoLast}>
          되돌리기
        </button>
      )}
    </p>
  ) : null;

  return (
    <div className={embedded ? 'seat-board' : 'info-page'}>
      {!embedded && (
      <div className="page-head">
        <h2>{view === 'map' ? '좌석' : '상벌점'}</h2>
        {view === 'list' && <span className="info-message subtle">커트라인 {CUTLINE}점</span>}
      </div>
      )}

      {view === 'list' && (
      <section className="conduct-entry">
        <input
          type="search"
          className="conduct-pick-search"
          placeholder="학생 이름 검색"
          value={pickSearch}
          onChange={(e) => setPickSearch(e.target.value)}
        />
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <input
          className="conduct-note"
          placeholder="메모 (선택)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        <p className="conduct-target" aria-live="polite">
          {listChecked.size === 0 ? (
            '아래 표에서 벌점 줄 학생을 체크하세요'
          ) : (
            <>
              <b>{listChecked.size}명</b> 체크됨 ·{' '}
              {[...listChecked].map((id) => nameById.get(id)).filter(Boolean).slice(0, 4).join(', ')}
              {listChecked.size > 4 ? ' 외' : ''}
              <button className="link-btn" onClick={() => setListChecked(new Set())}>
                체크 해제
              </button>
            </>
          )}
        </p>
        <div className="penalty-row">
          {PENALTIES.map((p) => (
            <button
              key={p.kind}
              className={`info-btn penalty-btn${justKind === p.kind ? ' just' : ''}`}
              disabled={busy || listChecked.size === 0}
              title={`${p.kind} 벌점 ${p.points}점`}
              onClick={() => addPenalty(p.kind)}
            >
              {justKind === p.kind && '✓ '}
              {p.kind} <PointBadge points={p.points} />
            </button>
          ))}
        </div>
      </section>
      )}
      {message && !(view === 'map' && targetId) && toast}

      {view === 'map' && (
        <>
          {!embedded && (
          <div className="seg" role="group" aria-label="등원 확인 시각">
            <button className={att?.slot === 'manual' ? 'active' : ''} disabled={attLoading} onClick={() => runAttendance(null)}>
              지금
            </button>
            {PRESETS.map((preset) => (
              <button
                key={preset.slot}
                className={att?.slot === preset.slot ? 'active' : ''}
                disabled={attLoading}
                onClick={() => runAttendance(preset)}
              >
                {preset.label}
              </button>
            ))}
          </div>
          )}

          {/* 등원 확인 화면 안에서는 이름 줄 없이 좌석만 (이름은 목록 보기에서) */}
          {!embedded && (
          <div className="missing-line">
            {!att ? (
              <span className="info-message subtle">{attLoading ? '확인 중…' : '등원 상태 없음'}</span>
            ) : missing.length === 0 ? (
              <span className="missing-none">{embedded ? '' : `${att.time} · `}모두 자리에 있어요</span>
            ) : (
              <>
                <span className="missing-count">
                  {embedded ? '' : `${att.time} · `}없음 {missing.length}
                </span>
                {/* 이름은 4명까지만. 더 많으면 목록 보기로 */}
                {missing.slice(0, MISSING_CHIPS).map((r) => (
                  <button key={r.user_id} className="missing-chip" onClick={() => flashSeat(r)}>
                    {r.name} <b>{r.seat_no}번</b>
                    {r.result === '외출' && <small>외출</small>}
                  </button>
                ))}
                {missing.length > MISSING_CHIPS &&
                  (onShowMissingList ? (
                    <button className="missing-more" onClick={onShowMissingList}>
                      +{missing.length - MISSING_CHIPS}명 목록으로
                    </button>
                  ) : (
                    <span className="missing-more">+{missing.length - MISSING_CHIPS}명</span>
                  ))}
              </>
            )}
          </div>
          )}
          {attError && <p className="info-message error" role="alert">등원 확인 실패: {attError}</p>}

          <SeatMap
            students={students}
            seatNoById={seatNoById}
            cacheDaily
            fitAll={embedded}
            pinned={pinnedSeats}
            liveStates={liveStates}
            hint=""
            legend={
              <div className="seatmap-legend">
                <span>
                  <i className="lg over" /> 없음
                </span>
                <span>
                  <i className="lg in" /> 입실
                </span>
                <span>
                  <i className="lg out" /> 외출
                </span>
                <span>
                  <i className="lg" /> 일정·예외
                </span>
                {onToggleCheck && (
                  <span>
                    <i className="lg checked" /> 체크
                  </span>
                )}
              </div>
            }
            selectedId={targetId}
            selectedSeatNo={emptySeat?.seatNo}
            onPick={(st, seat) => {
              // 있어야 하는 학생 좌석은 누르면 체크(구글 시트의 체크박스처럼)
              // 이미 지각 처리된 좌석을 누르면 지각 취소
              if (onCancelLate && lateDone.has(st.id) && EXPECTED.includes(attById.get(st.id)?.result)) {
                onCancelLate(st.id);
                return;
              }
              if (onToggleCheck && EXPECTED.includes(attById.get(st.id)?.result)) {
                onToggleCheck(st.id);
                setTargetId('');
                setEmptySeat(null);
                return;
              }
              setTargetId(st.id);
              setPickedSeat(seat);
              setEmptySeat(null);
              setPickSearch('');
              setMessage('');
            }}
            onPickEmpty={(seat) => {
              setEmptySeat(seat);
              setAssignId('');
              setTargetId('');
            }}
            seatClass={(st) => {
              const row = attById.get(st.id);
              const checked = checkedIds?.has(st.id) ? ' seat-checked' : '';
              if (!row) return 'seat-other unknown';
              if (MARKABLE.includes(row.result)) return `over att-missing${flashId === st.id ? ' att-flash' : ''}${checked}`;
              if (row.result === '등원') return `seat-in${checked}`;
              return 'seat-away';
            }}
            renderBadge={(st) => {
              // 구글 시트처럼 좌석 아래 한 칸: 있어야 하는 학생이면 등원/미등원/외출, 아니면 일정 이름
              const row = attById.get(st.id);
              let strip = null;
              if (row) {
                let tone;
                let text;
                if (lateDone.has(st.id) && EXPECTED.includes(row.result)) [tone, text] = ['late', '지각'];
                else if (row.result === '등원') [tone, text] = ['in', '등원'];
                else if (row.result === '미등원') [tone, text] = ['miss', '미등원'];
                else if (row.result === '외출') [tone, text] = ['out', '외출'];
                else if (row.result === '좌석없음') [tone, text] = ['away', '좌석?'];
                else [tone, text] = ['away', row.busy_title || row.exception_reason || '일정'];
                strip = (
                  <span className={`seat-strip strip-${tone}`} title={text}>
                    {text}
                  </span>
                );
              }
              const pen = dayPenalty.get(st.id);
              return (
                <>
                  {pen ? <span className="seat-pen">벌점 +{pen}</span> : null}
                  {strip}
                </>
              );
            }}
          />

          {onToggleCheck && checkedIds?.size > 0 && !targetId && (
            <div className="late-bar">
              <span>{checkedIds.size}명 체크</span>
              <button className="info-btn secondary" onClick={onClearChecks}>
                취소
              </button>
              {checkedIds.size === 1 && (
                <button className="info-btn secondary" onClick={() => setTargetId([...checkedIds][0])}>
                  다른 벌점
                </button>
              )}
              <button className="info-btn danger-btn" onClick={onMarkLate}>
                선택한 {checkedIds.size}명 지각 처리 (+{PENALTY_POINTS['지각']})
              </button>
            </div>
          )}

          {targetId && summary.get(targetId) && (
            <div className="seatmap-pick" role="dialog" aria-label={`${nameById.get(targetId)} 벌점`}>
              <button className="pick-close" aria-label="닫기" onClick={() => setTargetId('')}>
                ✕
              </button>
              <div>
                <strong>{nameById.get(targetId)}</strong>
                {isMissing(targetId) && <span className="pick-status att-missing">{attById.get(targetId).result}</span>}
                <div className="info-message subtle">
                  벌점 {summary.get(targetId).penalty} · 이번 주 {summary.get(targetId).week} · 상점{' '}
                  {summary.get(targetId).merit}
                  {date !== todayKst() ? ` · ${date}` : ''}
                </div>
              </div>
              {toast}
              <div className="pick-penalties">
                {PENALTIES.map((p) => {
                  const lateDoneHere = p.kind === '지각' && lateFromCheck(targetId) && lateDone.has(targetId);
                  return (
                    <button
                      key={p.kind}
                      className={`info-btn penalty-btn pick-penalty${justKind === p.kind ? ' just' : ''}`}
                      disabled={busy || lateDoneHere}
                      title={lateDoneHere ? '이 교시에 이미 지각 처리됨' : `${p.kind} 벌점 ${p.points}점`}
                      onClick={() => addPenalty(p.kind)}
                    >
                      {lateDoneHere ? (
                        '지각 처리됨'
                      ) : (
                        <>
                          {justKind === p.kind && '✓ '}
                          {p.kind} <PointBadge points={p.points} />
                        </>
                      )}
                    </button>
                  );
                })}
              </div>
              <input
                className="pick-note"
                placeholder="메모 (선택)"
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
              <div className="seatmap-pick-actions">
                {onOpenRecords && (
                  <button className="info-btn secondary small" onClick={() => onOpenRecords(targetId)}>
                    기록 보기
                  </button>
                )}
                {managedIds?.has(targetId) ? (
                  <button
                    className="info-btn secondary small"
                    disabled={busy}
                    onClick={() => {
                      // eslint-disable-next-line no-alert
                      if (window.confirm(`${nameById.get(targetId)} 학생을 관리형에서 뺄까요?`)) saveManaged(targetId, false);
                    }}
                  >
                    관리형 해제
                  </button>
                ) : (
                  <button
                    className="info-btn secondary small"
                    disabled={busy}
                    onClick={() => saveManaged(targetId, true, pickedSeat?.seatNo)}
                  >
                    관리형으로 지정{pickedSeat ? ` (${pickedSeat.seatNo}번)` : ''}
                  </button>
                )}
              </div>
            </div>
          )}
          {emptySeat && !targetId && (
            <div className="seatmap-pick" role="dialog" aria-label={`${emptySeat.seatNo}번 빈 좌석`}>
              <button className="pick-close" aria-label="닫기" onClick={() => setEmptySeat(null)}>
                ✕
              </button>
              <strong>{emptySeat.seatNo}번 빈 좌석</strong>
              <select className="pick-note" value={assignId} onChange={(e) => setAssignId(e.target.value)}>
                <option value="">학생 선택</option>
                {students
                  .slice()
                  .sort((a, b) => (a.name || '').localeCompare(b.name || ''))
                  .map((st) => (
                    <option key={st.id} value={st.id}>
                      {st.name}
                      {seatNoById.get(st.id) ? ` (지금 ${seatNoById.get(st.id)}번)` : ''}
                      {managedIds?.has(st.id) ? ' · 관리형' : ''}
                    </option>
                  ))}
              </select>
              <button
                className="info-btn"
                disabled={busy || !assignId}
                onClick={async () => {
                  if (await saveManaged(assignId, true, emptySeat.seatNo)) setEmptySeat(null);
                }}
              >
                관리형으로 앉히기
              </button>
            </div>
          )}
        </>
      )}

      {view === 'list' && (
      <>
      <div className="info-toolbar">
        <button className="info-btn danger-btn" onClick={() => resetPoints(null)}>
          전체 초기화
        </button>
      </div>

      <div className="info-table-wrap">
        <table className="info-table conduct-table">
          <thead>
            <tr>
              <th className="check-col">
                <input
                  type="checkbox"
                  aria-label="보이는 학생 모두 체크"
                  checked={rows.length > 0 && rows.every((r) => listChecked.has(r.student.id))}
                  onChange={(e) => {
                    const on = e.target.checked;
                    setListChecked((prev) => {
                      const next = new Set(prev);
                      rows.forEach((r) => (on ? next.add(r.student.id) : next.delete(r.student.id)));
                      return next;
                    });
                  }}
                />
              </th>
              <th>이름</th>
              <th>벌점 누적</th>
              <th>이번 주 벌점</th>
              <th>상점</th>
              <th>최근 벌점</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <React.Fragment key={row.student.id}>
                <tr
                  className={[row.penalty >= CUTLINE && 'over-cutline', listChecked.has(row.student.id) && 'is-checked']
                    .filter(Boolean)
                    .join(' ')}
                >
                  <td className="check-col">
                    <input
                      type="checkbox"
                      aria-label={`${row.student.name} 체크`}
                      checked={listChecked.has(row.student.id)}
                      onChange={() => toggleListCheck(row.student.id)}
                    />
                  </td>
                  <td className="name">
                    <button className="name-btn" title="체크하기" onClick={() => toggleListCheck(row.student.id)}>
                      {row.student.name}
                    </button>
                  </td>
                  <td>
                    {row.penalty}점{row.penalty >= CUTLINE ? ' (커트라인 초과)' : ''}
                  </td>
                  <td>{row.week}점</td>
                  <td>{row.merit}점</td>
                  <td>{row.last ? `${row.last.occurred_on} ${row.last.kind}` : '-'}</td>
                  <td>
                    <button
                      className="info-btn secondary small"
                      onClick={() => {
                        setShowOld(false);
                        setDetailId(detailId === row.student.id ? null : row.student.id);
                      }}
                    >
                      {detailId === row.student.id ? '닫기' : <>기록<span className="label-more"> 보기</span></>}
                    </button>
                  </td>
                </tr>
                {detailId === row.student.id && (
                  <tr className="preview-row">
                    <td colSpan={7}>
                      <button className="link-btn" onClick={() => resetPoints(row.student.id)}>
                        이 학생 상벌점 초기화
                      </button>
                      {(() => {
                        // 기본은 지금 점수에 들어가는 기록만. 초기화 이전 기록은 눌러야 보임.
                        const current = detailRecords.filter((r) => isActive(r));
                        const old = detailRecords.filter((r) => !isActive(r));
                        const shown = showOld ? detailRecords : current;
                        return (
                          <>
                            {shown.length === 0 ? (
                              <p className="info-message subtle">
                                {old.length ? '초기화 뒤 기록이 없습니다.' : '기록이 없습니다.'}
                              </p>
                            ) : (
                              <ul className="conduct-history">
                                {shown.map((r) => (
                                  <li key={r.id} className={isActive(r) ? '' : 'before-reset'}>
                                    <span>
                                      {isActive(r) ? '' : '(초기화 이전) '}
                                      {r.occurred_on.slice(5).replace('-', '/')} · {r.kind}{' '}
                                      {r.kind === '상점' ? '+' : ''}
                                      {Number(r.points)}점{r.note ? ` · ${r.note}` : ''}
                                    </span>
                                    <button className="link-btn" onClick={() => removeRecord(r)}>
                                      지우기
                                    </button>
                                  </li>
                                ))}
                              </ul>
                            )}
                            {old.length > 0 && (
                              <button className="link-btn" onClick={() => setShowOld(!showOld)}>
                                {showOld ? '초기화 이전 기록 접기' : `초기화 이전 기록 ${old.length}건 보기`}
                              </button>
                            )}
                          </>
                        );
                      })()}
                    </td>
                  </tr>
                )}
              </React.Fragment>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <p className="student-search-empty">표시할 학생이 없습니다.</p>}
      </div>
      </>
      )}
    </div>
  );
};

// 점수 크기별 배지 색: 0.5점(가벼움) · 1점(보통) · 10점 이상(무거움)
export const pointTier = (points) => (points >= 10 ? 'heavy' : points >= 1 ? 'mid' : 'light');
const PointBadge = ({ points }) => <b className={`pt-badge pt-${pointTier(points)}`}>+{points}</b>;

export default StudentConduct;

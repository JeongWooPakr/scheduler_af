import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { supabase } from '../../supabaseClient';
import { CUTLINE, PENALTIES, PENALTY_POINTS, todayKst, weekStartKst } from './conductRules';
import SeatMap from './SeatMap';
import './StudentInfo.css';

// 상벌점 탭: 벌점 입력, 학생별 누적 확인, 기록 삭제(잘못 누른 경우)
const StudentConduct = ({ students }) => {
  const [records, setRecords] = useState([]);
  const [managedIds, setManagedIds] = useState(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [search, setSearch] = useState('');
  const [managedOnly, setManagedOnly] = useState(true);
  const [targetId, setTargetId] = useState('');
  const [pickSearch, setPickSearch] = useState('');
  const [date, setDate] = useState(todayKst());
  const [note, setNote] = useState('');
  const [detailId, setDetailId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [resets, setResets] = useState([]);
  const [seatNoById, setSeatNoById] = useState(new Map());
  const [pickedSeat, setPickedSeat] = useState(null); // 배치도에서 누른 좌석
  const [emptySeat, setEmptySeat] = useState(null); // 배치도에서 누른 빈 좌석
  const [assignId, setAssignId] = useState('');
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem('conduct-view') || 'map';
    } catch (e) {
      return 'map';
    }
  });
  const changeView = (next) => {
    setView(next);
    try {
      localStorage.setItem('conduct-view', next);
    } catch (e) {
      // 저장 못 해도 괜찮음
    }
  };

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
    if (error) setMessage(`상벌점을 불러오지 못했습니다: ${error.message}`);
    setRecords(data || []);
    setManagedIds(new Set((infos || []).filter((i) => i.is_managed).map((i) => i.user_id)));
    setSeatNoById(new Map((infos || []).filter((i) => i.seat_no).map((i) => [i.user_id, i.seat_no])));
    setLoading(false);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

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

  const rows = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    return students
      .filter((s) => !managedOnly || !managedIds || managedIds.has(s.id))
      .filter((s) => !keyword || (s.name || '').toLowerCase().includes(keyword))
      .map((s) => ({ student: s, ...summary.get(s.id) }))
      .sort((a, b) => b.penalty - a.penalty || (a.student.name || '').localeCompare(b.student.name || ''));
  }, [students, summary, search, managedOnly, managedIds]);

  const addPenalty = async (kind) => {
    if (!targetId) {
      setMessage('먼저 학생을 고르세요.');
      return;
    }
    setBusy(true);
    const { error } = await supabase.from('student_points').insert({
      user_id: targetId,
      kind,
      points: PENALTY_POINTS[kind],
      note: note.trim() || null,
      occurred_on: date,
    });
    setBusy(false);
    if (error) {
      setMessage(`저장 실패: ${error.message}`);
      return;
    }
    setMessage(`${nameById.get(targetId)} 학생에게 ${kind} 벌점 ${PENALTY_POINTS[kind]}점을 기록했습니다.`);
    setNote('');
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
      setMessage(`저장 실패: ${error.message}`);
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
      setMessage(`삭제 실패: ${error.message}`);
      return;
    }
    load();
  };

  const pickable = students
    .filter((st) => !managedOnly || !managedIds || managedIds.has(st.id))
    .slice()
    .sort((a, b) => (a.name || '').localeCompare(b.name || ''));
  const pickKeyword = pickSearch.trim();
  const pickList = pickable.filter(
    (st) => !pickKeyword || (st.name || '').includes(pickKeyword) || st.id === targetId
  );

  const resetPoints = async (userId) => {
    const label = userId ? `${nameById.get(userId)} 학생의` : '전체 학생의';
    // eslint-disable-next-line no-alert
    if (!window.confirm(`${label} 상벌점을 0점으로 초기화할까요? 지난 기록은 "초기화 이전"으로 남습니다.`)) return;
    const { error } = await supabase.from('conduct_resets').insert({ user_id: userId || null });
    if (error) {
      setMessage(`초기화 실패: ${error.message}`);
      return;
    }
    setMessage(`${label} 상벌점을 초기화했습니다.`);
    load();
  };

  if (loading) return <div>상벌점을 불러오는 중입니다...</div>;

  const detailRecords = detailId ? records.filter((r) => r.user_id === detailId) : [];

  return (
    <div className="info-page">
      <div className="info-toolbar">
        <h2>상벌점</h2>
        <span className="info-message subtle">
          {PENALTIES.map((p) => `${p.kind} ${p.points}`).join(' · ')} · 커트라인 {CUTLINE}점 · 한 주 벌점 0이면 상점 1점(월요일 자동)
        </span>
      </div>

      <section className="conduct-entry">
        <input
          type="search"
          className="conduct-pick-search"
          placeholder="학생 이름 검색"
          value={pickSearch}
          onChange={(e) => {
            const value = e.target.value;
            setPickSearch(value);
            const matches = pickable.filter((st) => (st.name || '').includes(value.trim()));
            if (value.trim() && matches.length === 1) setTargetId(matches[0].id);
          }}
        />
        <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
          <option value="">학생 선택 ({pickList.length}명)</option>
          {pickList.map((st) => (
            <option key={st.id} value={st.id}>
              {st.name}
            </option>
          ))}
        </select>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        <input
          className="conduct-note"
          placeholder="메모 (선택)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
        {PENALTIES.map((p) => (
          <button key={p.kind} className="info-btn danger-btn" disabled={busy} onClick={() => addPenalty(p.kind)}>
            {p.kind} +{p.points}
          </button>
        ))}
      </section>
      {message && <p className="info-message">{message}</p>}

      <div className="view-switch">
        <button className={view === 'map' ? 'active' : ''} onClick={() => changeView('map')}>
          좌석 배치도
        </button>
        <button className={view === 'list' ? 'active' : ''} onClick={() => changeView('list')}>
          목록
        </button>
      </div>

      {view === 'map' && (
        <>
          <SeatMap
            students={students}
            seatNoById={seatNoById}
            managedIds={managedIds}
            selectedId={targetId}
            selectedSeatNo={emptySeat?.seatNo}
            onPick={(st, seat) => {
              setTargetId(st.id);
              setPickedSeat(seat);
              setEmptySeat(null);
              setPickSearch('');
            }}
            onPickEmpty={(seat) => {
              setEmptySeat(seat);
              setAssignId('');
              setTargetId('');
            }}
            seatClass={(st) => {
              const p = summary.get(st.id)?.penalty || 0;
              if (p >= CUTLINE) return 'over';
              if (p >= CUTLINE / 2) return 'warn';
              return '';
            }}
            renderBadge={(st) => {
              const row = summary.get(st.id);
              return row ? `${row.penalty}점` : '';
            }}
          />
          {targetId && summary.get(targetId) && (
            <div className="seatmap-pick">
              <div>
                <strong>{nameById.get(targetId)}</strong> · 누적 {summary.get(targetId).penalty}점 · 이번 주{' '}
                {summary.get(targetId).week}점 · 상점 {summary.get(targetId).merit}점
                <span className="info-message subtle"> ({date}{note.trim() ? ` · ${note.trim()}` : ''})</span>
              </div>
              <div className="seatmap-pick-actions">
                {PENALTIES.map((p) => (
                  <button
                    key={p.kind}
                    className="info-btn danger-btn small"
                    disabled={busy}
                    onClick={() => addPenalty(p.kind)}
                  >
                    {p.kind} +{p.points}
                  </button>
                ))}
                <button
                  className="info-btn secondary small"
                  onClick={() => {
                    changeView('list');
                    setDetailId(targetId);
                  }}
                >
                  기록 보기
                </button>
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
                    className="info-btn small"
                    disabled={busy}
                    onClick={() => saveManaged(targetId, true, pickedSeat?.seatNo)}
                  >
                    관리형으로 지정{pickedSeat ? ` (${pickedSeat.seatNo}번)` : ''}
                  </button>
                )}
                <button className="link-btn" onClick={() => setTargetId('')}>
                  선택 해제
                </button>
              </div>
            </div>
          )}
          {emptySeat && !targetId && (
            <div className="seatmap-pick">
              <div>
                <strong>{emptySeat.seatNo}번 빈 좌석</strong>
                <span className="info-message subtle"> 학생을 골라 이 좌석에 관리형으로 앉힙니다.</span>
              </div>
              <div className="seatmap-pick-actions">
                <select value={assignId} onChange={(e) => setAssignId(e.target.value)}>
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
                  className="info-btn small"
                  disabled={busy || !assignId}
                  onClick={async () => {
                    if (await saveManaged(assignId, true, emptySeat.seatNo)) setEmptySeat(null);
                  }}
                >
                  이 좌석에 관리형으로 배정
                </button>
                <button className="link-btn" onClick={() => setEmptySeat(null)}>
                  닫기
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {view === 'list' && (
      <>
      <div className="info-toolbar">
        <input
          type="search"
          className="student-search-input info-search"
          placeholder="학생 이름 검색"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <label className="info-check">
          <input type="checkbox" checked={managedOnly} onChange={(e) => setManagedOnly(e.target.checked)} />
          관리형만 보기
        </label>
        <button className="info-btn danger-btn" onClick={() => resetPoints(null)}>
          전체 초기화
        </button>
      </div>

      <div className="info-table-wrap">
        <table className="info-table">
          <thead>
            <tr>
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
                <tr className={row.penalty >= CUTLINE ? 'over-cutline' : ''}>
                  <td className="name">
                    <button className="name-btn" title="이 학생 선택" onClick={() => setTargetId(row.student.id)}>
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
                      onClick={() => setDetailId(detailId === row.student.id ? null : row.student.id)}
                    >
                      {detailId === row.student.id ? '닫기' : '기록 보기'}
                    </button>
                  </td>
                </tr>
                {detailId === row.student.id && (
                  <tr className="preview-row">
                    <td colSpan={6}>
                      <button className="link-btn" onClick={() => resetPoints(row.student.id)}>
                        이 학생 상벌점 초기화
                      </button>
                      {detailRecords.length === 0 ? (
                        <p className="info-message subtle">기록이 없습니다.</p>
                      ) : (
                        <ul className="conduct-history">
                          {detailRecords.map((r) => (
                            <li key={r.id} className={isActive(r) ? '' : 'before-reset'}>
                              {isActive(r) ? '' : '(초기화 이전) '}
                              {r.occurred_on} · {r.kind} {r.kind === '상점' ? '+' : ''}
                              {Number(r.points)}점{r.note ? ` · ${r.note}` : ''}{' '}
                              <button className="link-btn" onClick={() => removeRecord(r)}>
                                지우기
                              </button>
                            </li>
                          ))}
                        </ul>
                      )}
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

export default StudentConduct;

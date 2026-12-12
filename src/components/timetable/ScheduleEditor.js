import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  DAYS, DAY_PRESETS, COMMON_TITLES, PALETTE, CLASS_PERIODS,
  timeOptions, t2m, m2t, formatDuration, validateDraft, findConflicts, pickColor, sortDays, DAY_END,
} from '../../lib/timetable';

const TIMES = timeOptions(10);
const DURATIONS = [60, 90, 120, 180, 240];

/**
 * 일정 추가·수정 창 (휴대폰에서는 아래에서 올라오는 시트)
 * props
 * - initial: { title, days, start, end, color } 처음 채울 값
 * - editing: 수정 중인 묶음 (배열) — 없으면 새로 추가
 * - classes: 지금 시간표 (겹침 확인·과목 추천용)
 * - onSubmit(draft, { replaceIds, conflictMode }), onDelete(ids), onClose()
 */
const ScheduleEditor = ({ initial, editing, focusDay, classes, onSubmit, onDelete, onClose }) => {
  const [title, setTitle] = useState(initial.title || '');
  const [days, setDays] = useState(initial.days || []);
  const [start, setStart] = useState(initial.start || '18:00');
  const [end, setEnd] = useState(initial.end || '20:00');
  const [color, setColor] = useState(initial.color || '');
  const [touched, setTouched] = useState(false);
  const [keepBoth, setKeepBoth] = useState(false);
  const titleRef = useRef(null);

  const isEdit = !!editing?.length;
  const editingIds = useMemo(() => (editing || []).map((c) => c.id), [editing]);

  useEffect(() => {
    if (!isEdit && !initial.title) titleRef.current?.focus();
  }, [isEdit, initial.title]);

  // Esc 로 닫기
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  // 지금 시간표에 있는 과목 + 자주 쓰는 과목
  const suggestions = useMemo(() => {
    const seen = new Set();
    const out = [];
    [...classes.map((c) => c.title), ...COMMON_TITLES].forEach((t) => {
      if (t && !seen.has(t)) {
        seen.add(t);
        out.push(t);
      }
    });
    return out.slice(0, 10);
  }, [classes]);

  const others = useMemo(() => classes.filter((c) => !editingIds.includes(c.id)), [classes, editingIds]);
  const autoColor = useMemo(() => pickColor(title.trim(), others), [title, others]);
  const shownColor = color || autoColor;

  const draft = { title, days, start, end, color: shownColor };
  const problems = validateDraft(draft);
  const conflicts = problems.length ? [] : findConflicts(draft, others);

  const toggleDay = (d) => setDays((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : sortDays([...prev, d])));
  const samePreset = (preset) => preset.days.length === days.length && preset.days.every((d) => days.includes(d));

  const setStartKeepLength = (value) => {
    const len = t2m(end) - t2m(start);
    setStart(value);
    if (len > 0) setEnd(m2t(Math.min(t2m(value) + len, t2m(DAY_END))));
  };

  const pickTitle = (t) => {
    setTitle(t);
    // 같은 과목이 이미 있으면 그 시간도 같이 채워 줌 (새로 추가할 때만)
    if (!isEdit) {
      const same = classes.find((c) => c.title === t);
      if (same) {
        setStart(same.start);
        setEnd(same.end);
      }
    }
  };

  const submit = (e) => {
    e.preventDefault();
    setTouched(true);
    if (problems.length) return;
    onSubmit(
      { title: title.trim(), days, start, end, color: shownColor },
      { replaceIds: editingIds, conflictMode: keepBoth ? 'keep' : 'replace' }
    );
  };

  const dayOnly = isEdit && focusDay ? editing.filter((c) => c.day === focusDay) : [];

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="sheet" onSubmit={submit} aria-label={isEdit ? '일정 고치기' : '일정 추가'}>
        <div className="sheet-head">
          <h2>{isEdit ? '일정 고치기' : '일정 추가'}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">✕</button>
        </div>

        <label className="field-label" htmlFor="sched-title">무엇을 하나요?</label>
        <input
          id="sched-title"
          ref={titleRef}
          className="text-input"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="예: 학교, 수학 학원"
          maxLength={20}
          autoComplete="off"
        />
        <div className="chip-row">
          {suggestions.map((t) => (
            <button type="button" key={t} className={`chip${title === t ? ' on' : ''}`} onClick={() => pickTitle(t)}>
              {t}
            </button>
          ))}
        </div>

        <div className="field-label">요일</div>
        <div className="day-toggle">
          {DAYS.map((d) => (
            <button
              type="button"
              key={d}
              className={`day-btn${days.includes(d) ? ' on' : ''}${d === '토' ? ' sat' : ''}${d === '일' ? ' sun' : ''}`}
              aria-pressed={days.includes(d)}
              onClick={() => toggleDay(d)}
            >
              {d}
            </button>
          ))}
        </div>
        <div className="chip-row">
          {DAY_PRESETS.map((p) => (
            <button
              type="button"
              key={p.label}
              className={`chip small${samePreset(p) ? ' on' : ''}`}
              onClick={() => setDays(samePreset(p) ? [] : p.days)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="field-label">시간</div>
        <div className="time-row">
          <select className="time-select" value={start} onChange={(e) => setStartKeepLength(e.target.value)} aria-label="시작 시간">
            {TIMES.slice(0, -1).map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <span className="time-sep">~</span>
          <select className="time-select" value={end} onChange={(e) => setEnd(e.target.value)} aria-label="끝 시간">
            {TIMES.slice(1).map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
          <span className="time-len">{formatDuration(t2m(end) - t2m(start))}</span>
        </div>
        <div className="chip-row">
          {DURATIONS.map((m) => (
            <button
              type="button"
              key={m}
              className={`chip small${t2m(end) - t2m(start) === m ? ' on' : ''}`}
              onClick={() => setEnd(m2t(Math.min(t2m(start) + m, t2m(DAY_END))))}
            >
              {formatDuration(m)}
            </button>
          ))}
        </div>
        <details className="period-picker">
          <summary>교시로 고르기</summary>
          <div className="chip-row">
            {CLASS_PERIODS.map((p) => {
              const inside = t2m(p.start) >= t2m(start) && t2m(p.end) <= t2m(end);
              return (
                <button
                  type="button"
                  key={p.name}
                  className={`chip small${inside ? ' on' : ''}`}
                  title={`${p.start}~${p.end}`}
                  onClick={() => {
                    // 처음 누르면 그 교시, 이어서 누르면 그 교시까지 넓힘
                    if (inside || t2m(end) - t2m(start) <= 0) {
                      setStart(p.start);
                      setEnd(p.end);
                    } else if (t2m(p.start) >= t2m(end)) setEnd(p.end);
                    else if (t2m(p.end) <= t2m(start)) setStart(p.start);
                    else {
                      setStart(p.start);
                      setEnd(p.end);
                    }
                  }}
                >
                  {p.name}
                </button>
              );
            })}
          </div>
          <p className="hint">한 교시를 누른 뒤 다른 교시를 누르면 그 사이가 모두 들어가요.</p>
        </details>

        <div className="field-label">색</div>
        <div className="swatch-row">
          {PALETTE.map((c) => (
            <button
              type="button"
              key={c}
              className={`swatch${shownColor === c ? ' on' : ''}`}
              style={{ background: c }}
              aria-label={`색 ${c}`}
              onClick={() => setColor(c)}
            />
          ))}
        </div>

        {touched && problems.length > 0 && (
          <ul className="form-problems">
            {problems.map((p) => <li key={p}>{p}</li>)}
          </ul>
        )}

        {conflicts.length > 0 && (
          <div className="conflict-box">
            <strong>겹치는 일정이 {conflicts.length}개 있어요</strong>
            <ul>
              {conflicts.map((c) => (
                <li key={c.id}>{c.day} {c.start}~{c.end} {c.title}</li>
              ))}
            </ul>
            <label className="check-line">
              <input type="checkbox" checked={keepBoth} onChange={(e) => setKeepBoth(e.target.checked)} />
              겹쳐도 둘 다 남기기
            </label>
          </div>
        )}

        <div className="sheet-actions">
          {isEdit && dayOnly.length > 0 && editing.length > 1 && (
            <button type="button" className="btn ghost danger" onClick={() => onDelete(dayOnly.map((c) => c.id))}>
              {focusDay}요일만 삭제
            </button>
          )}
          {isEdit && (
            <button type="button" className="btn ghost danger" onClick={() => onDelete(editingIds)}>
              {editing.length > 1 ? `${editing.length}개 요일 모두 삭제` : '삭제'}
            </button>
          )}
          <button type="submit" className="btn primary">
            {conflicts.length > 0 && !keepBoth ? '겹치는 일정 바꾸고 넣기' : isEdit ? '고치기' : '넣기'}
          </button>
        </div>
        <p className="hint">넣은 뒤 아래 <b>저장</b>을 눌러야 시간표에 반영돼요.</p>
      </form>
    </div>
  );
};

export default ScheduleEditor;

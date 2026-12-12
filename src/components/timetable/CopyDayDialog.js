import React, { useState } from 'react';
import { DAYS, dayAgenda } from '../../lib/timetable';

// 한 요일 일정을 다른 요일에 그대로 복사 (예: 월요일 시간표를 화~금에)
const CopyDayDialog = ({ classes, fromDay, onCopy, onClose }) => {
  const [targets, setTargets] = useState([]);
  const source = dayAgenda(classes, fromDay);
  const overwritten = targets.filter((d) => classes.some((c) => c.day === d));
  const toggle = (d) => setTargets((p) => (p.includes(d) ? p.filter((x) => x !== d) : [...p, d]));

  return (
    <div className="sheet-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-label="요일 복사">
        <div className="sheet-head">
          <h2>{fromDay}요일 일정 복사</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="닫기">✕</button>
        </div>
        <p className="hint">{source.map((c) => `${c.title} ${c.start}~${c.end}`).join(', ') || '복사할 일정이 없어요.'}</p>
        <div className="field-label">어느 요일에 넣을까요?</div>
        <div className="day-toggle">
          {DAYS.filter((d) => d !== fromDay).map((d) => (
            <button type="button" key={d} className={`day-btn${targets.includes(d) ? ' on' : ''}`} onClick={() => toggle(d)}>
              {d}
            </button>
          ))}
        </div>
        {overwritten.length > 0 && (
          <div className="conflict-box">
            {overwritten.join(', ')}요일의 원래 일정은 지워지고 {fromDay}요일 일정으로 바뀌어요.
          </div>
        )}
        <div className="sheet-actions">
          <button type="button" className="btn ghost" onClick={onClose}>취소</button>
          <button
            type="button"
            className="btn primary"
            disabled={!targets.length || !source.length}
            onClick={() => onCopy(fromDay, targets)}
          >
            복사하기
          </button>
        </div>
      </div>
    </div>
  );
};

export default CopyDayDialog;

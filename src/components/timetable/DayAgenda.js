import React from 'react';
import { DAYS, dayAgenda, formatDuration, freeMinutes, t2m, todayDay } from '../../lib/timetable';

// 휴대폰용 "하루 보기": 요일을 고르고 그날 일정을 큰 줄로 보여 줍니다
const DayAgenda = ({ classes, day, onDayChange, onOpen, onAdd, onCopy }) => {
  const list = dayAgenda(classes, day);
  const today = todayDay();
  return (
    <div className="agenda">
      <div className="agenda-days" role="tablist">
        {DAYS.map((d) => {
          const count = classes.filter((c) => c.day === d).length;
          return (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={d === day}
              className={`agenda-day${d === day ? ' on' : ''}${d === today ? ' today' : ''}`}
              onClick={() => onDayChange(d)}
            >
              <span>{d}</span>
              <small>{count ? `${count}개` : '·'}</small>
            </button>
          );
        })}
      </div>

      <div className="agenda-summary">
        {day}요일 · 일정 {list.length}개 · 비는 시간 {formatDuration(freeMinutes(classes, day)) || '없음'} (08~23시)
      </div>

      {list.length === 0 ? (
        <div className="agenda-empty">
          <p>{day}요일에는 일정이 없어요.</p>
          <button type="button" className="btn primary" onClick={() => onAdd(day)}>+ {day}요일 일정 넣기</button>
        </div>
      ) : (
        <ul className="agenda-list">
          {list.map((c) => (
            <li key={c.id}>
              <button type="button" className="agenda-item" onClick={() => onOpen(c)}>
                <i className="agenda-color" style={{ background: c.color }} />
                <span className="agenda-time">{c.start}<br /><small>{c.end}</small></span>
                <span className="agenda-title">
                  {c.title}
                  <small>{formatDuration(t2m(c.end) - t2m(c.start))}</small>
                </span>
                <span className="agenda-edit">고치기 ›</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="agenda-tools">
        <button type="button" className="btn ghost" onClick={() => onAdd(day)}>+ {day}요일에 넣기</button>
        {list.length > 0 && (
          <button type="button" className="btn ghost" onClick={() => onCopy(day)}>
            {day}요일을 다른 요일로 복사
          </button>
        )}
      </div>
    </div>
  );
};

export default DayAgenda;

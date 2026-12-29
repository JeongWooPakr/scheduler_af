import React, { useRef, useLayoutEffect, useState, useCallback, useMemo, useEffect } from 'react';
import ClassBlock from './ClassBlock';
import { t2m, todayDay } from '../../lib/timetable';

const DESKTOP_PX_PER_MINUTE = 2;
const MOBILE_PX_PER_MINUTE = 0.9;

// 같은 요일에 겹친 일정은 나란히 보이게 칸을 나눕니다 (예전에는 위에 덮여서 안 보였음)
const assignLanes = (classes) => {
  const result = new Map();
  const byDay = {};
  classes.forEach((c) => (byDay[c.day] = byDay[c.day] || []).push(c));
  Object.values(byDay).forEach((list) => {
    const sorted = [...list].sort((a, b) => t2m(a.start) - t2m(b.start) || t2m(b.end) - t2m(a.end));
    let cluster = [];
    let clusterEnd = -1;
    const flush = () => {
      const laneEnds = [];
      const lanes = cluster.map((c) => {
        let lane = laneEnds.findIndex((end) => end <= t2m(c.start));
        if (lane === -1) {
          lane = laneEnds.length;
          laneEnds.push(0);
        }
        laneEnds[lane] = t2m(c.end);
        return lane;
      });
      cluster.forEach((c, i) => result.set(c.id, { lane: lanes[i], lanes: laneEnds.length }));
      cluster = [];
    };
    sorted.forEach((c) => {
      if (cluster.length && t2m(c.start) >= clusterEnd) flush();
      cluster.push(c);
      clusterEnd = Math.max(clusterEnd, t2m(c.end));
    });
    if (cluster.length) flush();
  });
  return result;
};

const nowMinutesKst = () => {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  return d.getUTCHours() * 60 + d.getUTCMinutes();
};

const TimetableGrid = ({ periods, days, classes, onCellClick, onBlockClick, newIds }) => {
  const containerRef = useRef(null);
  const dayThRefs = useRef({});
  const rowRefs = useRef([]);
  const [rowMeta, setRowMeta] = useState([]);
  const [colMeta, setColMeta] = useState({});
  const [ready, setReady] = useState(false);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 768px)').matches);
  const [now, setNow] = useState(nowMinutesKst);
  const today = todayDay();

  useEffect(() => {
    const id = setInterval(() => setNow(nowMinutesKst()), 60 * 1000);
    return () => clearInterval(id);
  }, []);

  useLayoutEffect(() => {
    const media = window.matchMedia('(max-width: 768px)');
    const update = () => setCompact(media.matches);
    update();
    media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);

  const measure = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;
    const crect = container.getBoundingClientRect();

    const rows = periods.map((p, i) => {
      const el = rowRefs.current[i];
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { startMin: t2m(p.start), endMin: t2m(p.end), top: r.top - crect.top, height: r.height };
    });

    const cols = {};
    days.forEach((d) => {
      const th = dayThRefs.current[d];
      if (!th) return;
      const r = th.getBoundingClientRect();
      cols[d] = { left: r.left - crect.left, width: r.width };
    });

    setRowMeta(rows);
    setColMeta(cols);
    setReady(true);
  }, [periods, days]);

  useLayoutEffect(() => {
    measure();
    const el = containerRef.current;
    // 창 크기뿐 아니라 시간표 칸 크기가 바뀔 때도 다시 잽니다
    const ro = el ? new ResizeObserver(measure) : null;
    if (el) ro.observe(el);
    window.addEventListener('resize', measure);
    return () => {
      ro?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [measure, compact]);

  const lanes = useMemo(() => assignLanes(classes), [classes]);

  // 지금 시각 선 (오늘 칸에만)
  const nowLine = useMemo(() => {
    if (!ready || !colMeta[today]) return null;
    const row = rowMeta.find((r) => r && now >= r.startMin && now < r.endMin);
    if (!row) return null;
    const top = row.top + ((now - row.startMin) / (row.endMin - row.startMin)) * row.height;
    return { top, left: colMeta[today].left, width: colMeta[today].width };
  }, [ready, rowMeta, colMeta, today, now]);

  return (
    <div className={`grid-container${compact ? ' is-compact' : ''}`}>
      <div className="timetable-canvas" ref={containerRef}>
        <table className="timetable">
          <thead>
            <tr>
              <th>교시</th>
              {days.map((d) => (
                <th
                  key={d}
                  ref={(el) => (dayThRefs.current[d] = el)}
                  className={`${d === today ? 'is-today' : ''}${d === '토' ? ' sat' : ''}${d === '일' ? ' sun' : ''}`}
                >
                  {d}
                </th>
              ))}
              {!compact && <th>시간</th>}
            </tr>
          </thead>
          <tbody>
            {periods.map((p, idx) => {
              const duration = t2m(p.end) - t2m(p.start);
              const isBreak = p.name === '쉬는시간';
              const isMeal = p.name === '점심' || p.name === '저녁';
              const periodLabel = isBreak ? '' : p.name.replace('교시', '');
              return (
                <tr
                  key={idx}
                  className={isBreak ? 'is-break' : isMeal ? 'is-meal' : undefined}
                  ref={(el) => (rowRefs.current[idx] = el)}
                  style={{
                    height: `${isBreak ? (compact ? 4 : 7) : duration * (compact ? MOBILE_PX_PER_MINUTE : DESKTOP_PX_PER_MINUTE)}px`,
                  }}
                >
                  {/* 휴대폰: 오른쪽 시간 열을 없애고, 왼쪽 고정 열에 교시와 시작 시간만 */}
                  <td className={compact ? 'period-cell' : undefined}>
                    {compact && !isBreak ? (
                      <>
                        <b className="period-no">{periodLabel}</b>
                        <span className="period-start">{p.start}</span>
                      </>
                    ) : (
                      periodLabel
                    )}
                  </td>
                  {days.map((day) => (
                    <td
                      key={day}
                      className={`${isBreak ? '' : 'cell-add'}${day === today ? ' is-today' : ''}`}
                      onClick={isBreak ? undefined : () => onCellClick?.(day, p)}
                      title={isBreak ? undefined : `${day} ${p.name} ${p.start}~${p.end}에 일정 넣기`}
                    />
                  ))}
                  {!compact && (
                    <td className="period-time">
                      {!isBreak && (
                        <>
                          <span>{p.start}</span><span className="period-time-separator">~</span><span>{p.end}</span>
                        </>
                      )}
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>

        {ready &&
          classes.map((cls) => {
            const l = lanes.get(cls.id) || { lane: 0, lanes: 1 };
            return (
              <ClassBlock
                key={cls.id}
                cls={cls}
                rowMeta={rowMeta}
                colMeta={colMeta}
                onOpen={onBlockClick}
                lane={l.lane}
                lanes={l.lanes}
                isNew={newIds?.has(cls.id)}
              />
            );
          })}
        {nowLine && (
          <div className="now-line" style={{ top: nowLine.top, left: nowLine.left, width: nowLine.width }} aria-hidden="true" />
        )}
      </div>
    </div>
  );
};

export default TimetableGrid;

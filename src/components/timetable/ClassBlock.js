import React from 'react';
import { t2m, formatTime } from '../../lib/timetable';

const computeBlockRect = (cls, rowMeta, colMeta) => {
  const s = t2m(cls.start);
  const e = t2m(cls.end);
  let top = null;
  let height = 0;
  rowMeta.forEach((row) => {
    if (!row) return;
    const { startMin, endMin, top: rTop, height: rH } = row;
    const os = Math.max(s, startMin);
    const oe = Math.min(e, endMin);
    if (os < oe) {
      const fracStart = (os - startMin) / (endMin - startMin);
      const fracLen = (oe - os) / (endMin - startMin);
      if (top === null) top = rTop + fracStart * rH;
      height += fracLen * rH;
    }
  });
  if (top === null) return null;
  const col = colMeta[cls.day];
  if (!col) return null;
  return { top, height, left: col.left, width: col.width };
};

// 블록을 누르면 고치기 창이 열립니다 (예전의 작은 × 버튼 대신)
const ClassBlock = ({ cls, rowMeta, colMeta, onOpen, lane = 0, lanes = 1, isNew }) => {
  const rect = computeBlockRect(cls, rowMeta, colMeta);
  if (!rect) return null;
  const width = rect.width / lanes;
  const short = rect.height < 34;

  return (
    <button
      type="button"
      className={`class-block${isNew ? ' is-new' : ''}${short ? ' is-short' : ''}`}
      style={{
        top: rect.top + 1,
        left: rect.left + lane * width + 1,
        height: Math.max(rect.height - 2, 12),
        width: width - 2,
        background: cls.color,
      }}
      onClick={(e) => {
        e.stopPropagation();
        onOpen?.(cls);
      }}
      title={`${cls.day} ${cls.title} ${cls.start}~${cls.end} (눌러서 고치기)`}
    >
      <strong>{cls.title}</strong>
      {!short && (
        <span className="block-time">
          {formatTime(cls.start)} ~ {formatTime(cls.end)}
        </span>
      )}
    </button>
  );
};

export default ClassBlock;

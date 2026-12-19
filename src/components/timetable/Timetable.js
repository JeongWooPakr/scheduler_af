import React, { useCallback, useEffect, useState } from 'react';
import { useTimetableData } from '../../hooks/useTimetableData';
import TimetableGrid from './TimetableGrid';
import DayAgenda from './DayAgenda';
import ScheduleEditor from './ScheduleEditor';
import CopyDayDialog from './CopyDayDialog';
import { PERIODS, DAYS, groupOf, todayDay, t2m, m2t } from '../../lib/timetable';
import { IS_DEMO, demoReset } from '../../demoMode';
import '../Timetable.css';

const useIsPhone = () => {
  const [phone, setPhone] = useState(() => window.matchMedia('(max-width: 768px)').matches);
  useEffect(() => {
    const m = window.matchMedia('(max-width: 768px)');
    const f = () => setPhone(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, []);
  return phone;
};

export default function Timetable({ user, isAdminView = false }) {
  const {
    classes, loading, loadError, saving, hasChanges, changeCount, canUndo,
    upsert, removeIds, copyDayTo, undo, discardChanges, handleSaveChanges, studentName,
  } = useTimetableData(user, isAdminView);

  const isPhone = useIsPhone();
  const [view, setView] = useState(null); // 'week' | 'day' (처음엔 화면 크기로 정함)
  const [day, setDay] = useState(todayDay());
  const [editor, setEditor] = useState(null); // { initial, editing, focusDay }
  const [copyFrom, setCopyFrom] = useState(null);
  const [toast, setToast] = useState(null);
  const [newIds, setNewIds] = useState(new Set());
  // 관리자가 학생 시간표를 볼 때는 오늘 하루부터 (학생 본인 화면은 그대로)
  const currentView = view || (isAdminView || isPhone ? 'day' : 'week');

  const showToast = useCallback((text, tone = 'ok') => {
    setToast({ text, tone, key: Date.now() });
  }, []);
  useEffect(() => {
    if (!toast) return undefined;
    const id = setTimeout(() => setToast(null), 3500);
    return () => clearTimeout(id);
  }, [toast]);

  const openNew = (preset = {}) => setEditor({ initial: { days: [day], ...preset }, editing: null });
  const openEdit = (cls) => {
    const group = groupOf(cls, classes);
    setEditor({
      initial: { title: cls.title, days: group.map((c) => c.day), start: cls.start, end: cls.end, color: cls.color },
      editing: group,
      focusDay: cls.day,
    });
  };

  // 빈 칸을 누르면 그 요일·교시가 채워진 채로 열림
  const onCellClick = (cellDay, period) => {
    const len = t2m(period.end) - t2m(period.start);
    const start = period.start;
    const end = len >= 50 ? period.end : m2t(t2m(start) + 60);
    setDay(cellDay);
    openNew({ days: [cellDay], start, end });
  };

  const onSubmit = (draft, opts) => {
    const result = upsert(draft, opts);
    setEditor(null);
    setNewIds(new Set(result.added.map((c) => c.id)));
    const removed = result.removed.length ? `, 겹친 일정 ${result.removed.length}개는 뺐어요` : '';
    showToast(`${draft.title} ${draft.days.join('·')} ${draft.start}~${draft.end} 넣었어요${removed}. 저장을 눌러 주세요.`);
  };

  const onDelete = (ids) => {
    removeIds(ids);
    setEditor(null);
    showToast(`${ids.length}개 지웠어요. 되돌리기로 살릴 수 있어요.`, 'warn');
  };

  const onSave = async () => {
    const { ok } = await handleSaveChanges();
    setNewIds(new Set());
    showToast(ok ? (IS_DEMO ? '저장했어요 (체험 모드: 이 브라우저에만 저장)' : '저장했어요') : '저장하지 못했어요. 인터넷 연결을 확인하고 다시 눌러 주세요.', ok ? 'ok' : 'error');
  };

  // Ctrl/⌘+S 저장, Ctrl/⌘+Z 되돌리기
  useEffect(() => {
    const onKey = (e) => {
      if (!(e.metaKey || e.ctrlKey) || editor) return;
      if (e.key === 's' && hasChanges && !saving) {
        e.preventDefault();
        onSave();
      } else if (e.key === 'z' && canUndo) {
        e.preventDefault();
        undo();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });


  if (loading) {
    return <div className="timetable-loading">시간표를 불러오는 중이에요...</div>;
  }

  return (
    <div className={`timetable-wrapper${hasChanges ? ' has-bar' : ''}`}>
      {IS_DEMO && !isAdminView && (
        <div className="demo-banner">
          체험 모드예요. 실제 사이트와 DB에는 아무것도 저장되지 않아요.
          <button type="button" onClick={() => { demoReset(); window.location.reload(); }}>예시로 되돌리기</button>
        </div>
      )}
      {loadError && <div className="error-banner">{loadError}</div>}

      <div className="tt-head">
        <div>
          <h1 className="page-title">{studentName ? `${studentName} 님의 시간표` : '시간표'}</h1>
        </div>
        <div className="tt-tools">
          <div className="seg" role="tablist" aria-label="보기 방식">
            <button type="button" className={currentView === 'week' ? 'on' : ''} onClick={() => setView('week')}>주간</button>
            <button type="button" className={currentView === 'day' ? 'on' : ''} onClick={() => setView('day')}>{isAdminView ? '오늘' : '하루'}</button>
          </div>
          <button type="button" className="btn primary add-btn" onClick={() => openNew()}>+ 일정 넣기</button>
        </div>
      </div>

      {classes.length === 0 && (
        <div className="empty-guide">
          <strong>아직 시간표가 비어 있어요.</strong>
          <span>학교·학원처럼 독서실에 없는 시간을 넣어 주세요. {currentView === 'week' ? '빈 칸을 눌러도 바로 넣을 수 있어요.' : ''}</span>
          <button type="button" className="btn ghost" onClick={() => openNew({ title: '학교', days: ['월', '화', '수', '목', '금'], start: '08:00', end: '16:00' })}>
            학교 시간부터 넣기
          </button>
        </div>
      )}

      {currentView === 'week' ? (
        <>
          <p className="tt-tip">빈 칸을 누르면 그 시간에 일정을 넣고, 일정을 누르면 고치거나 지울 수 있어요.</p>
          <TimetableGrid
            periods={PERIODS}
            days={DAYS}
            classes={classes}
            onCellClick={onCellClick}
            onBlockClick={openEdit}
            newIds={newIds}
          />
        </>
      ) : (
        <DayAgenda
          classes={classes}
          day={day}
          onDayChange={setDay}
          onOpen={openEdit}
          onAdd={(d) => openNew({ days: [d] })}
          onCopy={setCopyFrom}
        />
      )}

      {/* 저장 안 한 변경이 있으면 아래에 고정 막대 */}
      {hasChanges && (
        <div className="save-bar" role="status">
          <span className="save-bar-text">저장 안 한 변경 {changeCount}건</span>
          <button type="button" className="btn ghost" onClick={undo} disabled={!canUndo}>되돌리기</button>
          <button type="button" className="btn ghost" onClick={discardChanges}>모두 취소</button>
          <button type="button" className="btn save" onClick={onSave} disabled={saving}>
            {saving ? '저장 중...' : '저장'}
          </button>
        </div>
      )}

      {!hasChanges && canUndo && (
        <div className="save-bar slim">
          <button type="button" className="btn ghost" onClick={undo}>방금 바꾼 것 되돌리기</button>
        </div>
      )}

      {toast && (
        <div key={toast.key} className={`toast ${toast.tone}`} role="alert">{toast.text}</div>
      )}

      {editor && (
        <ScheduleEditor
          initial={editor.initial}
          editing={editor.editing}
          focusDay={editor.focusDay}
          classes={classes}
          onSubmit={onSubmit}
          onDelete={onDelete}
          onClose={() => setEditor(null)}
        />
      )}

      {copyFrom && (
        <CopyDayDialog
          classes={classes}
          fromDay={copyFrom}
          onClose={() => setCopyFrom(null)}
          onCopy={(from, targets) => {
            copyDayTo(from, targets);
            setCopyFrom(null);
            showToast(`${from}요일 일정을 ${targets.join('·')}요일에 복사했어요. 저장을 눌러 주세요.`);
          }}
        />
      )}
    </div>
  );
}

import { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { loadTimetable, saveSchedules } from '../services/supabaseService';
import { applyDraft, copyDay, countChanges, findOverlaps } from '../lib/timetable';

/**
 * 시간표 상태 관리
 * - 바꾼 내용은 바로 저장하지 않고 모아 두었다가 "저장"으로 한 번에 보냅니다 (기존 방식 유지).
 * - 되돌리기(최근 20번), 바뀐 건수, 저장 안 하고 나가려 할 때 경고를 더했습니다.
 */
export const useTimetableData = (user, isAdminView = false) => {
  const [studentName, setStudentName] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [classes, setClasses] = useState([]);
  const [saved, setSaved] = useState([]);
  const history = useRef([]);
  const [historySize, setHistorySize] = useState(0);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      if (!user) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setLoadError('');
      const { studentName: name, classes: list, error } = await loadTimetable(user, isAdminView);
      if (!alive) return;
      if (error) {
        console.error('Error fetching timetable data:', error);
        setLoadError('시간표를 불러오지 못했어요. 새로고침해 주세요.');
      }
      setStudentName(name);
      setClasses(list);
      setSaved(list);
      history.current = [];
      setHistorySize(0);
      setLoading(false);
    };
    run();
    return () => {
      alive = false;
    };
  }, [user, isAdminView]);

  const changeCount = useMemo(() => countChanges(saved, classes), [saved, classes]);
  const hasChanges = changeCount > 0;

  // 저장 안 한 채로 창을 닫거나 새로고침하면 브라우저가 한 번 물어봅니다.
  useEffect(() => {
    if (!hasChanges) return undefined;
    const warn = (e) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [hasChanges]);

  // 지금 화면의 시간표 (콜백 안에서 최신 값을 쓰려고 ref 로도 들고 있음)
  const classesRef = useRef(classes);
  classesRef.current = classes;

  const commit = useCallback((next) => {
    const prev = classesRef.current;
    const value = typeof next === 'function' ? next(prev) : next;
    history.current = [...history.current.slice(-19), prev];
    setHistorySize(history.current.length);
    classesRef.current = value;
    setClasses(value);
    return value;
  }, []);

  const undo = useCallback(() => {
    const prev = history.current.pop();
    setHistorySize(history.current.length);
    if (prev) setClasses(prev);
  }, []);

  // 추가·수정: draft = { title, days, start, end, color }, opts = { replaceIds }
  const upsert = useCallback(
    (draft, opts) => {
      const result = applyDraft(classesRef.current, draft, opts);
      commit(result.classes);
      return result;
    },
    [commit]
  );

  const removeIds = useCallback(
    (ids) => commit((prev) => prev.filter((c) => !ids.includes(c.id))),
    [commit]
  );

  const copyDayTo = useCallback(
    (fromDay, toDays) => commit((prev) => copyDay(prev, fromDay, toDays)),
    [commit]
  );

  const discardChanges = useCallback(() => {
    commit(saved);
  }, [commit, saved]);

  const handleSaveChanges = useCallback(async () => {
    // 같은 요일에 시간이 겹치는 일정이 있으면 저장하지 않습니다
    const clash = findOverlaps(classes);
    if (clash.length) return { ok: false, overlaps: clash };
    setSaving(true);
    const { data, error } = await saveSchedules(user, classes);
    setSaving(false);
    if (error) {
      console.error('Save Error:', error);
      return { ok: false };
    }
    const next = data || classes;
    setClasses(next);
    setSaved(next);
    history.current = [];
    setHistorySize(0);
    return { ok: true };
  }, [user, classes]);

  return {
    studentName,
    loading,
    loadError,
    saving,
    classes,
    hasChanges,
    changeCount,
    canUndo: historySize > 0,
    upsert,
    removeIds,
    copyDayTo,
    undo,
    discardChanges,
    handleSaveChanges,
  };
};

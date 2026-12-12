import { supabase } from '../supabaseClient';
import { IS_DEMO, demoLoad, demoSave } from '../demoMode';

const fromDb = (item) => ({
  ...item,
  start: item.start_time?.substring(0, 5),
  end: item.end_time?.substring(0, 5),
});

/**
 * 시간표와 학생 이름을 불러옵니다.
 * @returns {{ studentName: string, classes: Array, error?: any }}
 */
export const loadTimetable = async (user, isAdminView = false) => {
  if (!user) return { studentName: '', classes: [] };
  if (IS_DEMO) return { studentName: user.name || '체험 학생', classes: demoLoad() };

  if (isAdminView) {
    const { data, error } = await supabase.rpc('get_schedule_for_student', { student_id: user.id });
    return { studentName: user.name || '', classes: (data || []).map(fromDb), error };
  }
  const { data, error } = await supabase.rpc('get_user_timetable_data', { p_user_id: user.id });
  return {
    studentName: data?.student_name || user.email?.split('@')[0] || '',
    classes: (data?.schedules || []).map(fromDb),
    error,
  };
};

/**
 * 사용자의 시간표 전체를 덮어씁니다. (DB 함수 overwrite_user_schedule, 구글 시트 전송 포함)
 * @returns {{ data: Array|null, error: any }}
 */
export const saveSchedules = async (user, schedules) => {
  if (IS_DEMO) return { data: demoSave(schedules), error: null, demo: true };

  const newSchedulesForDB = schedules.map(({ day, title, start, end, color }) => ({
    day,
    title,
    start_time: start,
    end_time: end,
    color,
  }));

  const { data, error } = await supabase.rpc('overwrite_user_schedule', {
    p_user_id: user.id,
    p_schedules: newSchedulesForDB,
  });

  return { data: data ? data.map(fromDb) : null, error };
};

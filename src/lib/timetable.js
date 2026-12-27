// 시간표 계산을 한곳에 모은 순수 함수들 (화면과 분리해서 시험하기 쉽게)

export const DAYS = ['월', '화', '수', '목', '금', '토', '일'];

export const PERIODS = [
  { name: '0교시', start: '08:00', end: '08:50' }, { name: '쉬는시간', start: '08:50', end: '09:00' },
  { name: '1교시', start: '09:00', end: '10:10' }, { name: '쉬는시간', start: '10:10', end: '10:20' },
  { name: '2교시', start: '10:20', end: '11:20' }, { name: '쉬는시간', start: '11:20', end: '11:30' },
  { name: '3교시', start: '11:30', end: '12:20' }, { name: '점심', start: '12:20', end: '13:30' },
  { name: '4교시', start: '13:30', end: '14:40' }, { name: '쉬는시간', start: '14:40', end: '14:50' },
  { name: '5교시', start: '14:50', end: '16:00' }, { name: '쉬는시간', start: '16:00', end: '16:10' },
  { name: '6교시', start: '16:10', end: '17:30' }, { name: '저녁', start: '17:30', end: '19:00' },
  { name: '7교시', start: '19:00', end: '20:20' }, { name: '쉬는시간', start: '20:20', end: '20:30' },
  { name: '8교시', start: '20:30', end: '21:50' }, { name: '쉬는시간', start: '21:50', end: '22:00' },
  { name: '9교시', start: '22:00', end: '23:00' },
];

// 수업 교시만 (쉬는시간·식사 제외)
export const CLASS_PERIODS = PERIODS.filter((p) => p.name.endsWith('교시'));

export const DAY_START = '08:00';
export const DAY_END = '23:00';

export const DAY_PRESETS = [
  { label: '평일', days: ['월', '화', '수', '목', '금'] },
  { label: '주말', days: ['토', '일'] },
  { label: '월수금', days: ['월', '수', '금'] },
  { label: '화목', days: ['화', '목'] },
  { label: '매일', days: DAYS },
];

export const COMMON_TITLES = ['학교', '학원', '수학', '영어', '국어', '과학', '과외'];

export const PALETTE = [
  '#FFADAD', '#FFD6A5', '#FDFFB6', '#CAFFBF', '#9BF6FF',
  '#A0C4FF', '#BDB2FF', '#FFC6FF', '#E4F1EE', '#F8C8DC',
];

export const t2m = (t) => {
  if (!t) return 0;
  const [h, m] = String(t).split(':').map(Number);
  return h * 60 + (m || 0);
};

export const m2t = (min) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

export const formatTime = (time) => {
  if (!time) return '';
  const [h, m] = time.split(':').map(Number);
  const suffix = h >= 12 ? '오후' : '오전';
  const hour12 = ((h + 11) % 12) + 1;
  return m ? `${suffix} ${hour12}:${String(m).padStart(2, '0')}` : `${suffix} ${hour12}시`;
};

export const formatDuration = (minutes) => {
  if (minutes <= 0) return '';
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (!h) return `${m}분`;
  return m ? `${h}시간 ${m}분` : `${h}시간`;
};

// 08:00 ~ 23:00 사이 10분 단위 선택지
export const timeOptions = (step = 10, from = DAY_START, to = DAY_END) => {
  const out = [];
  for (let m = t2m(from); m <= t2m(to); m += step) out.push(m2t(m));
  return out;
};

export const sortDays = (days) => [...days].sort((a, b) => DAYS.indexOf(a) - DAYS.indexOf(b));

export const overlaps = (aStart, aEnd, bStart, bEnd) =>
  Math.max(t2m(aStart), t2m(bStart)) < Math.min(t2m(aEnd), t2m(bEnd));

// 같은 과목은 같은 색, 처음 보는 과목은 아직 안 쓴 색부터
export const pickColor = (title, classes) => {
  const found = classes.find((c) => c.title === title && c.color);
  if (found) return found.color;
  const used = new Set(classes.map((c) => c.color));
  const free = PALETTE.find((c) => !used.has(c));
  if (free) return free;
  let hash = 0;
  for (const ch of title) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return PALETTE[hash % PALETTE.length];
};

// 과목·시간·색이 같은 일정을 한 묶음으로 봅니다 (예: 학교 월~금 08:00-12:00)
export const groupKey = (c) => `${c.title}|${c.start}|${c.end}|${c.color || ''}`;

export const groupOf = (cls, classes) => classes.filter((c) => groupKey(c) === groupKey(cls));

// 입력값 확인. 문제가 없으면 빈 배열
export const validateDraft = ({ title, days, start, end }) => {
  const problems = [];
  if (!title || !title.trim()) problems.push('과목 이름을 적어 주세요.');
  if (!days || !days.length) problems.push('요일을 하나 이상 골라 주세요.');
  if (!start || !end) problems.push('시작과 끝 시간을 골라 주세요.');
  else if (t2m(start) >= t2m(end)) problems.push('끝 시간이 시작 시간보다 늦어야 해요.');
  else if (t2m(start) < t2m(DAY_START) || t2m(end) > t2m(DAY_END))
    problems.push('08:00 ~ 23:00 사이로 골라 주세요.');
  return problems;
};

// 새 일정과 겹치는 기존 일정 (수정 중인 일정 자신은 빼고)
export const findConflicts = ({ days, start, end }, classes, ignoreIds = []) => {
  const ignore = new Set(ignoreIds);
  return classes.filter(
    (c) => !ignore.has(c.id) && days.includes(c.day) && overlaps(start, end, c.start, c.end)
  );
};

// 같은 요일에 시간이 겹치는 일정 쌍 (겹친 채로는 저장하지 않습니다)
export const findOverlaps = (classes) => {
  const out = [];
  classes.forEach((a, i) => {
    classes.slice(i + 1).forEach((b) => {
      if (a.day === b.day && overlaps(a.start, a.end, b.start, b.end)) out.push([a, b]);
    });
  });
  return out;
};

let tempSeq = 0;
export const tempId = () => `temp_${Date.now()}_${tempSeq++}`;

/**
 * 추가 또는 수정 결과를 계산합니다.
 * - replaceIds: 수정할 때 원래 묶음의 id (먼저 지움)
 * - 겹치는 기존 일정은 지우고 새 일정을 넣습니다. (겹친 채로 두는 선택지는 없앴어요)
 */
export const applyDraft = (classes, draft, { replaceIds = [] } = {}) => {
  const title = draft.title.trim();
  const remaining = classes.filter((c) => !replaceIds.includes(c.id));
  const conflicts = findConflicts({ ...draft, title }, remaining);
  const conflictIds = new Set(conflicts.map((c) => c.id));
  const color = draft.color || pickColor(title, remaining);
  const items = sortDays(draft.days).map((day) => ({
    id: tempId(),
    day,
    title,
    start: draft.start,
    end: draft.end,
    color,
  }));
  return {
    classes: [...remaining.filter((c) => !conflictIds.has(c.id)), ...items],
    removed: conflicts.filter((c) => conflictIds.has(c.id)),
    added: items,
  };
};

// 한 요일의 일정을 다른 요일로 복사 (대상 요일의 기존 일정은 지움)
export const copyDay = (classes, fromDay, toDays) => {
  const source = classes.filter((c) => c.day === fromDay);
  const targets = toDays.filter((d) => d !== fromDay);
  const kept = classes.filter((c) => !targets.includes(c.day));
  const copies = targets.flatMap((day) => source.map((c) => ({ ...c, id: tempId(), day })));
  return [...kept, ...copies];
};

// 하루 일정 목록 (시간순)
export const dayAgenda = (classes, day) =>
  classes.filter((c) => c.day === day).sort((a, b) => t2m(a.start) - t2m(b.start));

// 일정이 비어 있는 시간 (독서실에서 공부할 수 있는 시간) — 08:00~23:00 기준
export const freeMinutes = (classes, day) => {
  const busy = dayAgenda(classes, day).map((c) => [t2m(c.start), t2m(c.end)]);
  let total = t2m(DAY_END) - t2m(DAY_START);
  let cursorEnd = t2m(DAY_START);
  busy.forEach(([s, e]) => {
    const from = Math.max(s, cursorEnd);
    const to = Math.min(e, t2m(DAY_END));
    if (to > from) total -= to - from;
    cursorEnd = Math.max(cursorEnd, e);
  });
  return Math.max(0, total);
};

// 저장된 내용과 지금 화면의 차이 (저장 버튼 옆에 "3건 바뀜"으로 보여 줌)
export const countChanges = (saved, current) => {
  const sig = (c) => `${c.day}|${c.title}|${c.start}|${c.end}|${c.color}`;
  const a = new Map();
  saved.forEach((c) => a.set(sig(c), (a.get(sig(c)) || 0) + 1));
  let diff = 0;
  current.forEach((c) => {
    const n = a.get(sig(c)) || 0;
    if (n > 0) a.set(sig(c), n - 1);
    else diff += 1;
  });
  a.forEach((n) => (diff += n));
  return diff;
};

// 교시 행 클릭 → 그 교시 시작·끝 시간
export const periodRange = (fromName, toName) => {
  const a = CLASS_PERIODS.find((p) => p.name === fromName);
  const b = CLASS_PERIODS.find((p) => p.name === toName) || a;
  if (!a) return null;
  return t2m(a.start) <= t2m(b.start) ? { start: a.start, end: b.end } : { start: b.start, end: a.end };
};

export const todayDay = (date = new Date()) => {
  // 한국 시간 기준 요일
  const kst = new Date(date.getTime() + 9 * 3600 * 1000);
  return DAYS[(kst.getUTCDay() + 6) % 7];
};

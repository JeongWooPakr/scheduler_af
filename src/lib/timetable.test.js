import {
  applyDraft, validateDraft, findConflicts, copyDay, countChanges, freeMinutes,
  pickColor, groupOf, periodRange, todayDay, PALETTE, findOverlaps,
} from './timetable';

const base = [
  { id: 'a', day: '월', title: '학교', start: '08:00', end: '16:00', color: '#FDFFB6' },
  { id: 'b', day: '화', title: '학교', start: '08:00', end: '16:00', color: '#FDFFB6' },
  { id: 'c', day: '월', title: '영어', start: '18:30', end: '21:30', color: '#9BF6FF' },
];

test('입력 확인: 빈 과목, 요일 없음, 시간 거꾸로', () => {
  expect(validateDraft({ title: ' ', days: [], start: '10:00', end: '09:00' })).toHaveLength(3);
  expect(validateDraft({ title: '수학', days: ['월'], start: '07:00', end: '09:00' })).toEqual([
    '08:00 ~ 23:00 사이로 골라 주세요.',
  ]);
  expect(validateDraft({ title: '수학', days: ['월'], start: '18:00', end: '20:00' })).toEqual([]);
});

test('겹침: 끝과 시작이 맞닿으면 겹치지 않음', () => {
  expect(findConflicts({ days: ['월'], start: '16:00', end: '18:30' }, base)).toEqual([]);
  expect(findConflicts({ days: ['월', '화'], start: '15:00', end: '17:00' }, base).map((c) => c.id)).toEqual(['a', 'b']);
});

test('추가: 겹치는 일정은 빼고 새 일정을 넣음 (같이 두기 없음)', () => {
  const draft = { title: '수학', days: ['월'], start: '19:00', end: '21:00' };
  const r1 = applyDraft(base, draft);
  expect(r1.removed.map((c) => c.id)).toEqual(['c']);
  expect(r1.classes).toHaveLength(3);
  const r2 = applyDraft(base, draft, { conflictMode: 'keep' });
  expect(r2.removed.map((c) => c.id)).toEqual(['c']);
  expect(findOverlaps(r2.classes)).toEqual([]);
});

test('겹침 찾기: 같은 요일 겹치는 쌍만', () => {
  const list = [
    { id: 'x', day: '월', title: '학교', start: '08:00', end: '17:00' },
    { id: 'y', day: '월', title: '수학학원', start: '10:00', end: '14:00' },
    { id: 'z', day: '화', title: '수학학원', start: '10:00', end: '14:00' },
    { id: 'w', day: '월', title: '영어', start: '17:00', end: '18:00' },
  ];
  expect(findOverlaps(list).map(([a, b]) => a.id + b.id)).toEqual(['xy']);
});

test('수정: 묶음(월·화 학교)을 지우고 새 시간으로', () => {
  const group = groupOf(base[0], base);
  expect(group.map((c) => c.id)).toEqual(['a', 'b']);
  const r = applyDraft(base, { title: '학교', days: ['월', '화', '수'], start: '08:00', end: '15:00', color: '#FDFFB6' }, { replaceIds: ['a', 'b'] });
  expect(r.classes.filter((c) => c.title === '학교').map((c) => `${c.day}${c.end}`)).toEqual(['월15:00', '화15:00', '수15:00']);
  expect(r.removed).toEqual([]);
});

test('같은 과목은 같은 색, 새 과목은 안 쓴 색', () => {
  expect(pickColor('영어', base)).toBe('#9BF6FF');
  const c = pickColor('국어', base);
  expect(PALETTE).toContain(c);
  expect(['#FDFFB6', '#9BF6FF']).not.toContain(c);
});

test('요일 복사: 대상 요일 원래 일정은 바뀜', () => {
  const out = copyDay(base, '월', ['화', '수']);
  expect(out.filter((c) => c.day === '화').map((c) => c.title).sort()).toEqual(['영어', '학교']);
  expect(out.filter((c) => c.day === '수')).toHaveLength(2);
  expect(out.filter((c) => c.day === '월')).toHaveLength(2);
});

test('바뀐 건수', () => {
  expect(countChanges(base, base)).toBe(0);
  expect(countChanges(base, base.slice(1))).toBe(1);
  const moved = [{ ...base[0], end: '15:00' }, base[1], base[2]];
  expect(countChanges(base, moved)).toBe(2);
});

test('비는 시간 (08~23시 = 900분)', () => {
  expect(freeMinutes(base, '월')).toBe(900 - 480 - 180);
  expect(freeMinutes(base, '일')).toBe(900);
  const overlapped = [...base, { id: 'd', day: '월', title: 'x', start: '15:00', end: '17:00' }];
  expect(freeMinutes(overlapped, '월')).toBe(900 - 540 - 180);
});

test('교시 범위', () => {
  expect(periodRange('1교시', '3교시')).toEqual({ start: '09:00', end: '12:20' });
  expect(periodRange('3교시', '1교시')).toEqual({ start: '09:00', end: '12:20' });
});

test('한국 시간 요일', () => {
  // 2026-12-11 16:00 UTC = 12-12 토 01:00 KST
  expect(todayDay(new Date('2026-12-11T16:00:00Z'))).toBe('토');
});

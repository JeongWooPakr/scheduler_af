import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import AttendanceCheck from './AttendanceCheck';
import { freshState, STUDENTS } from './__fixtures__/fakeSupabase';

jest.mock('../../supabaseClient', () => require('./__fixtures__/fakeSupabase').mockModule);

beforeEach(() => {
  global.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView = () => {};
  global.__fake = freshState();
  window.localStorage.clear();
});

test('처음에는 같은 화면의 좌석 보기: 확인 한 번 + 배치도, 없는 학생만 빨갛게', async () => {
  render(<AttendanceCheck students={STUDENTS} />);
  await waitFor(() => expect(screen.getByTitle(/^2번 /)).toHaveClass('att-missing'));
  expect(screen.getByTitle(/^4번 /)).toHaveClass('att-missing'); // 외출
  expect(screen.getByTitle(/^1번 /)).toHaveClass('seat-in');
  expect(screen.getByTitle(/^3번 /)).toHaveClass('seat-away');
  // 등원 확인은 한 번만 부르고(좌석 보기가 따로 부르지 않음), 기록은 남기지 않음
  expect(global.__fake.invokes.filter((a) => a === 'check')).toHaveLength(1);
  expect(global.__fake.inserts).toHaveLength(0);
});

test('좌석 ↔ 목록은 탭이 아니라 같은 화면 안에서 바뀌고, 숫자 칩을 누르면 그 명단으로 간다', async () => {
  render(<AttendanceCheck students={STUDENTS} />);
  await waitFor(() => expect(screen.getByTitle(/^2번 /)).toBeInTheDocument());

  fireEvent.click(screen.getByRole('tab', { name: '목록' }));
  expect(screen.queryByTitle(/^2번 /)).not.toBeInTheDocument();
  expect(screen.getByText(/^미등원 \(1\)/)).toBeInTheDocument();
  expect(screen.getByText(/^외출 중 \(1\)/)).toBeInTheDocument();
  expect(window.localStorage.getItem('attendance-view')).toBe('list');

  fireEvent.click(screen.getByRole('tab', { name: '좌석' }));
  expect(await screen.findByTitle(/^2번 /)).toBeInTheDocument();
  // 배치도는 그날 캐시를 다시 쓰므로 한 번만 받음
  expect(global.__fake.invokes.filter((a) => a === 'layout')).toHaveLength(1);

  // 좌석 보기에서 "미등원" 숫자 칩 → 목록 보기, 미등원만
  const chip = screen.getAllByRole('button').find((b) => /^미등원/.test(b.textContent) && b.classList.contains('att-chip'));
  fireEvent.click(chip);
  expect(screen.getByText(/^미등원 \(1\)/)).toBeInTheDocument();
  expect(screen.queryByText(/^외출 중 \(1\)/)).not.toBeInTheDocument();
});

test('시트처럼: 있어야 하는 학생 좌석을 누르면 체크되고, 아래 막대에서 지각 +1', async () => {
  window.confirm = () => true;
  render(<AttendanceCheck students={STUDENTS} />);
  await waitFor(() => expect(screen.getByTitle(/^2번 /)).toHaveClass('att-missing'));
  // 관리형 아님(5번)은 이름이 숨겨지는 좌석
  expect(screen.getByTitle(/^5번 /)).toHaveClass('seat-other');

  // AF는 등원이라지만 실제로 없는 1번, 미등원 2번을 체크
  fireEvent.click(screen.getByTitle(/^1번 /));
  fireEvent.click(screen.getByTitle(/^2번 /));
  expect(screen.getByTitle(/^1번 /)).toHaveClass('seat-checked');
  expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  expect(screen.getByText('2명 체크')).toBeInTheDocument();

  // 한 번 더 누르면 체크 해제
  fireEvent.click(screen.getByTitle(/^2번 /));
  expect(screen.getByText('1명 체크')).toBeInTheDocument();
  fireEvent.click(screen.getByTitle(/^2번 /));

  fireEvent.click(screen.getByRole('button', { name: '선택한 2명 지각 처리 (+1)' }));
  await waitFor(() => expect(global.__fake.inserts).toHaveLength(2));
  expect(global.__fake.inserts.map((i) => i.row.check_slot)).toEqual(['dinner', 'dinner']);
  await waitFor(() => expect(screen.getByTitle(/^1번 /)).toHaveTextContent('지각'));
  expect(screen.queryByText(/명 체크$/)).not.toBeInTheDocument();

  fireEvent.click(screen.getByRole('tab', { name: '목록' }));
  const row = screen.getAllByText('이미등').find((el) => el.closest('li')).closest('li');
  expect(within(row).getByText('지각')).toHaveClass('late-done');
});

test('한 명만 체크하면 "다른 벌점"으로 시트를 열어 졸음 등을 줄 수 있고, 바로 좌석에 보인다', async () => {
  render(<AttendanceCheck students={STUDENTS} />);
  await waitFor(() => expect(screen.getByTitle(/^1번 /)).toBeInTheDocument());
  fireEvent.click(screen.getByTitle(/^1번 /));
  fireEvent.click(screen.getByRole('button', { name: '다른 벌점' }));
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: '졸음 +0.5' }));
  await waitFor(() => expect(screen.getByTitle(/^1번 /)).toHaveTextContent('벌점 +0.5'));
  expect(within(screen.getByRole('dialog')).getByRole('button', { name: '✓ 졸음 +0.5' })).toBeInTheDocument();
  expect(within(screen.getByRole('dialog')).getByText(/^벌점 20\.5/)).toBeInTheDocument();
});

test('목록 보기: 미등원·외출 묶음마다 전체 선택 버튼, 시각 버튼은 아무것도 미리 체크하지 않음', async () => {
  render(<AttendanceCheck students={STUDENTS} />);
  await waitFor(() => expect(screen.getByTitle(/^2번 /)).toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: '저녁 후 19:10' }));
  await waitFor(() => expect(screen.getByTitle(/^2번 /)).toBeInTheDocument());
  expect(screen.queryByRole('button', { name: /지각 처리 \(/ })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('tab', { name: '목록' }));
  fireEvent.click(screen.getByRole('button', { name: '미등원 전체 선택' }));
  expect(screen.getByRole('button', { name: '선택한 1명 지각 처리 (+1)' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '외출 전체 선택' }));
  expect(screen.getByRole('button', { name: '선택한 2명 지각 처리 (+1)' })).toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '미등원 전체 해제' }));
  expect(screen.getByRole('button', { name: '선택한 1명 지각 처리 (+1)' })).toBeInTheDocument();
});

test('좌석 보기: 좌석 아래 한 칸에 등원·미등원·일정이 시트처럼 뜬다', async () => {
  render(<AttendanceCheck students={STUDENTS} />);
  await waitFor(() => expect(screen.getByTitle(/^2번 /)).toBeInTheDocument());
  expect(screen.getByTitle(/^1번 /).querySelector('.seat-strip')).toHaveTextContent('등원');
  expect(screen.getByTitle(/^2번 /).querySelector('.seat-strip')).toHaveClass('strip-miss');
  expect(screen.getByTitle(/^3번 /).querySelector('.seat-strip')).toHaveClass('strip-away');
  // 현황판은 목록 보기에만
  expect(screen.queryByText('오늘 등원 현황')).not.toBeInTheDocument();
});

test('오늘 등원 현황판(목록 보기): 지금 없는 학생 칩과 표가 보인다', async () => {
  render(<AttendanceCheck students={STUDENTS} />);
  await waitFor(() => expect(screen.getByTitle(/^2번 /)).toBeInTheDocument());
  fireEvent.click(screen.getByRole('tab', { name: '목록' }));
  expect(await screen.findByText('오늘 등원 현황')).toBeInTheDocument();
  await waitFor(() => expect(document.querySelector('.att-board-table')).toBeInTheDocument());
  expect(screen.getByRole('button', { name: /^지금 와야 하는데 없음/ })).toBeInTheDocument();
});

test('목록은 한 페이지 10명, 전체 선택은 모든 페이지 학생을 고른다', async () => {
  const base = global.__fake.check.rows.find((r) => r.result === '미등원');
  global.__fake.check = {
    ...global.__fake.check,
    rows: Array.from({ length: 23 }, (_, i) => ({
      ...base,
      user_id: `m${i}`,
      name: `학생${String(i + 1).padStart(2, '0')}`,
      seat_no: 100 + i,
    })),
  };
  render(<AttendanceCheck students={STUDENTS} />);
  await screen.findByText('오늘 등원 현황').catch(() => {});
  fireEvent.click(await screen.findByRole('tab', { name: '목록' }));
  const group = (await screen.findByText(/^미등원 \(23\)/)).closest('section');
  expect(within(group).getAllByRole('listitem')).toHaveLength(10);
  expect(within(group).getByText('1~10 / 총 23명')).toBeInTheDocument();
  fireEvent.click(within(group).getByRole('button', { name: '3' }));
  expect(within(group).getAllByRole('listitem')).toHaveLength(3);
  fireEvent.click(within(group).getByRole('button', { name: '미등원 전체 선택' }));
  expect(within(group).getByText('23명 선택됨')).toBeInTheDocument();
  expect(screen.getByRole('button', { name: '선택한 23명 지각 처리 (+1)' })).toBeInTheDocument();
});

test('시각 버튼은 기록을 남기고(record), 교시별 확인 기록에 마지막 확인만 보인다', async () => {
  const d = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  global.__fake.tables.attendance_checks = [
    { checked_at: '2026-12-19T00:10:00Z', check_date: d, check_time: '09:10', slot: 'morning', student_name: '가', seat_no: 1, result: '미등원' },
    { checked_at: '2026-12-19T00:20:00Z', check_date: d, check_time: '09:10', slot: 'morning', student_name: '가', seat_no: 1, result: '등원' },
    { checked_at: '2026-12-19T00:20:00Z', check_date: d, check_time: '09:10', slot: 'morning', student_name: '나', seat_no: 2, result: '미등원' },
  ];
  window.localStorage.setItem('attendance-view', 'list');
  render(<AttendanceCheck students={STUDENTS} />);
  expect(await screen.findByText('오늘 교시별 확인 기록')).toBeInTheDocument();
  const item = await screen.findByText(/대상 2명 · 미등원 1명 · 지각 처리 0명/);
  expect(item).toBeInTheDocument();
});

test('지각 지우기: 확인창 후 그 교시 지각 기록을 지운다 (목록·좌석 둘 다)', async () => {
  const asked = [];
  window.confirm = (text) => {
    asked.push(text);
    return true;
  };
  const d = new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
  render(<AttendanceCheck students={STUDENTS} />);
  await waitFor(() => expect(screen.getByTitle(/^2번 /)).toBeInTheDocument());
  fireEvent.click(screen.getByRole('button', { name: '저녁 후 19:10' }));
  await waitFor(() => expect(screen.getByTitle(/^2번 /)).toBeInTheDocument());
  global.__fake.tables.student_points.push({ id: 'late2', user_id: 'u2', kind: '지각', points: 1, occurred_on: d, check_slot: 'dinner' });
  fireEvent.click(screen.getByRole('button', { name: '저녁 후 19:10' }));
  await waitFor(() => expect(global.__fake.invokes.filter((a) => a === 'check')).toHaveLength(3));
  await waitFor(() => expect(screen.getByTitle(/^2번 /).querySelector('.seat-strip')).toHaveTextContent('지각'));

  // 좌석 보기: 지각 좌석을 누르면 지우기
  fireEvent.click(screen.getByTitle(/^2번 /));
  await waitFor(() => expect(global.__fake.deletes).toContainEqual({ table: 'student_points', id: 'late2' }));
  expect(asked.pop()).toBe('이미등 학생의 19:10 지각을 지우시겠습니까?');
  expect(await screen.findByText('이미등 학생의 19:10 지각을 지웠습니다.')).toBeInTheDocument();
  expect(screen.getByTitle(/^2번 /).querySelector('.seat-strip')).toHaveTextContent('미등원');

  // 목록 보기: 취소 버튼
  global.__fake.tables.student_points.push({ id: 'late3', user_id: 'u2', kind: '지각', points: 1, occurred_on: d, check_slot: 'dinner' });
  fireEvent.click(screen.getByRole('button', { name: '저녁 후 19:10' }));
  fireEvent.click(await screen.findByRole('tab', { name: '목록' }));
  fireEvent.click(await screen.findByRole('button', { name: '취소' }));
  await waitFor(() => expect(global.__fake.deletes).toContainEqual({ table: 'student_points', id: 'late3' }));
});

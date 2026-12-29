import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import StudentConduct from './StudentConduct';
import { LAYOUT_CACHE_KEY } from './SeatMap';
import { CHECK, LAYOUT, STUDENTS, freshState } from './__fixtures__/fakeSupabase';

jest.mock('../../supabaseClient', () => require('./__fixtures__/fakeSupabase').mockModule);

beforeAll(() => {
  global.ResizeObserver = class {
    observe() {}
    disconnect() {}
  };
  Element.prototype.scrollIntoView = function scrollIntoView() {
    global.__scrolledTo = this.getAttribute('data-seat');
  };
});

beforeEach(() => {
  global.__fake = freshState();
  global.__scrolledTo = null;
  window.localStorage.clear();
  jest.spyOn(window, 'confirm').mockReturnValue(true);
});

const seat = (no) => screen.getByTitle(new RegExp(`^${no}번 `));
const sheet = () => screen.getByRole('dialog');
const layoutCalls = () => global.__fake.invokes.filter((a) => a === 'layout').length;
const checkCalls = () => global.__fake.invokes.filter((a) => a === 'check').length;
const openSeats = async (props = {}) => {
  const view = render(<StudentConduct students={STUDENTS} mode="seats" {...props} />);
  await waitFor(() => expect(seat(2)).toHaveClass('att-missing'));
  return view;
};

test('좌석 탭: 있어야 하는데 없는 좌석(미등원·외출)만 빨갛고 나머지는 회색, 벌점 숫자는 안 보인다', async () => {
  await openSeats();
  expect(seat(2)).toHaveClass('att-missing'); // 미등원
  expect(seat(4)).toHaveClass('att-missing'); // 외출
  expect(seat(2)).toHaveTextContent('미등원');
  expect(seat(4)).toHaveTextContent('외출');
  expect(seat(1)).toHaveClass('seat-in'); // 등원
  expect(seat(3)).toHaveClass('seat-away'); // 학원 일정
  expect(seat(3)).toHaveTextContent('수학학원');
  expect(seat(5)).toHaveClass('seat-other'); // 관리형 아님
  [1, 3, 5].forEach((no) => expect(seat(no)).not.toHaveClass('att-missing'));
  expect(seat(6)).toHaveClass('empty');
  expect(seat(1)).not.toHaveTextContent('점'); // 벌점 숫자 없음 (김등원 20점)
  expect(screen.queryByText('관리')).not.toBeInTheDocument();
  // 벌점 버튼은 좌석을 누르기 전엔 없음
  expect(screen.queryByText('지각 +1')).not.toBeInTheDocument();
});

test('맨 위에 없는 학생 이름과 좌석이 나오고, 누르면 그 좌석이 깜빡인다', async () => {
  await openSeats();
  const line = document.querySelector('.missing-line');
  expect(line).toHaveTextContent('19:10 · 없음 2');
  const chip = within(line).getByText('이미등').closest('button');
  expect(chip).toHaveTextContent('이미등 2번');
  expect(within(line).getByText('최외출').closest('button')).toHaveTextContent('외출');
  fireEvent.click(chip);
  expect(seat(2)).toHaveClass('att-flash');
  expect(global.__scrolledTo).toBe('2');
});

test('모두 있으면 "모두 자리에 있어요"', async () => {
  global.__fake.check = { ...CHECK, rows: CHECK.rows.filter((r) => !['미등원', '외출'].includes(r.result)) };
  render(<StudentConduct students={STUDENTS} mode="seats" />);
  expect(await screen.findByText('19:10 · 모두 자리에 있어요')).toBeInTheDocument();
});

test('미등원 좌석을 누르면 벌점 시트가 올라오고, 지각은 교시와 함께 한 번만 기록된다', async () => {
  await openSeats();
  fireEvent.click(seat(2));
  expect(within(sheet()).getByText('이미등')).toBeInTheDocument();
  fireEvent.click(within(sheet()).getByRole('button', { name: '지각 +1' }));
  await waitFor(() => expect(global.__fake.inserts).toHaveLength(1));
  expect(global.__fake.inserts[0].row).toMatchObject({
    user_id: 'u2',
    kind: '지각',
    points: 1,
    check_slot: 'dinner',
    note: '저녁 후 19:10 등원 확인',
  });
  await waitFor(() => expect(within(sheet()).getByText('지각 처리됨')).toBeDisabled());
  expect(seat(2)).toHaveTextContent('지각');
});

test('시트 안에서 방금 준 벌점을 되돌릴 수 있다', async () => {
  await openSeats();
  fireEvent.click(seat(5));
  fireEvent.click(within(sheet()).getByRole('button', { name: '졸음 +0.5' }));
  const undo = await within(sheet()).findByText('되돌리기');
  const added = global.__fake.inserts[0].row;
  expect(added).toMatchObject({ user_id: 'u5', kind: '졸음' });
  expect(added.check_slot).toBeUndefined();
  fireEvent.click(undo);
  await waitFor(() => expect(global.__fake.deletes).toEqual([{ table: 'student_points', id: added.id }]));
  expect(await within(sheet()).findByText(/되돌림/)).toBeInTheDocument();
});

test('등원한 학생의 지각은 교시 없이 일반 벌점으로 기록된다', async () => {
  await openSeats();
  fireEvent.click(seat(1));
  fireEvent.click(within(sheet()).getByRole('button', { name: '지각 +1' }));
  await waitFor(() => expect(global.__fake.inserts).toHaveLength(1));
  expect(global.__fake.inserts[0].row.check_slot).toBeUndefined();
});

test('기록 보기는 상벌점 탭으로 넘긴다', async () => {
  const onOpenRecords = jest.fn();
  await openSeats({ onOpenRecords });
  fireEvent.click(seat(1));
  fireEvent.click(within(sheet()).getByText('기록 보기'));
  expect(onOpenRecords).toHaveBeenCalledWith('u1');
});

test('상벌점 탭은 목록만 (배치도·등원 확인 호출 없음), 넘겨받은 학생 기록이 펼쳐져 있다', async () => {
  render(<StudentConduct students={STUDENTS} mode="list" focusId="u1" />);
  expect(await screen.findByText('12/16 · SNS 10점', { exact: false })).toBeInTheDocument();
  expect(global.__fake.invokes).toEqual([]);
  expect(document.querySelector('.seatmap')).toBeNull();
});

test('배치도는 하루 한 번만 받고, 등원 상태는 탭을 열 때마다 가져온다', async () => {
  const first = await openSeats();
  expect(layoutCalls()).toBe(1);
  expect(JSON.parse(window.localStorage.getItem(LAYOUT_CACHE_KEY)).data.seats).toHaveLength(6);
  first.unmount();

  await openSeats();
  expect(checkCalls()).toBe(2);
  expect(layoutCalls()).toBe(1);

  fireEvent.click(screen.getByText('새로고침'));
  await waitFor(() => expect(layoutCalls()).toBe(2));
});

test('날짜가 지난 저장본은 버리고 새로 받는다', async () => {
  window.localStorage.setItem(LAYOUT_CACHE_KEY, JSON.stringify({ date: '2000-01-01', fetchedAt: '', data: LAYOUT }));
  await openSeats();
  expect(layoutCalls()).toBe(1);
});

test('저장본의 좌석 이름이 낡아도 오늘 확인한 좌석 번호에 앉는다', async () => {
  // 이미등이 오늘 2번 → 6번(저장본에서는 빈 좌석)으로 옮김
  global.__fake.check = { ...CHECK, rows: CHECK.rows.map((r) => (r.user_id === 'u2' ? { ...r, seat_no: 6 } : r)) };
  render(<StudentConduct students={STUDENTS} mode="seats" />);
  await waitFor(() => expect(seat(6)).toHaveClass('att-missing'));
  expect(seat(6)).toHaveTextContent('이미등');
  expect(seat(2)).not.toHaveClass('att-missing');
});

test('왼쪽 띠는 AF 실제 좌석 상태: 학원 일정이 있어도 입실이면 초록, 아래 칸에는 일정 이름', async () => {
  // 박학원: 시간표에는 학원(외부일정)인데 AF에서는 입실
  global.__fake.check = {
    ...CHECK,
    rows: CHECK.rows.map((r) => {
      if (r.user_id === 'u1') return { ...r, af_state: '입실' };
      if (r.user_id === 'u3') return { ...r, af_state: '입실' };
      if (r.user_id === 'u4') return { ...r, af_state: '외출' };
      if (r.user_id === 'u2') return { ...r, af_state: '퇴실' };
      return r;
    }),
  };
  await openSeats();
  await waitFor(() => expect(seat(5)).toHaveClass('in')); // 관리형 아님, AF 입실
  expect(seat(3)).toHaveClass('in');
  expect(seat(3)).toHaveClass('seat-away');
  expect(seat(3).querySelector('.seat-strip')).toHaveTextContent('수학학원');
  expect(seat(1)).toHaveClass('in');
  expect(seat(4)).toHaveClass('out');
  expect(seat(2)).not.toHaveClass('in');
  expect(seat(2)).not.toHaveClass('out');
});

test('상벌점 탭: 검색칸은 하나이고, 학생 고르기와 아래 표를 같이 좁힌다', async () => {
  render(<StudentConduct students={STUDENTS} mode="list" />);
  await screen.findByText('커트라인 30점');
  const boxes = screen.getAllByRole('searchbox');
  expect(boxes).toHaveLength(1);
  fireEvent.change(boxes[0], { target: { value: '이미' } });
  const table = document.querySelector('.conduct-table');
  expect(within(table).getByText('이미등')).toBeInTheDocument();
  expect(within(table).queryByText('김등원')).not.toBeInTheDocument();
  expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
});

test('상벌점 탭: 관리형만 보기 체크박스는 없고, 체크한 학생들에게 벌점을 한꺼번에 준다', async () => {
  render(<StudentConduct students={STUDENTS} mode="list" />);
  await screen.findByText('커트라인 30점');
  expect(screen.queryByText('관리형만 보기')).not.toBeInTheDocument();
  const doze = screen.getByRole('button', { name: '졸음 +0.5' });
  expect(doze).toBeDisabled();
  fireEvent.click(screen.getByRole('checkbox', { name: '김등원 체크' }));
  fireEvent.click(screen.getByRole('checkbox', { name: '이미등 체크' }));
  expect(screen.getByText('2명')).toBeInTheDocument();
  fireEvent.click(doze);
  await waitFor(() => expect(global.__fake.inserts).toHaveLength(2));
  expect(global.__fake.inserts.map((i) => i.row.user_id).sort()).toEqual(['u1', 'u2']);
  expect(global.__fake.inserts.every((i) => i.row.kind === '졸음')).toBe(true);
  const undo = await screen.findByText('되돌리기');
  fireEvent.click(undo);
  await waitFor(() => expect(global.__fake.deletes).toHaveLength(2));
});

test('벌점 버튼은 점수 크기별로 배지 색이 다르다', async () => {
  render(<StudentConduct students={STUDENTS} mode="list" />);
  await screen.findByText('커트라인 30점');
  const badge = (name) => screen.getByRole('button', { name }).querySelector('.pt-badge');
  expect(badge('졸음 +0.5')).toHaveClass('pt-light');
  expect(badge('지각 +1')).toHaveClass('pt-mid');
  expect(badge('게임 +10')).toHaveClass('pt-heavy');
});

test('펼친 기록은 초기화 뒤 기록만 보이고, 초기화 이전 기록은 눌러야 보인다', async () => {
  global.__fake.tables.conduct_resets = [{ user_id: 'u1', reset_at: '2999-01-01T00:00:00Z' }];
  render(<StudentConduct students={STUDENTS} mode="list" focusId="u1" />);
  const more = await screen.findByRole('button', { name: /초기화 이전 기록 \d+건 보기/ });
  expect(screen.queryByText('12/16 · SNS 10점', { exact: false })).not.toBeInTheDocument();
  fireEvent.click(more);
  expect(screen.getByText('12/16 · SNS 10점', { exact: false })).toBeInTheDocument();
});

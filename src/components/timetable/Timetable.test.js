import { render, screen, fireEvent, within, act } from '@testing-library/react';
import Timetable from './Timetable';

// 체험 모드(환경 변수 없음)로 화면을 실제로 그려 보고 눌러 봅니다.
beforeAll(() => {
  window.matchMedia = window.matchMedia || ((q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} }));
  global.ResizeObserver = global.ResizeObserver || class { observe() {} disconnect() {} };
});
beforeEach(() => window.localStorage.clear());

const user = { id: 'demo-student', name: '체험 학생' };

test('하루 보기에서 일정 넣고 저장하기', async () => {
  window.matchMedia = (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} });
  render(<Timetable user={user} />);
  expect(await screen.findByText('체험 학생 님의 시간표')).toBeInTheDocument();

  fireEvent.click(screen.getByRole('button', { name: '하루' }));
  fireEvent.click(screen.getByRole('tab', { name: /^일/ }));
  expect(screen.getByText('일요일에는 일정이 없어요.')).toBeInTheDocument();

  fireEvent.click(screen.getByText('+ 일요일 일정 넣기'));
  const dialog = screen.getByRole('form', { name: '일정 추가' });
  fireEvent.change(within(dialog).getByLabelText('무엇을 하나요?'), { target: { value: '농구' } });
  fireEvent.change(within(dialog).getByLabelText('시작 시간'), { target: { value: '13:00' } });
  fireEvent.click(within(dialog).getByText('3시간'));
  fireEvent.click(within(dialog).getByRole('button', { name: '넣기' }));

  expect(screen.getByText('농구')).toBeInTheDocument();
  expect(screen.getByText('저장 안 한 변경 1건')).toBeInTheDocument();

  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: '저장' }));
  });
  expect(screen.queryByText(/저장 안 한 변경/)).not.toBeInTheDocument();
  expect(JSON.parse(window.localStorage.getItem('af-demo-schedules-v1')).some((c) => c.title === '농구' && c.end === '16:00')).toBe(true);
});

test('일정 고치기: 묶음 전체 요일이 체크된 채로 열리고, 지우면 되돌리기 가능', async () => {
  window.matchMedia = (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} });
  render(<Timetable user={user} />);
  await screen.findByText('체험 학생 님의 시간표');
  fireEvent.click(screen.getByRole('button', { name: '하루' }));
  fireEvent.click(screen.getByRole('tab', { name: /^월/ }));
  fireEvent.click(screen.getByText('학교').closest('button'));
  const dialog = screen.getByRole('form', { name: '일정 고치기' });
  ['월', '화', '수', '목', '금'].forEach((d) =>
    expect(within(dialog).getByRole('button', { name: d })).toHaveAttribute('aria-pressed', 'true')
  );
  fireEvent.click(within(dialog).getByText('월요일만 삭제'));
  expect(screen.queryByText('학교')).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole('button', { name: '되돌리기' }));
  expect(screen.getByText('학교')).toBeInTheDocument();
});

test('겹치면 경고하고, 바꾸기 버튼 문구가 바뀜', async () => {
  window.matchMedia = (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} });
  render(<Timetable user={user} />);
  await screen.findByText('체험 학생 님의 시간표');
  fireEvent.click(screen.getByRole('button', { name: '하루' }));
  fireEvent.click(screen.getByRole('tab', { name: /^월/ }));
  fireEvent.click(screen.getByText('+ 월요일에 넣기'));
  const dialog = screen.getByRole('form', { name: '일정 추가' });
  fireEvent.change(within(dialog).getByLabelText('무엇을 하나요?'), { target: { value: '수학' } });
  fireEvent.change(within(dialog).getByLabelText('시작 시간'), { target: { value: '19:00' } });
  fireEvent.change(within(dialog).getByLabelText('끝 시간'), { target: { value: '21:00' } });
  expect(within(dialog).getByText('겹치는 일정이 1개 있어요')).toBeInTheDocument();
  expect(within(dialog).getByRole('button', { name: '겹치는 일정 바꾸고 넣기' })).toBeInTheDocument();
});

test('휴대폰에서도 처음엔 주간 보기로 열림', async () => {
  window.matchMedia = (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} });
  render(<Timetable user={user} />);
  await screen.findByText('체험 학생 님의 시간표');
  expect(screen.getByRole('button', { name: '주간' })).toHaveClass('on');
  expect(screen.queryByText(/빈 칸을 누르면/)).not.toBeInTheDocument();
});

test('주간 보기도 오류 없이 그려짐', async () => {
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  render(<Timetable user={user} />);
  await screen.findByText('체험 학생 님의 시간표');
  expect(screen.queryByText(/빈 칸을 누르면/)).not.toBeInTheDocument();
  expect(document.querySelectorAll('td.cell-add').length).toBeGreaterThan(50);
});

test('휴대폰 주간 표: 오른쪽 시간 열 없이 왼쪽에 교시와 시작 시간만', async () => {
  window.matchMedia = (q) => ({ matches: true, media: q, addEventListener() {}, removeEventListener() {} });
  render(<Timetable user={user} />);
  await screen.findByText('체험 학생 님의 시간표');
  const table = document.querySelector('table.timetable');
  expect(within(table).queryByRole('columnheader', { name: '시간' })).not.toBeInTheDocument();
  expect(table.querySelector('.period-time')).toBeNull();
  const first = table.querySelector('.period-cell');
  expect(first).toHaveTextContent('008:00');
  expect(first).not.toHaveTextContent('~');
});

test('PC 주간 표는 오른쪽 시간 열이 그대로 있다', async () => {
  window.matchMedia = (q) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {} });
  render(<Timetable user={user} />);
  await screen.findByText('체험 학생 님의 시간표');
  const table = document.querySelector('table.timetable');
  expect(within(table).getByRole('columnheader', { name: '시간' })).toBeInTheDocument();
  expect(table.querySelector('.period-time')).toHaveTextContent('08:00~08:50');
});

import { render, screen, fireEvent, within, act } from '@testing-library/react';
import StudentInfoManager from './StudentInfoManager';
import { STUDENTS, freshState } from './__fixtures__/fakeSupabase';

jest.mock('../../supabaseClient', () => require('./__fixtures__/fakeSupabase').mockModule);

const setPhone = (matches) => {
  window.matchMedia = (q) => ({ matches, media: q, addEventListener() {}, removeEventListener() {} });
};

beforeEach(() => {
  global.__fake = freshState();
});

test('휴대폰: 표 대신 학생별 카드, "수정"을 눌러야 입력칸이 열린다', async () => {
  setPhone(true);
  render(<StudentInfoManager students={STUDENTS} />);
  await screen.findByText('학생 정보 관리');
  expect(document.querySelector('table.info-table')).toBeNull();
  const card = screen.getByText('이미등').closest('li');
  expect(within(card).getByText('2번')).toBeInTheDocument();
  expect(within(card).getByText('관리형')).toBeInTheDocument();
  expect(within(card).queryByRole('textbox')).not.toBeInTheDocument();

  fireEvent.click(within(card).getByRole('button', { name: '수정' }));
  fireEvent.change(within(card).getByLabelText('학교'), { target: { value: '철산고' } });
  expect(within(card).getByText('저장 전')).toBeInTheDocument();

  await act(async () => {
    fireEvent.click(within(card).getByRole('button', { name: '저장' }));
  });
  const saved = global.__fake.inserts.find((i) => i.table === 'student_info');
  expect(saved.row).toEqual([expect.objectContaining({ user_id: 'u2', school: '철산고', seat_no: 2, is_managed: true })]);
  expect(within(card).queryByRole('textbox')).not.toBeInTheDocument();
  expect(within(card).getByText(/철산고/)).toBeInTheDocument();
});

test('PC: 기존 표 그대로', async () => {
  setPhone(false);
  render(<StudentInfoManager students={STUDENTS} />);
  await screen.findByText('학생 정보 관리');
  expect(document.querySelector('table.info-table')).not.toBeNull();
  expect(document.querySelector('.info-cards')).toBeNull();
});

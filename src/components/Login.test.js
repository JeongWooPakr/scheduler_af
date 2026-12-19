import { render, screen, fireEvent } from '@testing-library/react';
import Login from './Login';

jest.mock('../supabaseClient', () => ({ supabase: { auth: { signInWithPassword: async () => ({ error: null }) } } }));

test('로그인 코드는 숫자 4자리만 들어가고, 4자리가 돼야 버튼이 눌린다', () => {
  render(<Login />);
  const input = screen.getByPlaceholderText('숫자 4자리');
  const button = screen.getByRole('button', { name: '등원하기' });
  fireEvent.change(input, { target: { value: 'ab1-2 3' } });
  expect(input.value).toBe('123');
  expect(button).toBeDisabled();
  fireEvent.change(input, { target: { value: '035399' } });
  expect(input.value).toBe('0353');
  expect(button).toBeEnabled();
  expect(input).toHaveAttribute('inputmode', 'numeric');
});

import { renderHook, waitFor } from '@testing-library/react';
import { useAdmin, readCachedRole } from './useAdmin';
import { supabase } from '../supabaseClient';

jest.mock('../supabaseClient', () => {
  const single = jest.fn();
  return { supabase: { from: jest.fn(), __single: single } };
});

const single = supabase.__single;

beforeEach(() => {
  window.localStorage.clear();
  single.mockReset();
  supabase.from.mockImplementation(() => ({ select: () => ({ eq: () => ({ single }) }) }));
});

test('처음 보는 사용자는 서버 확인이 끝날 때까지 기다리고, 결과를 저장한다', async () => {
  single.mockResolvedValue({ data: { role: 'admin' }, error: null });
  const { result } = renderHook(() => useAdmin({ id: 'u1' }));
  expect(result.current.loading).toBe(true);
  await waitFor(() => expect(result.current.loading).toBe(false));
  expect(result.current.isAdmin).toBe(true);
  expect(readCachedRole('u1')).toBe(true);
});

test('전에 확인한 사용자는 바로 화면을 띄우고 뒤에서 다시 확인한다', async () => {
  window.localStorage.setItem('af-role:u2', 'admin');
  let resolve;
  single.mockReturnValue(new Promise((r) => { resolve = r; }));
  const { result } = renderHook(() => useAdmin({ id: 'u2' }));
  expect(result.current).toEqual({ isAdmin: true, loading: false });
  resolve({ data: { role: 'user' }, error: null });
  await waitFor(() => expect(result.current.isAdmin).toBe(false));
  expect(readCachedRole('u2')).toBe(false);
});

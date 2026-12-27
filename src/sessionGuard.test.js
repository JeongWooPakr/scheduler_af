import { clearStoredSession, isLostSessionResponse, guardedFetch, setRefresher, resetGuardForTest, logoutHere } from './sessionGuard';

const res = (status, body) => new Response(body ? JSON.stringify(body) : '', { status });

beforeEach(() => {
  resetGuardForTest();
  setRefresher(null);
  window.localStorage.clear();
  delete window.location;
  window.location = { replace: jest.fn() };
});

test('남은 로그인 정보만 지움', () => {
  window.localStorage.setItem('sb-abc-auth-token', 'x');
  window.localStorage.setItem('other', 'y');
  expect(clearStoredSession()).toBe(1);
  expect(window.localStorage.getItem('other')).toBe('y');
});

test('끊긴 로그인 응답 판단', async () => {
  expect(await isLostSessionResponse('https://x/functions/v1/attendance-check', res(401))).toBe(true);
  expect(await isLostSessionResponse('https://x/functions/v1/attendance-check', res(500))).toBe(false);
  expect(await isLostSessionResponse('https://x/auth/v1/logout', res(403, { error_code: 'session_not_found' }))).toBe(true);
  expect(await isLostSessionResponse('https://x/auth/v1/user', res(403, { error_code: 'other' }))).toBe(false);
});

test('함수 401: 토큰 새로 받아 다시 시도해서 되면 그대로', async () => {
  const base = jest.fn().mockResolvedValueOnce(res(401)).mockResolvedValueOnce(res(200, { ok: 1 }));
  setRefresher(async () => 'new-token');
  const r = await guardedFetch(base)('https://x/functions/v1/attendance-check', { method: 'POST', headers: { Authorization: 'Bearer old' }, body: '{}' });
  expect(r.status).toBe(200);
  expect(base.mock.calls[1][1].headers.get('Authorization')).toBe('Bearer new-token');
  expect(window.location.replace).not.toHaveBeenCalled();
});

test('함수 401: 토큰도 못 받으면 로그인 정보 지우고 로그인 화면', async () => {
  window.localStorage.setItem('sb-abc-auth-token', 'x');
  setRefresher(async () => null);
  await guardedFetch(jest.fn().mockResolvedValue(res(401)))('https://x/functions/v1/attendance-check', {});
  expect(window.localStorage.getItem('sb-abc-auth-token')).toBeNull();
  expect(window.location.replace).toHaveBeenCalledWith('/login');
});

test('로그아웃: 서버가 거절해도 지우고 로그인 화면', async () => {
  window.localStorage.setItem('sb-abc-auth-token', 'x');
  await logoutHere({ signOut: async () => ({ error: new Error('Auth session missing!') }) });
  expect(window.localStorage.getItem('sb-abc-auth-token')).toBeNull();
  expect(window.location.replace).toHaveBeenCalledWith('/login');
});

test('로그아웃: 응답이 멈춰도 지우고 로그인 화면', async () => {
  window.localStorage.setItem('sb-abc-auth-token', 'x');
  await logoutHere({ signOut: () => new Promise(() => {}) }, 10);
  expect(window.localStorage.getItem('sb-abc-auth-token')).toBeNull();
  expect(window.location.replace).toHaveBeenCalledWith('/login');
});

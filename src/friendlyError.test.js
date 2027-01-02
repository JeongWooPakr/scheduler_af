import { friendlyError } from './friendlyError';

beforeEach(() => jest.spyOn(console, 'error').mockImplementation(() => {}));
afterEach(() => console.error.mockRestore());

test('서버가 준 한국어 문구는 그대로', () => {
  expect(friendlyError('관리자만 사용할 수 있습니다.')).toBe('관리자만 사용할 수 있습니다.');
});

test('영어 오류는 사람 말로', () => {
  expect(friendlyError(new Error('Failed to fetch'))).toBe('인터넷 연결을 확인하고 다시 해 주세요.');
  expect(friendlyError(new Error('JWT expired'))).toBe('로그인이 끊겼어요. 다시 로그인해 주세요.');
  expect(friendlyError('new row violates row-level security policy')).toBe('이 작업을 할 권한이 없어요.');
  expect(friendlyError('Edge Function returned a non-2xx status code')).toBe('서버에서 처리하지 못했어요. 잠시 후 다시 해 주세요.');
  expect(friendlyError('something odd')).toBe('잠시 문제가 생겼어요. 다시 해 주세요.');
});

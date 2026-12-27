// 서버에서 로그인 기록이 사라졌는데(다른 기기에서 로그아웃 등) 이 브라우저에는
// 예전 로그인 정보가 남아 있으면, 서버는 계속 거절하고 로그아웃 버튼도 안 먹습니다.
// 그럴 때 남은 로그인 정보를 지우고 로그인 화면으로 보냅니다. (쿠키 지우기와 같은 일)

export const SESSION_LOST_KEY = 'af-session-lost';

let handled = false;

export function clearStoredSession(storage = window.localStorage) {
  const keys = [];
  for (let i = 0; i < storage.length; i += 1) {
    const k = storage.key(i);
    if (k && k.startsWith('sb-') && k.includes('-auth-token')) keys.push(k);
  }
  keys.forEach((k) => storage.removeItem(k));
  return keys.length;
}

export function handleLostSession() {
  if (handled) return;
  handled = true;
  clearStoredSession();
  try { window.sessionStorage.setItem(SESSION_LOST_KEY, '1'); } catch (e) { /* 무시 */ }
  window.location.replace('/login');
}

// 응답을 보고 "서버에 로그인 기록이 없음"인지 판단합니다.
export async function isLostSessionResponse(url, res) {
  const u = String(url);
  if (u.includes('/functions/v1/') && res.status === 401) return true;
  if ((u.includes('/auth/v1/user') || u.includes('/auth/v1/logout')) && res.status === 403) {
    try {
      const body = await res.clone().json();
      return body?.error_code === 'session_not_found' || body?.code === 'session_not_found';
    } catch (e) {
      return false;
    }
  }
  return false;
}

// 토큰을 새로 받는 함수 (supabaseClient.js에서 넣어 줌). 새 access token 또는 null을 돌려줍니다.
let refresher = null;
export function setRefresher(fn) { refresher = fn; }

export function guardedFetch(baseFetch = (...a) => fetch(...a)) {
  return async (input, init) => {
    const res = await baseFetch(input, init);
    const url = typeof input === 'string' ? input : input?.url;
    if (!(await isLostSessionResponse(url, res))) return res;

    // 함수가 '로그인이 필요합니다'로 거절하면 먼저 토큰을 새로 받아 한 번 더 시도합니다.
    if (String(url).includes('/functions/v1/') && refresher && typeof input === 'string') {
      let token = null;
      try { token = await refresher(); } catch (e) { token = null; }
      if (token) {
        const headers = new Headers(init?.headers || {});
        headers.set('Authorization', `Bearer ${token}`);
        const retry = await baseFetch(input, { ...init, headers });
        if (retry.status !== 401) return retry;
      }
    }
    handleLostSession();
    return res;
  };
}

// 로그아웃: 서버가 거절하거나 응답이 없어도, 이 브라우저의 로그인 정보는 무조건 지우고 로그인 화면으로.
export async function logoutHere(auth, timeoutMs = 3000) {
  try {
    await Promise.race([
      auth.signOut({ scope: 'local' }),
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch (e) { /* 무시: 아래에서 직접 지움 */ }
  clearStoredSession();
  window.location.replace('/login');
}

export function resetGuardForTest() { handled = false; }

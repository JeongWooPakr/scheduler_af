// 화면에 보여 줄 오류 문구를 사람이 읽을 수 있는 말로 바꿉니다.
// 서버가 이미 한국어로 알려 준 문구(예: "관리자만 사용할 수 있습니다.")는 그대로 씁니다.
// 원래 영어 오류는 개발자 도구 콘솔에만 남깁니다.
const HANGUL = /[가-힣]/;

export function friendlyError(err) {
  const raw = typeof err === 'string' ? err : err?.message || String(err ?? '');
  if (raw && HANGUL.test(raw)) return raw;
  if (raw) console.error('[오류 원문]', raw);
  const m = raw.toLowerCase();
  if (/failed to fetch|networkerror|load failed|network request failed|fetcherror/.test(m)) {
    return '인터넷 연결을 확인하고 다시 해 주세요.';
  }
  if (/jwt|expired|not authenticated|unauthorized|invalid claim|session/.test(m)) {
    return '로그인이 끊겼어요. 다시 로그인해 주세요.';
  }
  if (/permission|row-level security|forbidden|not allowed/.test(m)) {
    return '이 작업을 할 권한이 없어요.';
  }
  if (/timeout|timed out|aborted/.test(m)) {
    return '응답이 늦어요. 잠시 후 다시 해 주세요.';
  }
  if (/non-2xx|status code 5|internal server/.test(m)) {
    return '서버에서 처리하지 못했어요. 잠시 후 다시 해 주세요.';
  }
  return '잠시 문제가 생겼어요. 다시 해 주세요.';
}

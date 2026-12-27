import { createClient } from '@supabase/supabase-js';
import { IS_DEMO } from './demoMode';
import { guardedFetch, setRefresher } from './sessionGuard';

const supabaseUrl = process.env.REACT_APP_SUPABASE_URL; // .env 파일의 REACT_APP_SUPABASE_URL 값을 찾아옴
const supabaseKey = process.env.REACT_APP_SUPABASE_ANON_KEY; // .env 파일의 REACT_APP_SUPABASE_ANON_KEY 값을 찾아옴

// 체험 모드에서만 주소가 없을 때 가짜 주소로 만들어 둡니다 (실제로 부르지 않음). 운영은 예전과 똑같아요.
export const supabase = IS_DEMO
  ? createClient(supabaseUrl || 'http://localhost:54321', supabaseKey || 'demo-anon-key')
  : createClient(supabaseUrl, supabaseKey, { global: { fetch: guardedFetch() } });

// 함수가 로그인 필요로 거절할 때 한 번 토큰을 새로 받아 봅니다. 실패하면 null.
if (!IS_DEMO) {
  setRefresher(async () => {
    const { data, error } = await supabase.auth.refreshSession();
    return error ? null : data?.session?.access_token || null;
  });
}

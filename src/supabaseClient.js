import { createClient } from '@supabase/supabase-js';
import { IS_DEMO } from './demoMode';

const supabaseUrl = process.env.REACT_APP_SUPABASE_URL; // .env 파일의 REACT_APP_SUPABASE_URL 값을 찾아옴
const supabaseKey = process.env.REACT_APP_SUPABASE_ANON_KEY; // .env 파일의 REACT_APP_SUPABASE_ANON_KEY 값을 찾아옴

// 체험 모드에서만 주소가 없을 때 가짜 주소로 만들어 둡니다 (실제로 부르지 않음). 운영은 예전과 똑같아요.
export const supabase = IS_DEMO
  ? createClient(supabaseUrl || 'http://localhost:54321', supabaseKey || 'demo-anon-key')
  : createClient(supabaseUrl, supabaseKey);

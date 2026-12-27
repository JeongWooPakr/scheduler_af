import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient'; // supabaseClient.js 경로에 맞게 조정하세요.

// 관리자인지 확인합니다.
// - 이 기기에서 전에 확인한 적이 있으면 그 결과로 바로 화면을 띄우고, 서버 확인은 뒤에서 합니다.
//   (예전에는 로그인할 때마다 이 확인이 끝날 때까지 화면 전체가 기다렸어요)
// - 처음 보는 사용자는 확인이 끝나기 전까지 loading=true (새로고침 때 잠깐 "관리자 아님"으로 보고 첫 화면으로 보내지 않음)
// - 같은 사용자는 다시 확인하지 않음 (앱으로 돌아올 때 로그인 토큰이 새로 바뀌어도 화면이 처음으로 돌아가지 않음)
// 실제 데이터는 서버 권한(RLS, 함수의 관리자 확인)이 막기 때문에, 저장된 값은 화면을 고르는 데만 씁니다.
const ROLE_KEY = 'af-role:';

export const readCachedRole = (userId, storage = window.localStorage) => {
  try {
    const v = storage.getItem(ROLE_KEY + userId);
    return v === 'admin' ? true : v === 'user' ? false : null;
  } catch (e) {
    return null;
  }
};

const writeCachedRole = (userId, isAdmin, storage = window.localStorage) => {
  try {
    storage.setItem(ROLE_KEY + userId, isAdmin ? 'admin' : 'user');
  } catch (e) {
    /* 저장 못 해도 다음에 다시 확인하면 됨 */
  }
};

export const useAdmin = (user) => {
  // 체험 모드 가짜 학생은 확인하지 않음 (운영 DB 접속 안 함)
  const userId = user && user.id !== 'demo-student' ? user.id : null;
  const [checked, setChecked] = useState({ id: null, isAdmin: false });

  useEffect(() => {
    if (!userId || checked.id === userId) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase.from('profiles').select('role').eq('id', userId).single();
      if (cancelled) return;
      if (error) {
        console.error('Error fetching role:', error);
        // 확인 실패 시 저장된 값이 있으면 그대로 둡니다.
        const cached = readCachedRole(userId);
        setChecked({ id: userId, isAdmin: cached === true });
        return;
      }
      const isAdmin = data?.role === 'admin';
      writeCachedRole(userId, isAdmin);
      setChecked({ id: userId, isAdmin });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, checked.id]);

  if (!userId) return { isAdmin: false, loading: false };
  if (checked.id === userId) return { isAdmin: checked.isAdmin, loading: false };
  const cached = readCachedRole(userId);
  if (cached !== null) return { isAdmin: cached, loading: false };
  return { isAdmin: false, loading: true };
};

import { useState, useEffect } from 'react';
import { supabase } from '../supabaseClient'; // supabaseClient.js 경로에 맞게 조정하세요.

// 관리자인지 확인합니다.
// - 확인이 끝나기 전에는 loading=true (그래서 새로고침 때 잠깐 "관리자 아님"으로 보고 첫 화면으로 보내지 않음)
// - 같은 사용자는 다시 확인하지 않음 (앱으로 돌아올 때 로그인 토큰이 새로 바뀌어도 화면이 처음으로 돌아가지 않음)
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
      if (error) console.error('Error fetching role:', error);
      setChecked({ id: userId, isAdmin: !error && data?.role === 'admin' });
    })();
    return () => {
      cancelled = true;
    };
  }, [userId, checked.id]);

  const loading = !!userId && checked.id !== userId;
  return { isAdmin: !!userId && checked.id === userId && checked.isAdmin, loading };
};

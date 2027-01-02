import React, { useState } from 'react';
import { supabase } from '../supabaseClient';
import './Login.css'; // 새로 만들 CSS 파일을 불러옵니다.
import { SESSION_LOST_KEY } from '../sessionGuard';

export default function Login() {
  const [loading, setLoading] = useState(false);
  const [phoneDigits, setPhoneDigits] = useState('');
  const [loginError, setLoginError] = useState('');
  const [lostNotice] = useState(() => {
    try {
      const lost = window.sessionStorage.getItem(SESSION_LOST_KEY);
      window.sessionStorage.removeItem(SESSION_LOST_KEY);
      return !!lost;
    } catch (e) {
      return false;
    }
  });

  const handleCodeChange = (e) => {
    // 로그인 코드는 숫자 4자리
    const sanitizedCode = e.target.value.replace(/[^0-9]/g, '').slice(0, 4);
    setPhoneDigits(sanitizedCode);
    setLoginError('');
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    if (phoneDigits.length !== 4) return;

    try {
      setLoading(true);
      const email = `${phoneDigits}@study.com`;
      // 비밀번호 규칙: af + 로그인 코드 (예: 0353 -> af0353)
      const password = `af${phoneDigits}`;

      const { error } = await supabase.auth.signInWithPassword({
        email: email,
        password: password,
      });

      if (error) throw error;
      // 로그인 성공 알림은 굳이 필요 없으므로 제거했습니다.
    } catch (error) {
      setLoginError('로그인 코드가 맞지 않아요. 숫자 4자리를 다시 확인해 주세요.');
      console.error('Login Error:', error.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    // Font Awesome 아이콘을 사용하기 위해, public/index.html 파일 <head> 태그 안에 아래 링크를 추가해주세요.
    // <link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.5.2/css/all.min.css" />
    <div className="login-container">
      <form className="form sign-in" onSubmit={handleLogin}>
        <div className="login-brand">
          <p>어썸 스케줄 관리</p>
          <h2>
            로그인 코드를
            <br />
            입력해 주세요
          </h2>
          {lostNotice && <p className="login-notice">로그인이 끊겼어요. 다시 로그인해 주세요.</p>}
        </div>
        <label className="login-field">
          <span className="login-label">로그인 코드</span>
          <input
            type="text"
            placeholder="숫자 4자리"
            value={phoneDigits}
            onChange={handleCodeChange}
            maxLength="4"
            inputMode="numeric"
            pattern="[0-9]{4}"
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            required
            aria-invalid={loginError ? 'true' : undefined}
            aria-describedby={loginError ? 'login-error' : undefined}
          />
        </label>
        {loginError && (
          <p id="login-error" className="login-error" role="alert">
            {loginError}
          </p>
        )}
        <button type="submit" disabled={loading || phoneDigits.length !== 4}>
          {loading ? '로그인 중…' : '등원하기'}
        </button>
      </form>
    </div>
  );
}

import BezierEasing from 'bezier-easing';

// 앱 전체가 함께 쓰는 움직임 곡선 하나. CSS의 --ease-out(theme.css)도 같은 값입니다.
export const EASE_POINTS = [0.32, 0.72, 0, 1];
export const ease = BezierEasing(...EASE_POINTS);
export const EASE_CSS = `cubic-bezier(${EASE_POINTS.join(', ')})`;

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  !!window.matchMedia('(prefers-reduced-motion: reduce)').matches;

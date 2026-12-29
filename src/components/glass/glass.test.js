import { smoothRectPath } from './smoothCorners';
import { ease, EASE_POINTS } from './motion';

test('부드러운 모서리 경로: 닫힌 경로이고 크기가 0이면 빈 값', () => {
  const d = smoothRectPath(300, 60, 24, 0.6);
  expect(d.startsWith('M ')).toBe(true);
  expect(d.endsWith('Z')).toBe(true);
  expect((d.match(/ a /g) || []).length).toBe(4);
  expect(smoothRectPath(0, 60, 24)).toBe('');
});

test('알약 모양처럼 반지름이 넘치면 높이의 반으로 맞춤', () => {
  const d = smoothRectPath(200, 50, 999, 0.6);
  expect(d).toContain('a 25 25 0 0 1');
});

test('움직임 곡선: 시작 0, 끝 1, 같은 점을 씀', () => {
  expect(EASE_POINTS).toEqual([0.32, 0.72, 0, 1]);
  expect(ease(0)).toBe(0);
  expect(ease(1)).toBe(1);
  expect(ease(0.5)).toBeGreaterThan(0.5);
});

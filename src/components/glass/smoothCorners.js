// 부드러운 모서리(스퀴클) 경로 만들기
// 원호 하나로 꺾는 border-radius 대신, 3차 베지어 곡선 두 개로 직선→곡선이 이어지게 해서
// 곡률이 갑자기 바뀌지 않게 합니다 (Figma의 corner smoothing과 같은 계산).
// 탭바와 선택 표시 모두 이 함수 하나로 그려서 모든 탭의 곡률이 똑같이 맞습니다.

const rad = (deg) => (deg * Math.PI) / 180;

function cornerParams(radius, smoothing, budget) {
  let r = Math.max(0, Math.min(radius, budget));
  let s = smoothing;
  let p = (1 + s) * r;
  if (p > budget) {
    // 공간이 모자라면 부드러움을 줄여서 맞춤 (알약 모양이면 결국 원호)
    s = r > 0 ? Math.max(0, budget / r - 1) : 0;
    p = Math.min(p, budget);
  }
  const arcMeasure = 90 * (1 - s);
  const arc = Math.sin(rad(arcMeasure / 2)) * r * Math.SQRT2;
  const angleAlpha = (90 - arcMeasure) / 2;
  const p3ToP4 = r * Math.tan(rad(angleAlpha / 2));
  const angleBeta = 45 * s;
  const c = p3ToP4 * Math.cos(rad(angleBeta));
  const d = c * Math.tan(rad(angleBeta));
  const b = Math.max(0, (p - arc - c - d) / 3);
  const a = 2 * b;
  return { r, p, a, b, c, d, arc };
}

const f = (n) => Math.round(n * 100) / 100;

export function smoothRectPath(width, height, radius, smoothing = 0.6, x = 0, y = 0) {
  const w = Math.max(0, width);
  const h = Math.max(0, height);
  if (!w || !h) return '';
  const k = cornerParams(radius, smoothing, Math.min(w, h) / 2);
  const { r, p, a, b, c, d, arc } = k;
  const s = a + b + c;
  return [
    `M ${f(x + w - p)} ${f(y)}`,
    `c ${f(a)} 0 ${f(a + b)} 0 ${f(s)} ${f(d)}`,
    `a ${f(r)} ${f(r)} 0 0 1 ${f(arc)} ${f(arc)}`,
    `c ${f(d)} ${f(c)} ${f(d)} ${f(b + c)} ${f(d)} ${f(s)}`,
    `L ${f(x + w)} ${f(y + h - p)}`,
    `c 0 ${f(a)} 0 ${f(a + b)} ${f(-d)} ${f(s)}`,
    `a ${f(r)} ${f(r)} 0 0 1 ${f(-arc)} ${f(arc)}`,
    `c ${f(-c)} ${f(d)} ${f(-(b + c))} ${f(d)} ${f(-s)} ${f(d)}`,
    `L ${f(x + p)} ${f(y + h)}`,
    `c ${f(-a)} 0 ${f(-(a + b))} 0 ${f(-s)} ${f(-d)}`,
    `a ${f(r)} ${f(r)} 0 0 1 ${f(-arc)} ${f(-arc)}`,
    `c ${f(-d)} ${f(-c)} ${f(-d)} ${f(-(b + c))} ${f(-d)} ${f(-s)}`,
    `L ${f(x)} ${f(y + p)}`,
    `c 0 ${f(-a)} 0 ${f(-(a + b))} ${f(d)} ${f(-s)}`,
    `a ${f(r)} ${f(r)} 0 0 1 ${f(arc)} ${f(-arc)}`,
    `c ${f(c)} ${f(-d)} ${f(b + c)} ${f(-d)} ${f(s)} ${f(-d)}`,
    'Z',
  ].join(' ');
}

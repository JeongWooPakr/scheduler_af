// 유리 굴절 효과 (liquid-glass-react 방식 참고)
// 가장자리로 갈수록 뒤 배경을 안쪽으로 휘게 하는 변위 지도(displacement map)를 그려
// SVG feDisplacementMap 필터로 씁니다.
// 크롬·엣지 같은 크로미움 브라우저만 지원해서, 사파리(아이폰)는 흐림+반사광만 보입니다.

export const LG_FILTER_ID = 'lg-refract';

export function supportsRefraction() {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/jsdom/i.test(ua)) return false;
  const isIOS = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const chromium = /Chrome\/|Chromium\//.test(ua) && !/Firefox\//.test(ua);
  return chromium && !isIOS;
}

// 둥근 사각형 안쪽 점에서 가장 가까운 가장자리까지 거리와 바깥 방향
function edgeInfo(px, py, w, h, r) {
  const cx = Math.min(Math.max(px, r), w - r);
  const cy = Math.min(Math.max(py, r), h - r);
  const inCornerZone = (px < r || px > w - r) && (py < r || py > h - r);
  if (inCornerZone) {
    const dx = px - cx;
    const dy = py - cy;
    const len = Math.hypot(dx, dy) || 1;
    return { dist: r - len, nx: dx / len, ny: dy / len };
  }
  const left = px;
  const right = w - px;
  const top = py;
  const bottom = h - py;
  const m = Math.min(left, right, top, bottom);
  if (m === left) return { dist: left, nx: -1, ny: 0 };
  if (m === right) return { dist: right, nx: 1, ny: 0 };
  if (m === top) return { dist: top, nx: 0, ny: -1 };
  return { dist: bottom, nx: 0, ny: 1 };
}

// 지도는 반 크기로 그려 늘려 씀 (가볍게)
export function makeDisplacementMap(width, height, radius, bezel = 16) {
  if (typeof document === 'undefined') return '';
  const scale = 0.5;
  const w = Math.max(2, Math.round(width * scale));
  const h = Math.max(2, Math.round(height * scale));
  const r = Math.min(radius, Math.min(width, height) / 2) * scale;
  const bz = bezel * scale;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext && canvas.getContext('2d');
  if (!ctx) return '';
  const img = ctx.createImageData(w, h);
  for (let y = 0; y < h; y += 1) {
    for (let x = 0; x < w; x += 1) {
      const { dist, nx, ny } = edgeInfo(x + 0.5, y + 0.5, w, h, r);
      // 가장자리에서 가장 많이, 안쪽 bezel 너머는 0 (볼록 렌즈처럼 안으로 당김)
      const t = dist <= 0 ? 1 : Math.max(0, 1 - dist / bz);
      const amt = t * t * (3 - 2 * t);
      const i = (y * w + x) * 4;
      img.data[i] = 128 + Math.round(-nx * amt * 127);
      img.data[i + 1] = 128 + Math.round(-ny * amt * 127);
      img.data[i + 2] = 128;
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return canvas.toDataURL('image/png');
}

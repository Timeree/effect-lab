import { mix, scale } from '../../core/index.js';

/** 两端收尖的棱面，脊线可偏折；宽度是半宽，bend 为沿法线的偏移量。 */
export function facet(s, root, tip, width, color, light, alpha = 1, bend = 0, shoulder = 0.38) {
  const dx = tip[0] - root[0], dy = tip[1] - root[1], len = Math.sqrt(dx * dx + dy * dy);
  if (!len || width <= 0 || alpha <= 0) return;
  const nx = -dy / len, ny = dx / len;
  const x = root[0] + dx * shoulder + nx * bend, y = root[1] + dy * shoulder + ny * bend;
  const left = [x - nx * width, y - ny * width], right = [x + nx * width, y + ny * width];
  const ridge = [x - nx * width * 0.24, y - ny * width * 0.24];
  s.triangle(root, left, ridge, color, alpha);
  s.triangle(root, right, ridge, scale(color, 0.55), alpha);
  s.triangle(tip, left, ridge, light, alpha);
  s.triangle(tip, right, ridge, mix(color, light, 0.22), alpha);
}

/** 将 [x, y, 半宽] 采样点拼成变宽曲带，接缝不重复加亮。 */
export function ribbon(s, path, color, alpha = 1, additive = false) {
  if (path.length < 2 || alpha <= 0) return;
  let a, b;
  for (let i = 0; i < path.length; i++) {
    const [x, y, width] = path[i];
    const prev = path[i - 1] || path[i], next = path[i + 1] || path[i];
    const dx = next[0] - prev[0], dy = next[1] - prev[1];
    const k = width / (Math.sqrt(dx * dx + dy * dy) || 1);
    const left = [x - dy * k, y + dx * k], right = [x + dy * k, y - dx * k];
    if (i) {
      s.triangle(a, b, left, color, alpha, additive);
      s.triangle(b, right, left, color, alpha, additive);
    }
    a = left; b = right;
  }
}

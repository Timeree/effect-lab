// 高级特效工具：光环 / 冲击波 / 放射光针 / 星芒 / 花瓣光
import { TAU, ease } from '../../core/index.js';

/** 扩散冲击环：u∈[0,1]，缓出扩张 + 收窄 + 两端淡入淡出；双层（彩环 + 亮芯） */
export function shockRing(s, x, y, u, r0, r1, w, col, core, alpha = 1) {
  if (u <= 0 || u >= 1 || alpha <= 0.01) return;
  const rr = r0 + (r1 - r0) * ease.outCubic(u);
  const env = Math.pow(Math.sin(u * Math.PI), 0.8);
  const ww = w * (1 - 0.45 * u) + 0.006;
  s.ring(x, y, rr, ww, col, alpha * env, 0.7);
  if (core) s.ring(x, y, rr, ww * 0.4, core, alpha * env * 0.8, 0.7);
}

/** 放射光针：围绕圆心的 count 根短针；传入 rng 时长度/角度逐针抖动 */
export function radialSpikes(s, x, y, r, count, len, width, col, alpha, rot = 0, jitter = 0, rng = null) {
  if (count <= 0 || alpha <= 0.01) return;
  for (let i = 0; i < count; i++) {
    const a = rot + (i / count) * TAU + (rng ? (rng.next() - 0.5) * jitter : 0);
    const L = len * (rng ? rng.range(0.6, 1.15) : 1);
    const ca = Math.cos(a), sa = Math.sin(a);
    s.line(x + ca * r, y + sa * r, x + ca * (r + L), y + sa * (r + L), width, col, alpha, true, 0.7, 0.6);
  }
}

/** 星芒爆闪：中心辉光 + points 根长芒 + 十字 glint，适合命中/闪光核心 */
export function starFlare(s, x, y, size, col, core, alpha, rot = 0, points = 4) {
  if (alpha <= 0.01) return;
  const cc = core || col;
  s.glow(x, y, size * 0.8, col, alpha * 0.5, 2);
  s.glow(x, y, size * 0.34, cc, alpha * 0.9, 2);
  for (let i = 0; i < points; i++) {
    const a = rot + (i / points) * TAU;
    const ca = Math.cos(a), sa = Math.sin(a);
    s.line(x - ca * size * 0.2, y - sa * size * 0.2, x + ca * size, y + sa * size, size * 0.07, cc, alpha * 0.75, true, 0.55, 0.6);
  }
  s.glint(x, y, size * 0.55, cc, alpha * 0.8, rot + Math.PI / 4, 0.12);
}

/** 花瓣光：从 (cx,cy) 沿 ang 方向伸出的柔光花瓣（二次曲线串珠，两端收细） */
export function petal(s, cx, cy, ang, len, width, col, alpha, curve = 0.45, core = null) {
  if (alpha <= 0.01 || len <= 0) return;
  const ca = Math.cos(ang), sa = Math.sin(ang);
  const px = -sa, py = ca;
  const steps = 7;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const env = Math.sin(u * Math.PI);
    const bow = curve * env * len;
    const d = u * len;
    const x = cx + ca * d + px * bow;
    const y = cy + sa * d + py * bow;
    const w = width * (0.35 + 0.65 * env);
    s.glow(x, y, w, col, alpha * (0.35 + 0.65 * env), 2);
    if (core && u > 0.12 && u < 0.9) s.glow(x, y, w * 0.5, core, alpha * 0.5 * env, 2);
  }
}

/** 呼吸光环：圆环（双层）+ 可选刻度短针 */
export function haloRing(s, x, y, r, w, col, core, alpha, ticks = 0, rot = 0, tickLen = 0.05) {
  if (alpha <= 0.01) return;
  s.ring(x, y, r, w, col, alpha, 0.6);
  if (core) s.ring(x, y, r, w * 0.35, core, alpha * 0.7, 0.6);
  if (ticks > 0) {
    for (let i = 0; i < ticks; i++) {
      const a = rot + (i / ticks) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      s.line(x + ca * (r + w), y + sa * (r + w), x + ca * (r + w + tickLen), y + sa * (r + w + tickLen), w * 0.6, col, alpha * 0.8, true, 0.4, 0.6);
    }
  }
}

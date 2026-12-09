// 高级特效工具：热度场 / 逐像素场便捷封装
import { clamp } from '../../core/index.js';

/** 沿折线累加热度（等离子流、能量脉络），step 为每隔几个点放一盏 */
export function heatPolyline(s, pts, radius, amount, step = 1) {
  for (let i = 0; i < pts.length; i += step) {
    const p = pts[i];
    s.heatGlow(p[0], p[1], radius, amount, 2);
  }
}

/** 圆形热度团：外层柔光 + 内层核心，用于弹头/光球 */
export function heatOrb(s, x, y, r, amount, coreAmt = 0.6) {
  s.heatGlow(x, y, r, amount, 2);
  s.heatGlow(x, y, r * 0.45, amount * coreAmt, 2);
}

/** 逐像素直接加色上色：fn(x, y) → 亮度 0..1（不经热度场，适合简单场） */
export function paintField(s, fn, col) {
  s.each((x, y, px, py) => {
    const v = fn(x, y);
    if (v > 0.004) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
  });
}

/** emit 的加色快捷方式 */
export function emitAdd(s, rampFn, gain = 1) {
  s.emit(rampFn, true, gain);
}

/** 安全钳制到 0..1（渲染内部做防御，避免 NaN 扩散） */
export const sat = (v) => (v > 0 ? (v < 1 ? v : 1) : 0);

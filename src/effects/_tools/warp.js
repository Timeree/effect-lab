// 高级特效工具：噪声域扭曲 / 可平铺流场
// 确定性约定：噪声集一律由调用方传入（c.noise / c.rng），本模块不持有任何随机状态。
// 循环约定：所有时间相位都是"整数周期"——t 位移取噪声周期 P 的整数倍、
// 正弦频率取整数圈，因此 loop 特效在 t→1 时与 t=0 逐像素重合。
import { TAU } from '../../core/index.js';

/** 时间相位：t∈[0,1) → 弧度（turns 为整数圈数，循环无缝） */
export const phase = (t, turns = 1) => t * TAU * turns;

/** 正弦摆动：整数频率 + 相位，循环无缝 */
export const wobble = (t, turns = 1, ph = 0) => Math.sin(t * TAU * turns + ph);

/**
 * 域扭曲：用两层可平铺 fBm 把 (x,y) 推开，返回扭曲后的坐标 [wx, wy]。
 * P 为噪声周期（整数）；时间位移取 t*P，一个循环恰好平移一个周期 → 无缝。
 * amt 为扭曲幅度（单位坐标），oct 为 fBm 层数。
 */
export function warp2(noise, x, y, t, P = 2, amt = 0.15, oct = 3, off = 0) {
  const s = 2.1;
  const wx = (noise.pfbm2(x * s + 3.7 + off, y * s + 1.3 - t * P, P, oct) - 0.5) * 2;
  const wy = (noise.pfbm2(x * s + 9.2 - off, y * s + 7.9 + t * P, P, oct) - 0.5) * 2;
  return [x + wx * amt, y + wy * amt];
}

/**
 * 无散流场（curl noise）：返回 [vx, vy]。
 * 由可平铺噪声的旋度得到，粒子沿它漂移不会聚团；t 位移为整数周期 → 循环无缝。
 * freq 为空间频率，eps 为差分步长。
 */
export function flow2(noise, x, y, t, P = 2, freq = 2, eps = 0.1, off = 0) {
  const X = x * freq + off, Y = y * freq - t * P;
  const e = eps * freq;
  const n1 = noise.pfbm2(X, Y + e, P, 2);
  const n2 = noise.pfbm2(X, Y - e, P, 2);
  const n3 = noise.pfbm2(X + e, Y, P, 2);
  const n4 = noise.pfbm2(X - e, Y, P, 2);
  const k = 1 / (2 * e);
  return [(n1 - n2) * k, -(n3 - n4) * k];
}

/**
 * 流场漂移：从 (x0,y0) 在 [t0,t1] 时段沿流场解析推进（固定步数欧拉积分）。
 * 纯函数：同参数同结果，不依赖帧号。
 * 注意：积分结果不保证周期化，适合单次特效或"端点包络为零"的循环粒子。
 */
export function flowDrift(noise, x0, y0, t0, t1, P = 2, freq = 2, steps = 5, drift = 0.2, off = 0) {
  let x = x0, y = y0;
  const dt = (t1 - t0) / steps;
  for (let i = 0; i < steps; i++) {
    const tt = t0 + dt * (i + 0.5);
    const v = flow2(noise, x, y, tt, P, freq, 0.1, off);
    x += v[0] * drift * dt;
    y += v[1] * drift * dt;
  }
  return [x, y];
}

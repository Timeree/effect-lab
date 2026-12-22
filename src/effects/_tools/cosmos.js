// 高级特效工具：涡旋 / 螺旋 / 星云 / 星场
// 热度场类工具只负责把亮度写进 s 的热度场，颜色交给调用方 s.emit(ramp) 完成。
import { TAU, clamp, smoothstep } from '../../core/index.js';

/**
 * 螺旋星云热度场：域扭曲后的对数螺旋臂亮度（之后 s.emit 上色）。
 * o = { arms, twist, r0, r1, turb, P, warp, rot, gain }
 * rot 必须传 t*TAU*整数（由调用方保证），一个循环恰好转过整数圈 → 无缝。
 */
export function spiralHeat(s, noise, t, o = {}) {
  const gain = o.gain ?? 1;
  if (gain === 0) return;
  const arms = o.arms || 3;
  const twist = o.twist === undefined ? 6 : o.twist;
  const r0 = o.r0 === undefined ? 0.06 : o.r0;
  const r1 = o.r1 === undefined ? 0.9 : o.r1;
  const turb = o.turb === undefined ? 0.6 : o.turb;
  const P = o.P || 2;
  const warp = o.warp === undefined ? 0.16 : o.warp;
  const rot = o.rot || 0;
  s.each((x, y, px, py) => {
    const w1 = (noise.pfbm2(x * 2.3 + 4.1, y * 2.3 + 1.7 - t * P, P, 3) - 0.5) * 2;
    const w2 = (noise.pfbm2(x * 2.3 + 8.3, y * 2.3 + 6.1 + t * P, P, 3) - 0.5) * 2;
    const xx = x + w1 * warp * turb;
    const yy = y + w2 * warp * turb;
    const r = Math.hypot(xx, yy);
    if (r < r0 || r > r1) return;
    const a = Math.atan2(yy, xx);
    const lr = Math.log(r + 0.08);
    const arm = Math.pow(0.5 + 0.5 * Math.cos(arms * a - twist * lr - rot), 2.2);
    const env = smoothstep(r0, r0 + 0.16, r) * (1 - smoothstep(r1 - 0.28, r1, r));
    const flick = 0.75 + 0.25 * Math.sin(TAU * 2 * t + r * 14 - a * 2);
    const v = env * arm * flick * gain;
    if (v > 0.012) s.heatPx(px, py, v);
  });
}

/**
 * 星云云雾热度场：移动域扭曲推动的云絮。
 * o = { freq, warp, P, cover, contrast, gain, oct, radius }
 * radius 可选：有限星云在外圈渐隐；省略时保留满屏云雾。
 * P 为 warp 场周期（整数），外层云用 2P 周期并位移 t*2P → 无缝。
 */
export function nebulaHeat(s, noise, t, o = {}) {
  const gain = o.gain ?? 1;
  if (gain === 0) return;
  const freq = o.freq || 2.2;
  const warp = o.warp === undefined ? 0.3 : o.warp;
  const P = o.P || 2;
  const P2 = P * 2;
  const cover = o.cover === undefined ? 0.42 : o.cover;
  const contrast = o.contrast === undefined ? 1.6 : o.contrast;
  const oct = o.oct || 4;
  const radius = o.radius;
  s.each((x, y, px, py) => {
    const envelope = radius > 0 ? 1 - smoothstep(radius * 0.65, radius, Math.hypot(x, y)) : 1;
    if (envelope <= 0) return;
    const w1 = (noise.pfbm2(x * freq + 7.3, y * freq + 2.9 - t * P, P, 3) - 0.5) * 2;
    const w2 = (noise.pfbm2(x * freq + 1.9, y * freq + 8.4 + t * P, P, 3) - 0.5) * 2;
    const n = noise.pfbm2((x + w1 * warp) * freq, (y + w2 * warp) * freq - t * P2, P2, oct);
    let v = (n - cover) * contrast;
    if (v <= 0) return;
    v = Math.min(1, v) * gain * envelope;
    s.heatPx(px, py, v);
  });
}

/** 星点数组：固定位置 + 闪烁参数（init 里用 c.fork 生成） */
export function makeStars(rng, count, o = {}) {
  const rMin = o.rMin === undefined ? 0.2 : o.rMin;
  const rMax = o.rMax === undefined ? 0.95 : o.rMax;
  return Array.from({ length: count }, () => {
    const a = rng.angle();
    const rr = Math.sqrt(rng.range(rMin * rMin, rMax * rMax));
    return {
      x: Math.cos(a) * rr, y: Math.sin(a) * rr,
      size: rng.range(o.sizeMin === undefined ? 0.006 : o.sizeMin, o.sizeMax === undefined ? 0.018 : o.sizeMax),
      fl: rng.int(1, 4), ph: rng.next(),
      b: rng.range(0.35, 1),
      big: rng.chance(o.bigChance === undefined ? 0.12 : o.bigChance),
    };
  });
}

/** 画星场：整数频率闪烁 + 大星带十字芒 */
export function drawStars(s, stars, t, col, core, alpha = 1, sizeMul = 1) {
  for (const st of stars) {
    const tw = 0.5 + 0.5 * Math.sin(TAU * (st.fl * t + st.ph));
    const a = alpha * st.b * (0.35 + 0.65 * tw);
    if (a <= 0.02) continue;
    const sz = st.size * sizeMul * (0.7 + 0.5 * tw);
    s.glow(st.x, st.y, sz * 2.2, col, a * 0.5, 2);
    s.glow(st.x, st.y, sz * 0.9, core, a, 2);
    if (st.big) s.glint(st.x, st.y, sz * 3.2, core, a * 0.5, st.ph * TAU, 0.12);
  }
}

/** 螺旋坠入粒子：从外圈沿螺旋线坠向中心，u∈[0,1] 一圈，端点淡出 → 可循环 */
export function eachSpiralIn(list, t, fn) {
  for (const p of list) {
    const u = (t * p.turns + p.ph) % 1;
    const rr = p.r0 * (1 - u);
    const a = p.a + u * TAU * p.wind;
    fn(p, Math.cos(a) * rr, Math.sin(a) * rr, u, Math.sin(u * Math.PI));
  }
}

/** 生成螺旋坠入粒子参数（配合 eachSpiralIn） */
export function spiralIn(rng, count, o = {}) {
  return Array.from({ length: count }, () => ({
    r0: rng.range(o.rMin === undefined ? 0.5 : o.rMin, o.rMax === undefined ? 0.9 : o.rMax),
    a: rng.angle(),
    turns: rng.pick(o.turns || [1, 1, 2]),
    wind: rng.int(o.windMin === undefined ? 1 : o.windMin, o.windMax === undefined ? 2 : o.windMax),
    ph: rng.next(),
    size: rng.range(o.sizeMin === undefined ? 0.008 : o.sizeMin, o.sizeMax === undefined ? 0.02 : o.sizeMax),
    b: rng.range(0.4, 1),
  }));
}

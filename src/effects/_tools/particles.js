// 高级特效工具：无状态粒子系统
// 位置全部由 (粒子参数, t) 解析求出，不做逐帧积分；只使用调用方传入的 rng。
// 循环型粒子（余烬/环绕/喷溅/尘埃）的相位与频率都取整数圈，首尾自然重合。
import { TAU, spawn, eachParticle } from '../../core/index.js';

export { eachParticle as eachBurst };

/** 迸发火花（单次型）：从一点向外爆发，带阻力/重力/随机延迟，适合爆炸、命中 */
export function burstSparks(rng, count, o = {}) {
  const spread = o.spread === undefined ? TAU : o.spread;
  const dir = o.dir || 0;
  return spawn(rng, count, (r) => {
    const a = spread >= TAU ? r.angle() : dir + r.range(-spread / 2, spread / 2);
    const v = (o.speed === undefined ? 0.8 : o.speed) * r.range(0.35, 1.1);
    return {
      delay: (o.delay || 0) + r.range(0, o.jitter === undefined ? 0.06 : o.jitter),
      life: r.range(o.lifeMin === undefined ? 0.3 : o.lifeMin, o.lifeMax === undefined ? 0.75 : o.lifeMax),
      x: o.x || 0, y: o.y || 0,
      vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      drag: o.drag === undefined ? 2.4 : o.drag,
      g: o.g === undefined ? 0.45 : o.g,
      size: r.range(o.sizeMin === undefined ? 0.012 : o.sizeMin, o.sizeMax === undefined ? 0.032 : o.sizeMax),
      size2: o.size2 === undefined ? 0.004 : o.size2,
      dir: a,
    };
  });
}

/** 上升余烬（循环型）：整数圈升降 + 水平摆动 + 闪烁 */
export function risingEmbers(rng, count, o = {}) {
  return spawn(rng, count, (r) => ({
    x0: r.range(o.xMin === undefined ? -0.6 : o.xMin, o.xMax === undefined ? 0.6 : o.xMax),
    y0: r.range(o.yMin === undefined ? 0.4 : o.yMin, o.yMax === undefined ? 0.75 : o.yMax),
    ph: r.next(),
    turns: r.pick(o.turns || [1, 1, 2]),
    rise: r.range(o.riseMin === undefined ? 0.7 : o.riseMin, o.riseMax === undefined ? 1.1 : o.riseMax),
    sway: r.range(o.swayMin === undefined ? 0.03 : o.swayMin, o.swayMax === undefined ? 0.12 : o.swayMax),
    sw: r.int(1, 3),
    size: r.range(o.sizeMin === undefined ? 0.02 : o.sizeMin, o.sizeMax === undefined ? 0.05 : o.sizeMax),
    fl: r.int(o.flMin === undefined ? 2 : o.flMin, o.flMax === undefined ? 5 : o.flMax),
    fph: r.next(),
    b: r.range(0.4, 1),
  }));
}

/** 遍历上升余烬：fn(e, x, y, age, tw)，age 0..1 一个升降周期，tw 闪烁 0..1 */
export function eachRising(list, t, fn) {
  for (const e of list) {
    const age = (t * e.turns + e.ph) % 1;
    const y = e.y0 - e.rise * age;
    const x = e.x0 + e.sway * Math.sin(age * TAU * e.sw + e.fph * TAU);
    const tw = 0.5 + 0.5 * Math.sin((t * e.fl + e.fph) * TAU);
    fn(e, x, y, age, tw);
  }
}

/** 环绕光点（循环型）：整数圈轨道 + 半径呼吸 + 明灭 */
export function orbitMotes(rng, count, o = {}) {
  return spawn(rng, count, (r) => ({
    r0: r.range(o.rMin === undefined ? 0.3 : o.rMin, o.rMax === undefined ? 0.8 : o.rMax),
    a: r.angle(),
    w: r.int(o.wMin === undefined ? 1 : o.wMin, o.wMax === undefined ? 2 : o.wMax),
    bw: r.int(1, 3),
    ph: r.next(),
    size: r.range(o.sizeMin === undefined ? 0.01 : o.sizeMin, o.sizeMax === undefined ? 0.026 : o.sizeMax),
    fl: r.int(2, 5),
    fph: r.next(),
    b: r.range(0.4, 1),
  }));
}

/** 遍历环绕光点：fn(m, x, y, ang, tw) */
export function eachOrbit(list, t, fn) {
  for (const m of list) {
    const a = m.a + t * TAU * m.w;
    const rr = m.r0 * (1 + 0.06 * Math.sin(TAU * (m.bw * t + m.ph)));
    fn(m, Math.cos(a) * rr, Math.sin(a) * rr, a, 0.5 + 0.5 * Math.sin(TAU * (m.fl * t + m.fph)));
  }
}

/** 喷泉/喷溅液滴（循环型）：周期性喷出、抛物线落下；端点包络为零 → 循环无缝 */
export function fountain(rng, count, o = {}) {
  return spawn(rng, count, (r) => {
    const a = (o.dir === undefined ? -Math.PI / 2 : o.dir) + r.range(-1, 1) * (o.spread === undefined ? 0.5 : o.spread);
    const v = (o.speed === undefined ? 0.9 : o.speed) * r.range(0.6, 1.15);
    return {
      ph: r.next(),
      vx: Math.cos(a) * v, vy: Math.sin(a) * v,
      g: o.g === undefined ? 1.1 : o.g,
      x0: o.x || 0, y0: o.y || 0,
      size: r.range(o.sizeMin === undefined ? 0.008 : o.sizeMin, o.sizeMax === undefined ? 0.022 : o.sizeMax),
      b: r.range(0.5, 1),
      drag: r.range(0.08, 0.3),
    };
  });
}

/** 遍历喷溅液滴：fn(d, x, y, u, env)，u 0..1 一个喷发周期，env 淡入淡出包络 */
export function eachFountain(list, t, fn) {
  for (const d of list) {
    const u = (t + d.ph) % 1;
    const k = d.drag ? (1 - Math.exp(-d.drag * u)) / d.drag : u;
    const x = d.x0 + d.vx * k;
    const y = d.y0 + d.vy * k + d.g * u * u;
    fn(d, x, y, u, Math.sin(u * Math.PI));
  }
}

/** 漂浮尘埃（循环型）：各自沿小椭圆缓慢漂移 + 明灭 */
export function dustMotes(rng, count, o = {}) {
  return spawn(rng, count, (r) => ({
    x: r.range(o.xMin === undefined ? -0.9 : o.xMin, o.xMax === undefined ? 0.9 : o.xMax),
    y: r.range(o.yMin === undefined ? -0.9 : o.yMin, o.yMax === undefined ? 0.9 : o.yMax),
    ax: r.range(o.axMin === undefined ? 0.01 : o.axMin, o.axMax === undefined ? 0.05 : o.axMax),
    ay: r.range(o.ayMin === undefined ? 0.01 : o.ayMin, o.ayMax === undefined ? 0.05 : o.ayMax),
    wx: r.int(1, 2), wy: r.int(1, 3),
    phx: r.next(), phy: r.next(),
    size: r.range(o.sizeMin === undefined ? 0.006 : o.sizeMin, o.sizeMax === undefined ? 0.016 : o.sizeMax),
    fl: r.int(1, 4), fph: r.next(), b: r.range(0.3, 0.9),
  }));
}

/** 遍历尘埃：fn(d, x, y, tw) */
export function eachDust(list, t, fn) {
  for (const d of list) {
    const x = d.x + d.ax * Math.sin(TAU * (d.wx * t + d.phx));
    const y = d.y + d.ay * Math.sin(TAU * (d.wy * t + d.phy));
    fn(d, x, y, 0.5 + 0.5 * Math.sin(TAU * (d.fl * t + d.fph)));
  }
}

/** 拖尾光点：沿运动反方向画短拖尾 + 辉光 + 亮芯（ang 为运动方向） */
export function drawStreak(s, x, y, ang, len, width, col, core, alpha, tail = 0.8) {
  if (alpha <= 0.01) return;
  const bx = x - Math.cos(ang) * len, by = y - Math.sin(ang) * len;
  s.line(bx, by, x, y, width, col, alpha, true, tail, 0.6);
  s.glow(x, y, width * 2.4, col, alpha * 0.5, 2);
  if (core && alpha > 0.15) s.glow(x, y, width * 1.1, core, alpha * 0.6, 2);
}

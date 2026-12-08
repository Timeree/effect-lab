import { defineEffect, TAU, clamp, ease, mix, pulse, smoothstep, spawn } from '../../core/index.js';

// 蓄力：粒子螺旋向内汇聚，核心光球变大，约 t=0.8 时迸出一圈脉冲环
// 增强：核心电晕/旋转光芒、汇聚流光丝、迸发火星与双冲击环。
const T = 0.8; // 迸发时刻

export default defineEffect({
  id: 'magic.charge',
  name: '蓄力',
  category: 'magic',
  desc: '粒子螺旋向内汇聚，核心光球逐渐变大，最后迸出一圈脉冲环',
  fps: 16,
  frames: 18,
  params: { color: '#ffd166', core: '#ffffff', radius: 0.78, particles: 16, sparks: 18 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'radius', label: '汇聚半径', type: 'range', min: 0.4, max: 0.92, step: 0.01 },
    { key: 'particles', label: '粒子数', type: 'int', min: 4, max: 40, step: 1 },
    { key: 'sparks', label: '迸发火星', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const n = Math.max(1, Math.round(c.p.particles));
    c.pts = spawn(c.fork('pts'), n, (r, i) => ({
      a: (i / n) * TAU + r.range(-0.2, 0.2), delay: r.range(0, 0.3), life: r.range(0.4, 0.55),
      turns: r.range(0.7, 1.3) * r.sign(), rr: r.range(0.7, 1), size: r.range(0.06, 0.1),
    }));
    // 细小的能量尘：更靠近核心的第二层汇聚
    c.dust = spawn(c.fork('dust'), 20, (r) => ({
      ph: r.range(0, 1), a: r.angle(), sp: r.int(1, 2), size: r.range(0.012, 0.03), b: r.range(0.35, 0.9),
    }));
    // 迸发时向外飞散的火星
    c.burst = spawn(c.fork('burst'), Math.max(0, Math.round(c.p.sparks)), (r) => ({
      a: r.angle(), spd: r.range(0.38, 1.05), delay: r.range(0.78, 0.87), life: r.range(0.14, 0.26),
      size: r.range(0.024, 0.06), b: r.range(0.4, 1), tone: r.range(0.25, 0.8),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius;
    const gather = ease.inQuad(clamp(t / T));
    const out = 1 - smoothstep(0.9, 1, t); // 末帧完全消散
    if (out <= 0.004) return;
    const flash = smoothstep(T, T + 0.07, t);
    const shock = pulse(t, T, T + 0.03, T + 0.1, T + 0.34);
    const fr = c.rngAt(c.frame * 59 + 3);
    // 汇聚中的外层虚线环：越接近迸发越亮、转得越快
    const ringFade = 1 - smoothstep(0.74, 0.86, t);
    if (ringFade > 0.01) {
      for (let i = 0; i < 10; i++) {
        const a0 = t * TAU * (1 + 2 * gather) + (i / 10) * TAU;
        const fl = 0.35 + 0.65 * fr.next();
        s.arc(0, 0, R * (0.94 + 0.02 * Math.sin(i * 2.1)), 0.024, a0, a0 + 0.32, col, (0.2 + 0.5 * gather) * ringFade * fl, 0.5);
      }
      // 向中心收束的流光丝
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * TAU + t * TAU * 1.5;
        const r0 = R * 0.9, r1 = R * (0.9 - 0.55 * gather);
        const al = (0.15 + 0.4 * gather) * ringFade * (0.4 + 0.6 * fr.next());
        s.line(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1, 0.018, col, al, true, 0.9);
      }
    }
    // 核心光球：逐渐变大，迸发瞬间闪白
    const orb = (0.09 + 0.24 * gather) * (1 + 0.45 * flash);
    s.glow(0, 0, orb * 3.2, col, (0.4 + 0.5 * gather) * out, 2.2);
    s.glow(0, 0, orb * 1.6, mix(col, core, 0.45), (0.3 + 0.55 * gather) * out, 2);
    s.disc(0, 0, orb, col, (0.45 + 0.5 * gather) * out, 0.5, true);
    s.disc(0, 0, orb * 0.6, core, (0.4 + 0.6 * gather) * out, 0.5, true);
    // 核心电晕环 + 旋转光芒
    s.ring(0, 0, orb * (1.15 + 0.12 * Math.sin(t * TAU * 4)), 0.02, col, (0.25 + 0.4 * gather) * out, 0.55);
    for (let i = 0; i < 8; i++) {
      const a = t * TAU * 2 + (i / 8) * TAU;
      const fl = 0.3 + 0.7 * fr.next();
      const r0 = orb * 0.95, r1 = orb * (1.35 + 0.45 * gather + 0.25 * flash);
      s.line(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1, 0.018, i % 2 ? col : core, (0.18 + 0.32 * gather) * fl * out, true, 0.85);
      if (i % 2 === 0) s.glint(Math.cos(a) * r1, Math.sin(a) * r1, 0.045, core, (0.3 + 0.5 * gather) * fl * out, a);
    }
    if (shock > 0) s.glint(0, 0, 0.2 + 0.5 * shock, core, shock * out);
    // 粒子：螺旋向内收拢，带短拖尾
    const pos = (pt, age) => {
      const r = R * pt.rr * (1 - ease.inQuad(clamp(age))), an = pt.a + age * pt.turns * TAU;
      return [Math.cos(an) * r, Math.sin(an) * r];
    };
    for (const pt of c.pts) {
      const age = (t - pt.delay) / pt.life;
      if (!(age >= 0 && age < 1)) continue;
      const al = Math.min(1, age * 5) * out;
      for (let j = 0; j < 4; j++) { // 沿螺旋轨迹的短拖尾
        const [xa, ya] = pos(pt, age - j * 0.045), [xb, yb] = pos(pt, age - (j + 1) * 0.045);
        s.line(xa, ya, xb, yb, 0.06 - j * 0.012, mix(col, core, j * 0.18), al * (1 - j / 4), true);
      }
      const [x, y] = pos(pt, age);
      s.glow(x, y, pt.size * 1.1, col, al * 0.45, 2);
      s.glint(x, y, pt.size, core, al);
    }
    // 第二层细尘：更慢、更靠近核心
    for (const d of c.dust) {
      const u = (t * d.sp + d.ph) % 1;
      const r = R * (0.18 + 0.72 * (1 - u));
      const ang = d.a + u * TAU * 1.6 + t * TAU;
      const x = Math.cos(ang) * r, y = Math.sin(ang) * r;
      const al = Math.sin(u * Math.PI) * d.b * (0.4 + 0.6 * gather) * out;
      if (al <= 0.02) continue;
      s.glow(x, y, d.size * 1.5, mix(col, core, 0.3), al * 0.6, 2);
    }
    // 迸发：双脉冲环 + 放射光芒 + 飞散火星
    if (t > T) {
      const b = clamp((t - T) / (1 - T));
      const rr = 0.16 + b * R * 1.02, al = (1 - b * b) * out;
      s.ring(0, 0, rr, 0.1 * (1 - 0.4 * b), col, al, 0.6);
      s.ring(0, 0, rr, 0.035, core, al, 0.6);
      const rr2 = 0.12 + b * R * 1.28;
      s.ring(0, 0, rr2, 0.03 * (1 - 0.5 * b), core, (1 - b) * (1 - b) * out * 0.55, 0.6);
      for (let i = 0; i < 12; i++) {
        const ang = (i / 12) * TAU + 0.15;
        const len = 0.12 + 0.5 * ease.outCubic(b);
        const a2 = (1 - b) * (1 - b) * 0.55 * out;
        s.line(Math.cos(ang) * 0.12, Math.sin(ang) * 0.12, Math.cos(ang) * len, Math.sin(ang) * len, 0.028 * (1 - 0.55 * b), i % 2 ? col : core, a2, true, 0.8);
      }
      for (const q of c.burst) {
        const age = (t - q.delay) / q.life;
        if (!(age >= 0 && age < 1)) continue;
        const r = 0.08 + q.spd * ease.outCubic(age) * 1.0;
        const x = Math.cos(q.a) * r, y = Math.sin(q.a) * r;
        const ba = (1 - age) * q.b * out;
        if (ba <= 0.02) continue;
        const ca = Math.cos(q.a), sa = Math.sin(q.a);
        s.line(x - ca * 0.1, y - sa * 0.1, x, y, q.size * 0.5, mix(col, core, q.tone), ba * 0.55, true, 0.8);
        s.glow(x, y, q.size * 1.4, mix(col, core, q.tone), ba * 0.65, 2);
        if (ba > 0.25) s.glint(x, y, q.size * 0.9, core, ba * 0.8, q.a);
      }
    }
  },
});

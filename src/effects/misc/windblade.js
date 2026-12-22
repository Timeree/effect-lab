import { defineEffect, TAU, clamp, fract, spawn, mix, scale } from '../../core/index.js';

// 风刃疾风：多道弯月形风刃横掠画面，伴随细风速线与翻飞的碎叶
export default defineEffect({
  id: 'misc.windblade',
  name: '风刃疾风',
  category: 'misc',
  desc: '弯月形风刃交错横扫，细长气流与碎叶沿风向翻飞，循环往复的疾风切线',
  loop: true,
  fps: 18,
  frames: 16,
  params: { color: '#8fd8ff', core: '#ffffff', debris: '#8fbcd9', blades: 5, length: 1.2, curve: 0.25 },
  schema: [
    { key: 'color', label: '风色', type: 'color' },
    { key: 'core', label: '亮风芯', type: 'color' },
    { key: 'debris', label: '碎叶色', type: 'color' },
    { key: 'blades', label: '风刃数', type: 'int', min: 3, max: 8, step: 1 },
    { key: 'length', label: '风刃长度', type: 'range', min: 0.7, max: 1.8, step: 0.01 },
    { key: 'curve', label: '弯曲度', type: 'range', min: -0.6, max: 0.6, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.24 },
  init(c) {
    const r = c.fork('gale');
    const n = clamp(Math.round(c.p.blades), 2, 10);
    c.blades = Array.from({ length: n }, (_, i) => ({
      phase: r.range(0, 1),
      y: r.range(-0.72, 0.72),
      dir: i % 2 ? 1 : -1,
      slope: r.range(-0.22, 0.22),
      bend: r.range(-0.2, 0.2),
      len: r.range(0.85, 1.15),
      w: r.range(0.062, 0.1),
    }));
    c.streaks = spawn(c.fork('streaks'), 18, (rg) => ({
      phase: rg.range(0, 1),
      y: rg.range(-0.85, 0.85),
      len: rg.range(0.16, 0.38),
      w: rg.range(0.008, 0.016),
      dir: rg.next() < 0.5 ? -1 : 1,
      slope: rg.range(-0.12, 0.12),
    }));
    c.leaves = spawn(c.fork('leaves'), 24, (rg) => ({
      phase: rg.range(0, 1),
      y: rg.range(-0.8, 0.8),
      off: rg.range(-0.18, 0.18),
      ang: rg.range(0, TAU),
      spin: rg.range(-3, 3),
      size: rg.range(0.022, 0.045),
    }));
    // 柔和的阵风团：跟着风刃一起掠过，给画面补一层看得见的气流体积
    c.gusts = spawn(c.fork('gusts'), 14, (rg) => ({
      phase: rg.range(0, 1), y: rg.range(-0.82, 0.82), len: rg.range(0.22, 0.5),
      size: rg.range(0.07, 0.13), dir: rg.next() < 0.5 ? -1 : 1, slope: rg.range(-0.1, 0.1),
    }));
    // 被风带着跑的小砂砾
    c.grit = spawn(c.fork('grit'), 28, (rg) => ({
      phase: rg.range(0, 1), y: rg.range(-0.9, 0.9), size: rg.range(0.006, 0.012),
      dir: rg.next() < 0.5 ? -1 : 1, slope: rg.range(-0.16, 0.16), tw: rg.range(0, TAU),
    }));
  },
  render(c) {
    const { s, p, noise } = c;
    const cycleT = c.t % 1;
    const col = c.color('color'), core = c.color('core'), deb = c.color('debris');
    const L0 = clamp(p.length, 0.5, 1.9);
    const bend0 = clamp(p.curve, -0.7, 0.7);

    // 极淡的流动气流，给画面一层"风"的底色
    s.eachIn(0, 0, 1.12, (x, y, px, py) => {
      // 两层平铺噪声分别走满自身周期（P=2、P=4）。
      const n = noise.pfbm2(x * 1.9 - cycleT * 2 + 5, y * 2.6 + 3, 2, 2);
      const n2 = noise.pfbm2(x * 3.4 + cycleT * 4 + 1, y * 4.1 - 2, 4, 2);
      const v = Math.max(0, n - 0.58) * 0.2 + Math.max(0, n2 - 0.62) * 0.1;
      if (v > 0.008) s.addPx(px, py, col[0], col[1], col[2], v);
    });

    // 阵风团：沿风刃方向拉开的柔和光雾
    for (const g of c.gusts) {
      const ph = fract(cycleT + g.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.03) continue;
      const cx = -1.32 + 2.64 * ph;
      for (let k = 0; k < 3; k++) {
        const q = k / 2;
        const x = cx - g.dir * g.len * q;
        const y = g.y - g.slope * g.len * q + 0.02 * Math.sin(ph * TAU + k * 2);
        s.puff(x, y, g.size * (0.6 + 0.4 * q), mix(col, core, 0.15),
          env * 0.032 * (1 - q * 0.55), 0.6, k * 3.1 + g.phase * 7, 0.6, true);
      }
    }

    // 细风速线
    for (const st of c.streaks) {
      const ph = fract(cycleT + st.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.02) continue;
      const cx = -1.32 + 2.64 * ph;
      const len = st.len * (0.4 + 0.6 * env);
      const a = env * 0.3;
      s.line(cx, st.y, cx - st.dir * len, st.y - st.slope * len, st.w, col, a, true, 0.9, 0.6);
    }

    // 翻飞的碎叶：两笔交叉的小叶片
    for (const lf of c.leaves) {
      const ph = fract(cycleT + lf.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.02) continue;
      const x = -1.28 + 2.56 * ph + lf.off * Math.sin(ph * TAU);
      const y = lf.y + lf.off * Math.cos(ph * TAU);
      const a = env * 0.75;
      const ca = Math.cos(lf.ang + lf.spin * ph), sa = Math.sin(lf.ang + lf.spin * ph);
      const sx = ca * lf.size, sy = sa * lf.size;
      s.line(x - sx, y - sy, x + sx, y + sy, lf.size * 0.7, deb, a, false, 0, 0.6);
      s.line(x - sy, y + sx, x + sy, y - sx, lf.size * 0.4, mix(deb, core, 0.35), a * 0.7, false, 0, 0.6);
      if (lf.size > 0.036 && env > 0.35) {
        const tw = 0.5 + 0.5 * Math.sin(cycleT * TAU * 3 + lf.ang);
        s.glint(x, y, lf.size * 1.4, mix(deb, core, 0.6), a * tw * 0.4, lf.ang, 0.14);
      }
    }

    // 风里的小砂砾：细短线，快速掠过
    for (const g of c.grit) {
      const ph = fract(cycleT + g.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.03) continue;
      const cx = -1.32 + 2.64 * ph;
      const x = cx, y = g.y - g.slope * ph;
      const tw = 0.55 + 0.45 * Math.sin(cycleT * TAU * 4 + g.tw);
      const a = env * 0.5 * tw;
      s.line(x, y, x - g.dir * 0.06, y - g.slope * 0.06, g.size, mix(col, core, 0.4), a, true, 0.9, 0.7);
    }

    // 弯月风刃：12 段折线，两端收细、整体带弯曲
    for (const b of c.blades) {
      const ph = fract(cycleT + b.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.012) continue;
      const L = L0 * b.len;
      const cx = -1.32 + 2.64 * ph;
      const alpha = Math.pow(env, 0.7) * 0.92;
      const segs = 11;
      const point = (u) => [
        cx + b.dir * (u - 0.5) * L,
        b.y + (u - 0.5) * b.slope * L * 0.35 + (bend0 + b.bend) * Math.sin(Math.PI * u) * L * 0.55,
      ];
      for (let i = 1; i <= segs; i++) {
        const u0 = (i - 1) / segs, u1 = i / segs;
        const a0 = Math.pow(Math.sin(Math.PI * u0), 0.55);
        const a1 = Math.pow(Math.sin(Math.PI * u1), 0.55);
        const [x0, y0] = point(u0), [x1, y1] = point(u1);
        const w = b.w * (a0 + a1) * 0.5 * (0.65 + 0.35 * env);
        if (w <= 0.001) continue;
        const sa = Math.pow(Math.sin(Math.PI * (u0 + u1) * 0.5), 0.75);
        s.line(x0, y0, x1, y1, w * 5.5, col, alpha * 0.055 * sa, true, 0, 0.85);
        s.line(x0, y0, x1, y1, w * 3.2, col, alpha * 0.19 * sa, true, 0, 0.7);
        s.line(x0, y0, x1, y1, w, col, alpha * sa, true, 0, 0.6);
        s.line(x0, y0, x1, y1, w * 0.3, core, alpha * 0.55 * sa, true, 0, 0.7);
        // 伴流：沿法线偏移的细风丝，让风刃有厚度
        const dx = x1 - x0, dy = y1 - y0, dl = Math.hypot(dx, dy) || 1;
        const ox = (-dy / dl) * w * 2.4, oy = (dx / dl) * w * 2.4;
        s.line(x0 + ox, y0 + oy, x1 + ox, y1 + oy, w * 0.22, mix(col, core, 0.35), alpha * 0.28 * sa, true, 0.8, 0.7);
        s.line(x0 - ox, y0 - oy, x1 - ox, y1 - oy, w * 0.16, col, alpha * 0.2 * sa, true, 0.8, 0.7);
      }
      // 刃尖的亮闪
      const [tx, ty] = point(0.92);
      s.glint(tx, ty, b.w * 1.7, core, alpha * 0.32, b.dir * 0.6 + ph * TAU, 0.12);
    }

    // 画面下缘被风扫起的薄尘：几个低矮尘团 + 一层柔光
    for (let k = 0; k < 5; k++) {
      const x = -0.75 + k * 0.375 + 0.06 * Math.sin(cycleT * TAU + k * 1.4);
      s.puff(x, 0.8 + 0.02 * Math.sin(cycleT * TAU * 2 + k), 0.14, scale(deb, 0.8), 0.035, 0.6, k * 4.7, 0.6, true);
    }
    s.glow(0, 0.83, 0.7, scale(deb, 0.8), 0.045, 1.4);
  },
});

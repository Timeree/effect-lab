import { defineEffect, TAU, clamp, polar, mix, scale, spawn } from '../../core/index.js';

// GID-025 奥术矩阵：三层差速旋转的符文回路 + 环上行走脉冲 + 辐条流光 + 反应堆核心
// 所有旋转取整圈数、脉冲行走取整圈数、脉动取整数频率 → 循环无缝。
// 增强：环缘噪声湍流撕裂、节点逐帧闪变、环上火星与核心喷出的粒子、尘埃闪烁。

const RINGS = [
  { R: 0.72, w: 3, n: 12 },
  { R: 0.55, w: -2, n: 9 },
  { R: 0.38, w: 2, n: 6 },
];

export default defineEffect({
  id: 'magic.arcanematrix',
  name: '奥术矩阵',
  category: 'magic',
  desc: '奥术回路矩阵：三层差速旋转的符文环、环上行走的能量脉冲、辐条流光与核心反应堆，可循环',
  loop: true,
  fps: 14,
  frames: 18,
  params: { color: '#b06bff', accent: '#ffd27a', core: '#fff3d8', rings: 3, pulses: 2, spokes: 6, coreBeat: 3 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'accent', label: '脉冲强调色', type: 'color' },
    { key: 'core', label: '核心亮色', type: 'color' },
    { key: 'rings', label: '环层数', type: 'int', min: 1, max: 3, step: 1 },
    { key: 'pulses', label: '每环脉冲数', type: 'int', min: 0, max: 4, step: 1 },
    { key: 'spokes', label: '辐条数', type: 'int', min: 0, max: 12, step: 1 },
    { key: 'coreBeat', label: '核心脉动频率', type: 'int', min: 1, max: 6, step: 1 },
  ],
  post: { levels: 9, dither: 0.45, bloom: 0 },
  init(c) {
    const r = c.fork('pulse');
    c.pulsePh = [0, 0.37, 0.71, 0.13].map((v) => (v + r.range(-0.1, 0.1) + 1) % 1);
    // 环上飞驰的火星
    c.sparks = spawn(c.fork('sparks'), 32, (r2) => ({
      ring: r2.int(0, 2), ph: r2.range(0, 1), sz: r2.range(0.008, 0.02), b: r2.range(0.4, 1),
    }));
    // 核心向外喷出的能量粒
    c.embers = spawn(c.fork('embers'), 18, (r2) => ({
      ph: r2.range(0, 1), a: r2.angle(), spd: r2.int(1, 2), sz: r2.range(0.01, 0.024), b: r2.range(0.4, 1),
    }));
    // 环间漂浮的尘埃
    c.dust = spawn(c.fork('dust'), 24, (r2) => ({
      a: r2.angle(), rr: r2.range(0.12, 0.78), ph: r2.range(0, 1), tw: r2.range(0.5, 1.5), sz: r2.range(0.005, 0.012),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), acc = c.color('accent'), core = c.color('core');
    const fr = c.rngAt(c.frame);
    const beat = (0.6 + 0.4 * Math.sin(TAU * Math.max(1, Math.round(p.coreBeat)) * t)) * (0.92 + 0.14 * fr.next());
    const nRings = Math.round(p.rings);
    const nP = Math.round(p.pulses);
    const flow = t * 2, flow2 = t * 3;
    // 湍流环：半径被噪声扰动并撕出缺口，随时间流动
    const wavyRing = (r, w, a, tears = 0, so = 0) => {
      const N = 64;
      let px = 0, py = 0, po = false;
      for (let i = 0; i <= N; i++) {
        const ang = (i / N) * TAU;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const nv = c.noise.pfbm2(ca * 2.6 + so + flow, sa * 2.6 + so, 2, 3);
        const rr = r + (nv - 0.5) * (0.008 + 0.6 * w);
        const tn = c.noise.pfbm2(ca * 3.4 + so * 1.6 + flow2, sa * 3.4 + so, 3, 2);
        const on = tears <= 0 ? true : tn > tears + 0.09 * Math.sin(ang * 6 + t * TAU * 2);
        const x = ca * rr, y = sa * rr;
        if (i > 0 && on && po) {
          const j = 0.65 + 0.6 * nv;
          s.line(px, py, x, y, w, col, a * j, true);
          s.line(px, py, x, y, w * 0.4, core, a * j * 0.5, true);
        }
        px = x; py = y; po = on;
      }
    };

    // 符文环：基环 + 湍流边 + 节点 + 径向刻度 + 行走脉冲
    for (let ri = 0; ri < nRings; ri++) {
      const cfg = RINGS[ri];
      const rot = t * TAU * cfg.w;
      s.ring(0, 0, cfg.R, 0.02, col, 0.58 * beat + 0.22, 0.6);
      s.ring(0, 0, cfg.R, 0.007, core, 0.32, 0.6);
      wavyRing(cfg.R, 0.024, 0.55 * beat + 0.22, 0.08, ri * 1.7);
      for (let k = 0; k < cfg.n; k++) {
        const a = rot + (k / cfg.n) * TAU;
        const [x, y] = polar(a, cfg.R);
        const gr = c.rngAt(c.frame * 67 + ri * 23 + k * 7);
        const fl = 0.4 + 0.8 * gr.next();
        s.disc(x, y, 0.014 * (0.8 + 0.5 * gr.next()), acc, 0.8 * fl, 0.4, true);
        const [x1, y1] = polar(a, cfg.R - 0.03), [x2, y2] = polar(a, cfg.R + 0.03);
        s.line(x1, y1, x2, y2, 0.011, col, 0.62 * fl, true);
      }
      for (let k = 0; k < nP; k++) {
        const u = (c.pulsePh[k] + t * Math.abs(cfg.w)) % 1;
        const a = rot + u * TAU;
        const pr = c.rngAt(c.frame * 89 + ri * 11 + k * 5);
        const fl = 0.55 + 0.55 * pr.next();
        s.arc(0, 0, cfg.R, 0.045, a - 0.85, a, acc, 0.55 * fl, 0.5);
        s.arc(0, 0, cfg.R, 0.022, a - 0.4, a, core, 0.7 * fl, 0.5);
        const [x, y] = polar(a, cfg.R);
        s.glint(x, y, 0.05 * (0.8 + 0.5 * pr.next()), acc, 0.9 * fl, a);
        s.glow(x, y, 0.05, acc, 0.38 * fl, 2);
      }
    }

    // 环上飞驰的火星（整数圈 → 无缝）
    for (const sp of c.sparks) {
      const ri = sp.ring % nRings, cfg = RINGS[ri];
      const u = (t * Math.abs(cfg.w) + sp.ph) % 1;
      const a = t * TAU * cfg.w + u * TAU;
      const [x, y] = polar(a, cfg.R);
      const bp = polar(a - 0.09 * Math.sign(cfg.w || 1), cfg.R);
      const al = Math.sin(Math.PI * u) * (0.4 + 0.6 * fr.next()) * sp.b;
      s.line(bp[0], bp[1], x, y, sp.sz * 0.5, acc, al * 0.5, true, 0.7);
      s.glow(x, y, sp.sz * 1.5, acc, al * 0.6, 2);
    }

    // 辐条 + 向外流光
    const nSp = Math.round(p.spokes);
    for (let i = 0; i < nSp; i++) {
      const a = (i / nSp) * TAU - Math.PI / 2;
      const [x1, y1] = polar(a, 0.16), [x2, y2] = polar(a, 0.34);
      const gr = c.rngAt(c.frame * 43 + i * 9);
      const fl = 0.4 + 0.7 * gr.next();
      s.line(x1, y1, x2, y2, 0.012, col, 0.4 * fl, true);
      const u = (i / nSp + t * 2) % 1;
      const [px, py] = polar(a, 0.16 + 0.2 * u);
      const al = Math.sin(Math.PI * u) * (0.4 + 0.5 * gr.next());
      s.glow(px, py, 0.03, acc, al * 0.45, 2);
      s.disc(px, py, 0.009, core, al * 0.9, 0.4, true);
    }

    // 环间尘埃（逐帧闪烁）
    for (const d of c.dust) {
      const rr = d.rr * (1 + 0.03 * Math.sin(TAU * (t + d.ph)));
      const al = d.tw * 0.22 * Math.max(0, Math.sin(TAU * (t * 2 + d.ph))) * (0.5 + 0.7 * fr.next());
      s.glow(Math.cos(d.a) * rr, Math.sin(d.a) * rr, d.sz * 2.2, acc, al, 2);
    }

    // 核心反应堆：暗芯 + 六边形 + 反向三角 + 亮芯脉动
    s.glow(0, 0, 0.14, col, 0.25 * beat, 2.4);
    s.disc(0, 0, 0.105, scale(col, 0.25), 0.55, 0.3, false);
    const rotC = t * TAU;
    for (let i = 0; i < 6; i++) {
      const A = polar(rotC + (i / 6) * TAU, 0.1), B = polar(rotC + ((i + 1) / 6) * TAU, 0.1);
      s.line(A[0], A[1], B[0], B[1], 0.02, col, 0.9, true);
    }
    for (let i = 0; i < 3; i++) {
      const A = polar(-rotC + (i / 3) * TAU, 0.062), B = polar(-rotC + ((i + 1) / 3) * TAU, 0.062);
      s.line(A[0], A[1], B[0], B[1], 0.016, acc, 0.9, true);
    }
    s.glint(0, 0, 0.045 + 0.02 * beat, core, 0.8);

    // 核心向外喷出的能量粒（u 整数圈 → 无缝）
    for (const e of c.embers) {
      const u = (t * e.spd + e.ph) % 1;
      const a = e.a + u * TAU * 2 + t * TAU;
      const rr = 0.06 + 0.58 * u;
      const al = Math.sin(Math.PI * u) * (0.4 + 0.5 * fr.next()) * e.b;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const xp = Math.cos(a) * (rr - 0.05), yp = Math.sin(a) * (rr - 0.05);
      s.line(xp, yp, x, y, e.sz * 0.4, mix(acc, core, 0.4), al * 0.5, true, 0.7);
      s.glow(x, y, e.sz, mix(acc, core, 0.35), al * 0.7, 2);
    }

    // 环绕光点（2 圈 / 循环）
    for (let k = 0; k < 3; k++) {
      const a = t * TAU * 2 + (k / 3) * TAU;
      const [x, y] = polar(a, 0.47);
      const fl = 0.5 + 0.6 * fr.next();
      s.glint(x, y, 0.03, acc, 0.6 * fl, a);
      s.arc(0, 0, 0.47, 0.016, a - 0.5, a, acc, 0.35 * fl, 0.5);
    }

    // 核心涌出的扩散波（每循环一次）
    const age = clamp((t - 0.5) / 0.42);
    if (age > 0 && age < 1) {
      s.ring(0, 0, 0.12 + 0.6 * age, 0.025, acc, (1 - age) * 0.35, 0.7);
    }
  },
});

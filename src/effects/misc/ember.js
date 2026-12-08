import { defineEffect, TAU, mix, spawn } from '../../core/index.js';

// 火焰余烬：闪烁的余烬向上飘，底部有淡淡的热辉光
export default defineEffect({
  id: 'misc.ember',
  name: '火焰余烬',
  category: 'misc',
  desc: '闪烁的余烬向上飘散，底部有淡淡的热辉光',
  bleed: true, // 余烬本就散布在整个画面
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#ff7a2e', core: '#ffe9a8', count: 18, rise: 1.1 },
  schema: [
    { key: 'color', label: '余烬色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'count', label: '数量', type: 'range', min: 2, max: 40, step: 1 },
    { key: 'rise', label: '上升距离', type: 'range', min: 0.3, max: 1.4, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.embers = spawn(c.fork('embers'), Math.round(c.p.count), (r) => ({
      x: r.range(-0.62, 0.62), y0: r.range(0.5, 0.72), ph: r.next(), turns: r.pick([1, 1, 2]),
      size: r.range(0.05, 0.11), sway: r.range(0.03, 0.12), sw: r.int(1, 3),
      fl: r.int(2, 5), fph: r.next(),
    }));
    // 余烬之间更快、更小的火星，带短拖尾
    c.sparks = spawn(c.fork('sparks'), 10, (r) => ({
      x: r.range(-0.55, 0.55), ph: r.next(), turns: r.pick([1, 2]),
      rise: r.range(0.06, 0.14), sway: r.range(0.01, 0.06), sw: r.int(1, 3), ph2: r.next(),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const beat = 0.5 + 0.5 * Math.sin(t * TAU); // 整数周期 → 无缝
    const fr = c.rngAt(c.frame * 43 + 7); // 逐帧闪烁扰动
    const jp = 0.85 + 0.3 * fr.next();
    s.disc(0, 0.86, 0.95, col, (0.13 + 0.05 * beat) * jp, 1, true); // 底部热辉光
    s.disc(0, 0.92, 0.4, core, (0.06 + 0.04 * beat) * jp, 1, true);
    s.glow(0, 0.9, 0.55, col, (0.1 + 0.05 * beat) * jp, 2); // 光晕层次
    for (const e of c.embers) {
      const age = (t * e.turns + e.ph) % 1; // 整数圈 → 无缝
      const y = e.y0 - p.rise * age;
      const x = e.x * (1 - 0.35 * age) + e.sway * Math.sin(age * TAU * e.sw + e.fph * TAU);
      const fl = 0.5 + 0.5 * Math.sin((t * e.fl + e.fph) * TAU); // 闪烁
      const a = Math.min(1, age / 0.1) * Math.pow(1 - age, 0.7) * (0.35 + 0.65 * fl) * jp;
      const sz = e.size * (0.6 + 0.4 * fl);
      s.disc(x, y, sz * 1.8, col, a * 0.9, 1, true);
      s.disc(x, y, sz * 0.8, core, a, 1, true);
      // 较亮的余烬带星芒，逐帧跳跃
      if (e.size > 0.085 && fl > 0.55) s.glint(x, y, sz * 1.3, core, a * 0.55, (e.fph + t * 0.5) * TAU, 0.12);
    }
    // 快速火星：带一小段向上的拖尾
    for (const sp of c.sparks) {
      const age = (t * sp.turns + sp.ph) % 1;
      const y = 0.68 - p.rise * 0.85 * age;
      const x = sp.x * (1 - 0.4 * age) + sp.sway * Math.sin(age * TAU * sp.sw + sp.ph2 * TAU);
      const a = Math.sin(Math.PI * age) * (0.5 + 0.4 * fr.next());
      s.line(x, y, x, y + sp.rise, 0.02, mix(col, core, 0.5), a * 0.7, true, 0.9);
      s.glow(x, y, 0.05, core, a * 0.45, 2);
    }
  },
});

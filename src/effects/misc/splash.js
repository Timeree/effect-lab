import { defineEffect, TAU, ease, spawn } from '../../core/index.js';

// 水花：水花环 + 向外飞溅再回落的水滴
// 叠加：延迟的内圈涟漪、被带起的水雾、逐帧水滴高光
export default defineEffect({
  id: 'misc.splash',
  name: '水花',
  category: 'misc',
  desc: '水花环向外扩散，水滴向外飞溅后回落消失',
  fps: 18,
  frames: 16,
  params: { color: '#4fc3ff', core: '#eafaff', droplets: 12, radius: 0.6 },
  schema: [
    { key: 'color', label: '水色', type: 'color' },
    { key: 'core', label: '高光色', type: 'color' },
    { key: 'droplets', label: '水滴数', type: 'range', min: 0, max: 30, step: 1 },
    { key: 'radius', label: '飞溅半径', type: 'range', min: 0.2, max: 0.8, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.25 },
  init(c) {
    const n = Math.round(c.p.droplets);
    c.drops = spawn(c.fork('drops'), n, (r, i) => {
      const delay = r.range(0, 0.1);
      return {
        a: (i / n) * TAU + r.range(-0.25, 0.25), delay, life: r.range(0.6, 1 - delay),
        d: r.range(0.6, 1), w: r.range(0.07, 0.11), len: r.range(0.14, 0.26),
      };
    });
    // 溅起后缓慢飘散的水雾
    c.mist = spawn(c.fork('mist'), Math.max(8, Math.round(n * 0.8)), (r) => {
      const delay = r.range(0.02, 0.28);
      return {
        a: r.angle(), delay, life: r.range(0.4, 0.8), d: r.range(0.2, 0.9),
        sz: r.range(0.02, 0.055), b: r.range(0.2, 0.5),
      };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame * 17 + 3); // 逐帧高光抖动
    const fade = Math.pow(1 - t, 1.4);
    const R = p.radius * (0.2 + 0.4 * ease.outCubic(t)); // 水花环
    const R2 = p.radius * (0.12 + 0.3 * ease.outCubic(Math.max(0, t - 0.15) / 0.85)); // 内圈涟漪
    const R3 = p.radius * (0.08 + 0.24 * ease.outCubic(Math.max(0, t - 0.34) / 0.66)); // 更晚的第三圈
    s.disc(0, 0, R * 1.3, col, fade * 0.3, 1, true);
    s.ring(0, 0, R, 0.09, col, fade * 0.9, 0.6);
    s.ring(0, 0, R, 0.035, core, fade, 0.6);
    s.ring(0, 0, R2, 0.04, col, fade * 0.6, 0.6);
    s.ring(0, 0, R3, 0.026, col, fade * 0.35, 0.6);
    // 中心溅起的细小水柱
    if (t < 0.35) {
      const a = (1 - t / 0.35) * 0.7;
      s.line(0, 0, 0, -0.14 * (1 - t), 0.04, col, a, true, 0.85);
      s.line(0, 0, 0, -0.08 * (1 - t), 0.016, core, a, true, 0.85);
    }
    for (const d of c.drops) {
      const age = (t - d.delay) / d.life;
      if (!(age >= 0 && age < 1)) continue;
      const dist = p.radius * 1.45 * d.d * (ease.outCubic(age) - 0.25 * ease.inQuad(age)); // 飞出去再回落
      const ca = Math.cos(d.a), sa = Math.sin(d.a);
      const x = ca * dist, y = sa * dist;
      const len = d.len * (1 - 0.7 * age);
      const a = Math.min(1, age / 0.08) * Math.pow(1 - age, 0.9);
      s.line(x, y, x - ca * len, y - sa * len, d.w * (1 - 0.35 * age), col, a, true);
      s.disc(x, y, d.w * 0.6, core, a, 0.3, true);
      // 水滴头部逐帧闪一下高光
      if (d.w > 0.085 && fr.next() < 0.5) s.glint(x, y, d.w * 1.1, core, a * 0.5, d.a);
    }
    // 水雾：向外飘散的小团，逐渐透明
    for (const m of c.mist) {
      const age = (t - m.delay) / m.life;
      if (!(age >= 0 && age < 1)) continue;
      const out = ease.outCubic(age);
      const dist = p.radius * m.d * out;
      const x = Math.cos(m.a) * dist + Math.sin(age * 4 + m.a) * 0.02;
      const y = Math.sin(m.a) * dist;
      const a = Math.min(1, age / 0.12) * Math.pow(1 - age, 1.2) * m.b;
      s.puff(x, y, m.sz * (0.5 + 0.8 * out), col, a * 0.28, 0.5, m.a * 7, 0.4, true);
      if (m.b > 0.4) s.add(x, y, core, a * 0.35);
    }
  },
});

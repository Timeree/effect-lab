import { defineEffect, TAU, ease, spawn } from '../../core/index.js';

// 水花：水花环 + 向外飞溅再回落的水滴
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
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const fade = Math.pow(1 - t, 1.4);
    const R = p.radius * (0.2 + 0.4 * ease.outCubic(t)); // 水花环
    const R2 = p.radius * (0.12 + 0.3 * ease.outCubic(Math.max(0, t - 0.15) / 0.85)); // 内圈涟漪
    s.disc(0, 0, R * 1.3, col, fade * 0.3, 1, true);
    s.ring(0, 0, R, 0.09, col, fade * 0.9, 0.6);
    s.ring(0, 0, R, 0.035, core, fade, 0.6);
    s.ring(0, 0, R2, 0.04, col, fade * 0.6, 0.6);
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
    }
  },
});

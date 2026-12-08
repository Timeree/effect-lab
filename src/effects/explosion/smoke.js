import { defineEffect, clamp, ease, smoothstep, spawn } from '../../core/index.js';

// 烟雾爆：纯烟爆，多个烟团膨胀并消散（灰 / 黑 / 毒 / 蒸汽）
const PRESET = {
  grey: ['#b9b4ad', '#6e6a66'],
  dark: ['#6b6660', '#2f2c2b'],
  poison: ['#8fd45a', '#3f7a2c'],
  steam: ['#f2f6fa', '#b9c6d6'],
};

export default defineEffect({
  id: 'explosion.smoke',
  name: '烟雾爆',
  category: 'explosion',
  desc: '纯烟爆：多个烟团膨胀并消散，可切换灰烟、黑烟、毒雾、蒸汽',
  fps: 14,
  frames: 18,
  params: { color: '#b9b4ad', dark: '#6e6a66', count: 9, radius: 0.75, style: 'custom' },
  schema: [
    { key: 'style', label: '样式', type: 'select', options: [['custom', '自定义色'], ['grey', '灰烟'], ['dark', '黑烟'], ['poison', '毒雾'], ['steam', '蒸汽']] },
    { key: 'color', label: '烟色', type: 'color' },
    { key: 'dark', label: '暗部色', type: 'color' },
    { key: 'count', label: '烟团数', type: 'range', min: 3, max: 20, step: 1 },
    { key: 'radius', label: '大小', type: 'range', min: 0.3, max: 0.95, step: 0.01 },
  ],
  post: { levels: 7, dither: 0.6, bloom: 0 },
  init(c) {
    c.puffs = spawn(c.rng, Math.round(c.p.count), (r) => ({
      a: r.angle(), d: r.range(0.05, 0.6), w: r.range(0.24, 0.42), delay: r.range(0, 0.2), seed: r.next() * 20,
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const pre = PRESET[p.style];
    const col = pre ? pre[0] : p.color, dark = pre ? pre[1] : p.dark;
    const R = p.radius;
    for (const pf of c.puffs) {
      const tt = clamp((t - pf.delay) / (1 - pf.delay));
      if (tt <= 0) continue;
      const g = ease.outCubic(tt);
      const d = R * pf.d * (0.2 + 0.9 * g);
      const rr = R * pf.w * (0.35 + 0.8 * g);
      const a = smoothstep(0, 0.12, tt) * (1 - smoothstep(0.45, 1, tt));
      const x = Math.cos(pf.a) * d, y = Math.sin(pf.a) * d;
      s.puff(x, y, rr, dark, a * 0.9, 0.3, pf.seed, 0.2);
      s.puff(x - rr * 0.15, y - rr * 0.17, rr * 0.72, col, a * 0.85, 0.3, pf.seed + 5, 0.2);
    }
  },
});

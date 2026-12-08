import { defineEffect, ease, mix, scale, spawn } from '../../core/index.js';

// 烟雾：烟团膨胀、上飘并消散
export default defineEffect({
  id: 'misc.smoke',
  name: '烟雾',
  category: 'misc',
  desc: '烟团膨胀、上飘并逐渐消散；灰烟、黑烟、蒸汽、毒雾四种样式',
  fps: 14,
  frames: 16,
  params: { color: '#aab3bf', count: 7, radius: 0.5, rise: 0.8, style: 'grey' },
  schema: [
    { key: 'color', label: '烟色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['grey', '灰烟'], ['dark', '黑烟'], ['steam', '蒸汽'], ['poison', '毒雾']] },
    { key: 'count', label: '烟团数', type: 'range', min: 1, max: 16, step: 1 },
    { key: 'radius', label: '大小', type: 'range', min: 0.15, max: 0.7, step: 0.01 },
    { key: 'rise', label: '上飘', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.4, bloom: 0 },
  init(c) {
    c.puffs = spawn(c.fork('smoke'), Math.round(c.p.count), (r) => {
      const delay = r.range(0, 0.18);
      return {
        delay, life: r.range(0.6, 1 - delay),
        x: r.range(-0.6, 0.6) * c.p.radius, y: 0.45 + r.range(-0.1, 0.1),
        vx: r.range(-0.12, 0.12), lift: r.range(0.7, 1.3), size: r.range(0.55, 0.9) * c.p.radius,
        seed: r.next() * 10, tone: r.range(0.88, 1.12),
      };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const base = c.color('color');
    const st = p.style;
    const main = st === 'dark' ? scale(base, 0.55)
      : st === 'steam' ? mix(base, [1, 1, 1], 0.8)
        : st === 'poison' ? mix(base, [0.42, 0.92, 0.38], 0.7)
          : base;
    const lift = p.rise * 0.8 * (st === 'steam' ? 1.25 : st === 'poison' ? 0.6 : 1);
    const alphaMax = st === 'steam' ? 0.7 : st === 'dark' ? 0.95 : 0.8;
    for (const pf of c.puffs) {
      const age = (t - pf.delay) / pf.life;
      if (!(age >= 0 && age < 1)) continue;
      const out = ease.outCubic(age);
      const r = pf.size * (0.5 + 0.5 * out);
      const x = pf.x + pf.vx * out + (st === 'poison' ? 0.06 * Math.sin(age * 9 + pf.seed) : 0);
      const y = pf.y - lift * pf.lift * out;
      const a = Math.min(1, age / 0.12) * Math.pow(1 - age, 1.4) * alphaMax;
      const cc = scale(main, pf.tone);
      s.puff(x, y + r * 0.22, r, scale(cc, 0.7), a, 0.35, pf.seed, 0.2); // 暗面
      s.puff(x, y, r * 0.9, cc, a, 0.35, pf.seed + 3, 0.2); // 亮面
    }
  },
});

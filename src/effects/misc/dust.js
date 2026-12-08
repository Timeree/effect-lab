import { defineEffect, TAU, ease, scale, spawn } from '../../core/index.js';

// 尘土：落地 / 踏步扬起的一圈小尘团
export default defineEffect({
  id: 'misc.dust',
  name: '尘土',
  category: 'misc',
  desc: '落地、踏步时扬起的一圈小尘团，向外扩散后消散',
  fps: 16,
  frames: 14,
  params: { color: '#d9c7a3', count: 12, radius: 0.6 },
  schema: [
    { key: 'color', label: '尘土色', type: 'color' },
    { key: 'count', label: '尘团数', type: 'range', min: 3, max: 30, step: 1 },
    { key: 'radius', label: '扩散半径', type: 'range', min: 0.2, max: 0.9, step: 0.01 },
  ],
  post: { levels: 7, dither: 0.5, bloom: 0 },
  init(c) {
    const n = Math.round(c.p.count);
    c.puffs = spawn(c.fork('dust'), n, (r, i) => {
      const delay = r.range(0, 0.12);
      return {
        a: (i / n) * TAU + r.range(-0.2, 0.2), delay, life: r.range(0.55, 1 - delay),
        d: r.range(0.7, 1), size: r.range(0.12, 0.2), seed: r.next() * 10, tone: r.range(0.85, 1.15),
      };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color');
    const fade = 1 - t;
    s.ring(0, 0, p.radius * 0.55 * ease.outCubic(t), 0.07, col, 0.3 * fade * fade, 1, false); // 贴地的尘环
    for (const pf of c.puffs) {
      const age = (t - pf.delay) / pf.life;
      if (!(age >= 0 && age < 1)) continue;
      const out = ease.outCubic(age);
      const dist = p.radius * pf.d * out;
      const x = Math.cos(pf.a) * dist, y = Math.sin(pf.a) * dist;
      const r = pf.size * (0.55 + 0.9 * out) * (1 - 0.3 * age);
      const a = Math.min(1, age / 0.1) * Math.pow(1 - age, 0.7);
      const cc = scale(col, pf.tone);
      s.puff(x, y + r * 0.2, r, scale(cc, 0.7), a, 0.4, pf.seed, 0.2); // 暗面
      s.puff(x, y, r * 0.85, cc, a, 0.4, pf.seed + 2, 0.2); // 亮面
    }
  },
});

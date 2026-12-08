import { defineEffect, TAU, clamp, ease, smoothstep, spawn, mix, scale, hex } from '../../core/index.js';

// 烟雾爆：纯烟爆，多个烟团膨胀并消散（灰 / 黑 / 毒 / 蒸汽），
// 叠加缓慢翻滚的湍流、飘散的粉尘与延迟升起的稀薄余烟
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
  desc: '纯烟爆：多个烟团翻滚膨胀并消散，可切换灰烟、黑烟、毒雾、蒸汽',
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
      a: r.angle(), d: r.range(0.05, 0.6), w: r.range(0.24, 0.42), delay: r.range(0, 0.2), seed: r.next() * 20, spin: r.range(-0.5, 0.5),
    }));
    // 掺杂在烟里的粉尘 / 碎屑颗粒
    c.dust = spawn(c.fork('dust'), 18, (r) => ({
      a: r.angle(), d: r.range(0.05, 0.5), v: r.range(0.25, 0.7), delay: r.range(0, 0.3),
      sz: r.range(0.012, 0.03), ph: r.range(0, TAU), shade: r.range(0, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const pre = PRESET[p.style];
    const col = pre ? hex(pre[0]) : c.color('color'), dark = pre ? hex(pre[1]) : c.color('dark');
    const R = p.radius;
    const fr = c.rngAt(c.frame);
    for (const pf of c.puffs) {
      const tt = clamp((t - pf.delay) / (1 - pf.delay));
      if (tt <= 0) continue;
      const g = ease.outCubic(tt);
      const d = R * pf.d * (0.2 + 0.9 * g);
      const rr = R * pf.w * (0.35 + 0.8 * g);
      const a = smoothstep(0, 0.12, tt) * (1 - smoothstep(0.45, 1, tt));
      const ang = pf.a + pf.spin * g * 0.7;
      // 湍流漂移：烟团位置随噪声缓慢起伏
      const sw = (noise.n2(pf.seed, t * 2.2) - 0.5) * 0.07 * g;
      const x = Math.cos(ang) * (d + sw), y = Math.sin(ang) * (d + sw);
      s.puff(x, y, rr, dark, a * 0.9, 0.3, pf.seed, 0.2);
      s.puff(x - rr * 0.15, y - rr * 0.17, rr * 0.72, col, a * 0.85, 0.3, pf.seed + 5, 0.2);
      // 内层被卷起的小烟芯，让团块有层次
      if (tt > 0.2) s.puff(x + rr * 0.12, y + rr * 0.1, rr * 0.46, scale(col, 1.08), a * (0.3 + 0.15 * fr.next()), 0.4, pf.seed + 9, 0.3);
    }
    // 粉尘颗粒：小方块，随烟团外扩并逐渐淡出
    for (const du of c.dust) {
      const age = clamp((t - du.delay) / (1 - du.delay));
      if (age <= 0 || age >= 1) continue;
      const d = R * (du.d + du.v * ease.outQuad(age));
      const x = Math.cos(du.a) * d + (noise.n2(du.ph, t * 3) - 0.5) * 0.04;
      const y = Math.sin(du.a) * d;
      const a = smoothstep(0, 0.1, age) * (1 - age) * 0.5;
      const cc = mix(dark, col, 0.3 + 0.6 * du.shade);
      s.rect(x, y, du.sz, du.sz, cc, a);
    }
    // 延迟升起的稀薄余烟
    const tail = smoothstep(0.5, 0.72, t) * (1 - smoothstep(0.85, 1, t));
    if (tail > 0.01) {
      for (let i = 0; i < 2; i++) {
        const a = i * Math.PI + 0.4;
        s.puff(Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3 - tail * 0.18, R * (0.16 + 0.1 * tail), scale(col, 0.9), tail * 0.18, 0.4, i * 4.1 + t * 2, 0.35);
      }
    }
  },
});

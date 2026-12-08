import { defineEffect, TAU, smoothstep, ease, spawn, scale, mix } from '../../core/index.js';

// 地面冲击：贴地向外翻滚扩散的尘环，带飞溅的小碎屑
export default defineEffect({
  id: 'shockwave.ground',
  name: '地面冲击',
  category: 'shockwave',
  desc: '砸地后贴地向外翻滚扩散的尘环，带飞溅的小碎屑',
  fps: 16,
  frames: 14,
  params: { color: '#c9b28a', count: 16, radius: 0.78, debris: 14 },
  schema: [
    { key: 'color', label: '尘色', type: 'color' },
    { key: 'count', label: '尘团数', type: 'range', min: 6, max: 30, step: 1 },
    { key: 'radius', label: '扩散半径', type: 'range', min: 0.4, max: 0.9, step: 0.01 },
    { key: 'debris', label: '碎屑数', type: 'range', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0 },
  init(c) {
    const n = Math.round(c.p.count);
    c.dust = spawn(c.fork('dust'), n, (r, i) => ({
      a: (i / n) * TAU + r.range(-0.12, 0.12), d: r.range(0.84, 1.04), size: r.range(0.17, 0.26),
      delay: r.range(0, 0.1), seed: r.range(0, 40), spin: r.range(-1, 1),
    }));
    c.chips = spawn(c.fork('chips'), Math.round(c.p.debris), (r) => ({
      a: r.angle(), d: r.range(0.7, 1.15), delay: r.range(0, 0.18), size: r.range(0.035, 0.06),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), dark = scale(col, 0.55), lite = mix(col, [1, 1, 1], 0.35);
    // 尘团：暗的底 + 亮的面，各画两层（外圈主尘环 + 里面拖尾的一圈）
    for (const pass of [0, 1]) {
      for (const d of c.dust) {
        const tt = (t - d.delay) / (1 - d.delay);
        if (tt <= 0 || tt >= 1) continue;
        const out = ease.outCubic(tt);
        const a = d.a + d.spin * 0.2 * tt; // 翻滚
        const r = p.radius * d.d * out * (pass ? 0.62 : 1);
        const size = d.size * (0.5 + 0.75 * tt) * (pass ? 0.7 : 1);
        const al = (1 - smoothstep(0.45, 1, tt)) * (pass ? 0.45 : 0.9);
        const cx = Math.cos(a) * r, cy = Math.sin(a) * r;
        s.puff(cx, cy, size, pass ? col : dark, al, 0.35, d.seed, 0.3);
        s.puff(cx - 0.02, cy - 0.03, size * 0.68, pass ? col : lite, al * 0.8, 0.3, d.seed + 9, 0.3);
      }
    }
    // 碎屑：飞得更远的小硬块
    for (const ch of c.chips) {
      const tt = (t - ch.delay) / (1 - ch.delay);
      if (tt <= 0 || tt >= 1) continue;
      const r = p.radius * ch.d * ease.outCubic(tt);
      const sz = ch.size * (1 - 0.45 * tt);
      s.rect(Math.cos(ch.a) * r, Math.sin(ch.a) * r, sz, sz, dark, 1 - smoothstep(0.55, 1, tt));
    }
  },
});

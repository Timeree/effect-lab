import { defineEffect, TAU, fract, spawn } from '../../core/index.js';

// 治疗光环：柔和的地面光环 + 摇摆上升的十字形粒子
export default defineEffect({
  id: 'magic.heal',
  name: '治疗光环',
  category: 'magic',
  desc: '柔和的地面光环，带摇摆上升的十字形治疗粒子',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#5cf2a0', core: '#ffffff', count: 8, radius: 0.62 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'count', label: '十字数', type: 'int', min: 1, max: 20, step: 1 },
    { key: 'radius', label: '光环半径', type: 'range', min: 0.3, max: 0.85, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.3 },
  init(c) {
    c.cross = spawn(c.fork('cross'), Math.round(c.p.count), (r) => ({
      x: r.range(-0.62, 0.62), ph: r.next(), amp: r.range(0.05, 0.11), sw: r.int(1, 2), size: r.range(0.16, 0.22),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, P = 4;
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    // 地面光环：柔边环带 + 内部淡光，环上噪声缓慢流动
    s.eachIn(0, 0, R + 0.2, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      const band = Math.max(0, 1 - Math.abs(d - R) / 0.11);
      const inner = Math.max(0, 1 - d / R);
      const a = Math.atan2(y, x);
      const n = noise.pfbm2(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + 5 - t * P, P, 2);
      const v = band * band * (0.45 + 0.6 * n) * (0.7 + 0.3 * beat) + inner * inner * 0.3 * (0.6 + 0.4 * beat);
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      const k = band * band * band * (0.5 + 0.5 * n) * 0.8;
      if (k > 0.02) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, k));
    });
    // 十字粒子：每个循环上升一次，摇摆整数个周期 → 无缝
    for (const cr of c.cross) {
      const u = fract(t + cr.ph);
      const al = Math.sin(u * Math.PI);
      const sz = cr.size * (0.7 + 0.3 * al);
      const x = cr.x * (0.55 + 0.45 * al) + Math.sin((u * cr.sw + cr.ph) * TAU) * cr.amp;
      const y = 0.78 - u * 1.56;
      s.rect(x, y, sz * 0.34, sz, col, al, true);
      s.rect(x, y, sz, sz * 0.34, col, al, true);
      s.rect(x, y, sz * 0.2, sz * 0.6, core, al, true);
      s.rect(x, y, sz * 0.6, sz * 0.2, core, al, true);
    }
  },
});

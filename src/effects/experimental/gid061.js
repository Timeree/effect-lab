import { defineEffect, TAU, fract, clamp, spawn } from '../../core/index.js';

// GID-061 中毒：脚下病态绿雾缓慢翻涌，毒泡不断冒出、摇摆上升并在顶端破裂
export default defineEffect({
  id: 'exp.061',
  name: 'GID-061 中毒',
  category: 'experimental',
  desc: '角色周身散发病态绿雾，毒泡从脚下不断冒出、摇摆上升并逐个破裂',
  loop: true,
  fps: 14,
  frames: 18,
  params: { color: '#63f25a', core: '#e9ffdf', count: 16, radius: 0.56 },
  schema: [
    { key: 'color', label: '毒雾色', type: 'color' },
    { key: 'core', label: '泡芯色', type: 'color' },
    { key: 'count', label: '毒泡数', type: 'int', min: 4, max: 30, step: 1 },
    { key: 'radius', label: '毒雾范围', type: 'range', min: 0.3, max: 0.8, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.28 },
  init(c) {
    c.bubbles = spawn(c.fork('bubbles'), Math.round(c.p.count), (r) => ({
      ph: r.next(),
      x: r.range(-0.5, 0.5),
      y0: r.range(0.45, 0.85),
      rise: r.range(1.1, 1.8),
      amp: r.range(0.02, 0.1),
      sw: r.int(1, 2),
      size: r.range(0.05, 0.1),
      wob: r.next(),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = clamp(p.radius, 0.25, 0.85);
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    // 中毒中的身体：淡绿浸染，贴边更浓
    s.eachIn(0, 0, Math.max(R * 1.5, 0.85), (x, y, px, py) => {
      const ex = x / (R * 0.72), ey = y / (R * 1.3);
      const d = Math.hypot(ex, ey);
      if (d >= 1) return;
      const n = noise.pfbm2(x * 4 + 11, y * 3 - t * 4, 4, 2);
      const rim = Math.max(0, 1 - Math.abs(d - 0.9) / 0.12);
      const v = (Math.pow(1 - d, 1.3) * 0.1 + rim * 0.2) * (0.55 + 0.45 * beat) * (0.55 + 0.6 * n);
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(0.8, v));
    });
    // 底部毒雾：一团缓慢翻涌的椭圆雾，噪声沿环向流动（整数周期 → 无缝）
    s.eachIn(0, 0.42, R + 0.2, (x, y, px, py) => {
      const ex = x / R, ey = (y - 0.42) / (R * 0.62);
      const d = Math.hypot(ex, ey);
      if (d >= 1) return;
      const a = Math.atan2(ey, ex);
      const n = noise.pfbm2(Math.cos(a) * 2 + 3.1, Math.sin(a) * 2 + 7.7 - t * 4, 4, 3);
      const v = Math.pow(1 - d, 1.7) * (0.3 + 0.7 * n) * (0.55 + 0.45 * beat);
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v * 1.15));
      const k = Math.pow(1 - d, 4) * n * beat * 0.5;
      if (k > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(0.6, k));
    });
    // 毒泡：每个循环从下往上冒一次，横向摇摆整数个周期；顶端破裂
    for (const b of c.bubbles) {
      const u = fract(t + b.ph);
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const x = b.x + Math.sin((u * b.sw + b.wob) * TAU) * b.amp;
      const y = b.y0 - u * b.rise;
      const grow = 0.45 + 0.55 * Math.min(1, u * 4);
      const sz = b.size * grow;
      if (u > 0.84) {
        const k = (u - 0.84) / 0.16;
        s.ring(x, y, sz * (1 + k * 2.2), 0.022, col, (1 - k) * 0.7, 0.8, true);
        s.ring(x, y, sz * (1 + k * 1.1), 0.012, core, (1 - k) * 0.4, 0.8, true);
      }
      s.glow(x, y, sz * 2.4, col, 0.22 * fade, 1.7);
      s.ring(x, y, sz, sz * 0.5, col, 0.85 * fade, 0.9, true);
      s.ring(x, y, sz, sz * 0.18, core, 0.45 * fade, 0.9, true);
      s.add(x - sz * 0.28, y - sz * 0.3, core, 0.75 * fade);
    }
  },
});

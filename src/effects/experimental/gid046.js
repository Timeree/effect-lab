import { defineEffect, TAU, clamp, fract, spawn } from '../../core/index.js';

// GID-046 飘雪：雪花一边下落一边左右旋摆，大小与明暗分层，营造缓慢的冬夜空气感
export default defineEffect({
  id: 'exp.046',
  name: 'GID-046 飘雪',
  category: 'experimental',
  desc: '成片雪花旋转摆动着缓缓飘落，远近大小不一、明暗闪烁，可满屏无缝循环',
  loop: true,
  bleed: true,
  fps: 14,
  frames: 24,
  params: {
    color: '#eaf6ff', core: '#ffffff',
    count: 56, flake: 0.095, wind: 0.22, sway: 0.2, twinkle: 0.45,
  },
  schema: [
    { key: 'color', label: '雪色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'count', label: '雪量', type: 'int', min: 6, max: 100, step: 1 },
    { key: 'flake', label: '雪花大小', type: 'range', min: 0.02, max: 0.16, step: 0.005 },
    { key: 'wind', label: '横向风', type: 'range', min: -0.6, max: 0.6, step: 0.01 },
    { key: 'sway', label: '旋摆幅度', type: 'range', min: 0, max: 0.4, step: 0.01 },
    { key: 'twinkle', label: '闪烁', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.24 },
  init(c) {
    const n = clamp(Math.round(c.p.count), 0, 100);
    c.flakes = spawn(c.fork('snow'), n, (r) => ({
      x: r.range(-1.05, 1.05),
      ph: r.next(),
      turns: r.int(1, 2),
      size: r.range(0.3, 1.25),
      swayW: r.int(1, 3),
      swayA: r.range(0.35, 1),
      tw: r.int(1, 4),
      alpha: r.range(0.35, 0.9),
      depth: r.range(0, 1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const base = clamp(p.flake, 0.02, 0.16);
    const wind = clamp(p.wind, -0.6, 0.6);
    const swayA = clamp(p.sway, 0, 0.4);
    const twk = clamp(p.twinkle, 0, 1);
    for (const f of c.flakes) {
      const u = fract(t * f.turns + f.ph);
      const y = -1.18 + u * 2.42;
      const sway = swayA * f.swayA * Math.sin((u * f.swayW + f.ph) * TAU);
      const x = f.x + sway + wind * (u - 0.5) * 1.4;
      if (x < -1.15 || x > 1.15) continue;
      const tw = 0.65 + 0.35 * Math.sin((t * f.tw + f.ph) * TAU);
      const a = f.alpha * (1 - 0.55 * twk + 0.55 * twk * tw);
      const sz = base * f.size * (0.55 + 0.45 * f.depth);
      const cc = f.depth > 0.62 ? core : col;
      s.glow(x, y, sz * 3.0, col, a * 0.14, 1.5);
      s.disc(x, y, sz, cc, a * 0.58, 1, true);
      s.disc(x, y, sz * 0.45, core, a * 0.4, 1, true);
    }
  },
});

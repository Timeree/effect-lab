import { defineEffect, TAU, clamp, spawn } from '../../core/index.js';

// GID-052 浮游萤火：点点萤火沿闭合小轨迹游荡，明灭节奏各不相同
export default defineEffect({
  id: 'exp.052',
  name: 'GID-052 浮游萤火',
  category: 'experimental',
  desc: '散落各处的萤火沿小圈缓缓游荡，忽明忽暗，在暗处留下柔和的绿色微光',
  loop: true,
  bleed: true,
  fps: 14,
  frames: 24,
  params: {
    color: '#d4ff7a', core: '#f8ffe0',
    count: 26, mote: 0.085, drift: 0.24, blink: 0.65,
  },
  schema: [
    { key: 'color', label: '萤火色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'count', label: '数量', type: 'int', min: 4, max: 60, step: 1 },
    { key: 'mote', label: '光点大小', type: 'range', min: 0.03, max: 0.2, step: 0.005 },
    { key: 'drift', label: '游荡幅度', type: 'range', min: 0, max: 0.5, step: 0.01 },
    { key: 'blink', label: '明灭强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.34 },
  init(c) {
    const n = clamp(Math.round(c.p.count), 0, 60);
    c.flies = spawn(c.fork('fireflies'), n, (r) => ({
      x: r.range(-0.9, 0.9), y: r.range(-0.82, 0.9),
      ax: r.range(0.35, 1), ay: r.range(0.3, 1),
      mx: r.int(1, 2), my: r.int(1, 2),
      ph: r.next(),
      size: r.range(0.55, 1.3),
      bl: r.int(2, 5),
      bph: r.next(),
      a: r.range(0.5, 1),
      tone: r.range(0, 1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const base = clamp(p.mote, 0.03, 0.2);
    const drift = clamp(p.drift, 0, 0.5);
    const blink = clamp(p.blink, 0, 1);
    for (const f of c.flies) {
      const x = f.x + drift * f.ax * Math.sin((t * f.mx + f.ph) * TAU);
      const y = f.y + drift * f.ay * Math.cos((t * f.my + f.ph * 1.37) * TAU);
      const b = Math.pow(0.5 + 0.5 * Math.sin((t * f.bl + f.bph) * TAU), 3);
      const a = f.a * (1 - blink + blink * b);
      if (a < 0.012) continue;
      const sz = base * f.size * (0.55 + 0.45 * b);
      const cc = f.tone > 0.6 ? core : col;
      s.glow(x, y, sz * 2.8, col, a * 0.3, 1.7);
      s.glow(x, y, sz * 1.4, cc, a * 0.6, 1.8);
      s.disc(x, y, sz * 0.34, core, a * 0.75, 0.8, true);
      if (f.tone > 0.78 && b > 0.3) s.glint(x, y, sz * 2.2, core, a * b * 0.3, (f.ph + t) * TAU, 0.14);
    }
  },
});

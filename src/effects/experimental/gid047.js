import { defineEffect, TAU, clamp, fract, smoothstep, spawn } from '../../core/index.js';

// GID-047 流动雾团：多层可平铺噪声横向漂移，再叠几团缓慢起伏的雾块
export default defineEffect({
  id: 'exp.047',
  name: 'GID-047 流动雾团',
  category: 'experimental',
  desc: '多层噪声雾横向缓慢流动，大小雾团彼此穿插翻涌，弥散在整幅画面里',
  loop: true,
  bleed: true,
  fps: 12,
  frames: 20,
  params: {
    color: '#e2ecf6', dark: '#adbfd0',
    density: 0.65, cell: 1.6, flow: 1, puffs: 7,
  },
  schema: [
    { key: 'color', label: '雾色', type: 'color' },
    { key: 'dark', label: '雾影色', type: 'color' },
    { key: 'density', label: '浓度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'cell', label: '雾团尺度', type: 'range', min: 0.8, max: 3, step: 0.01 },
    { key: 'flow', label: '流速档', type: 'int', min: 1, max: 3, step: 1 },
    { key: 'puffs', label: '大雾团数', type: 'int', min: 0, max: 14, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.12 },
  init(c) {
    const n = clamp(Math.round(c.p.puffs), 0, 14);
    c.billows = spawn(c.fork('fog'), n, (r) => ({
      x: r.range(-1.6, 1.6),
      y: r.range(-0.72, 0.72),
      ph: r.next(),
      turns: r.int(1, 2),
      radius: r.range(0.28, 0.58),
      seed: r.range(0, 40),
      bob: r.int(1, 2),
      tone: r.range(0.75, 1.1),
      a: r.range(0.07, 0.14),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), dark = c.color('dark');
    const density = clamp(p.density, 0, 1);
    const cell = clamp(p.cell, 0.8, 3);
    const flow = clamp(Math.round(p.flow), 1, 3);
    const P = 4; // 噪声平铺周期，一个循环恰好平移整数个周期
    if (density > 0.002) {
      s.each((x, y, px, py) => {
        const n1 = noise.pfbm2(x * cell * 0.85 + t * P * flow, y * cell * 0.9 + 3.1, P, 3);
        const n2 = noise.pfbm2(x * cell * 1.7 - t * P * flow * 2 + 11.7, y * cell * 1.5 - 5.3, P, 3);
        const n3 = noise.pfbm2(x * cell * 3.1 + t * P * flow * 3 - 7.1, y * cell * 2.6 + 1.9, P, 2);
        const v = n1 * 0.5 + n2 * 0.32 + n3 * 0.18;
        const patch = smoothstep(0.42, 0.72, v);
        // 上下边缘稍微收一点，避免整块矩形感
        const edge = smoothstep(1.08, 0.62, Math.abs(y));
        const a = patch * (0.22 + 0.5 * patch) * density * 0.85 * edge;
        if (a <= 0.004) return;
        const tone = 0.45 + 0.65 * smoothstep(0.35, 0.85, v);
        const r = dark[0] + (col[0] - dark[0]) * tone;
        const g = dark[1] + (col[1] - dark[1]) * tone;
        const b = dark[2] + (col[2] - dark[2]) * tone;
        s.overPx(px, py, r, g, b, a);
      });
    }
    // 大雾团：缓慢横移并轻微上下浮动，边缘用噪声打毛
    for (const b of c.billows) {
      const u = fract(t * b.turns + b.ph);
      const x = -1.6 + u * 3.2;
      const y = b.y + 0.06 * Math.sin((t * b.bob + b.ph) * TAU);
      const fade = smoothstep(1.55, 1.05, Math.abs(x));
      const a = b.a * fade * (0.45 + 0.55 * density);
      if (a <= 0.004) continue;
      s.puff(x, y, b.radius * 1.25, dark, a * 0.22, 0.45, b.seed, 0.35);
      s.puff(x + b.radius * 0.08, y - b.radius * 0.1, b.radius, col, a * b.tone, 0.45, b.seed + 7, 0.35);
    }
  },
});

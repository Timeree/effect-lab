import { defineEffect, TAU, spawn, mix, clamp } from '../../core/index.js';

// 能量炮弹：炽亮弹头拖出长尾焰，沿途洒落光屑，弹头逐帧脉动
export default defineEffect({
  id: 'exp.101',
  name: 'GID-101 能量炮弹',
  category: 'experimental',
  desc: '炽亮能量弹头拖出长尾焰，沿途洒落光屑，弹头逐帧脉动',
  loop: true,
  fps: 14,
  frames: 12,
  params: { color: '#4db8ff', core: '#ffffff', accent: '#ff5ca8', bulk: 0.16, trail: 0.85, sparks: 16, flair: 0.6 },
  schema: [
    { key: 'color', label: '能量色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '尾焰副色', type: 'color' },
    { key: 'bulk', label: '弹体大小', type: 'range', min: 0.08, max: 0.26, step: 0.01 },
    { key: 'trail', label: '尾焰长度', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'sparks', label: '光屑数', type: 'int', min: 0, max: 32, step: 1 },
    { key: 'flair', label: '闪烁', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.35 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 24, (r) => ({
      ph: r.range(0, 1), y: r.range(-0.42, 0.42), sz: r.range(0.01, 0.03), b: r.range(0.35, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const R = clamp(p.bulk, 0.06, 0.3);
    const T = clamp(p.trail, 0.15, 1.25);
    const cx = 0.34, cy = 0;
    const beat = 1 + 0.06 * Math.sin(t * TAU * 3);
    const fr = c.rngAt(c.frame * 41 + 5);
    const P = 2;
    // 尾焰：向左收细的光团
    for (let i = 0; i < 24; i++) {
      const u = i / 23;
      const wob = (noise.pfbm2(u * 5 + 3, t * P, P, 2) - 0.5) * R * 0.6;
      const x = cx - R * 0.35 - u * T;
      const rr = R * (1.05 - u * 0.82) * (0.8 + 0.35 * noise.pfbm2(u * 7, t * P * 2 + 1, P * 2, 2));
      const al = Math.pow(1 - u, 1.5) * (0.45 + 0.35 * fr.next());
      s.glow(x, cy + wob, rr, mix(col, acc, u * 0.6), al * 0.5, 2);
      if (i % 6 === 0) s.glow(x, cy + wob, rr * 0.6, core, al * 0.35, 2.2);
    }
    // 弹体：尾→头的光团，头部收成锥尖
    for (let i = 0; i < 12; i++) {
      const u = i / 11;
      const x = cx - R * 0.5 + u * R * 1.5;
      const rr = R * (0.85 - 0.55 * u * u) * beat;
      s.glow(x, cy, rr, mix(col, core, 0.25 + 0.5 * u), 0.42 + 0.25 * u, 2);
      s.disc(x, cy, rr * 0.48, mix(col, core, 0.5), 0.45 + 0.3 * u, 0.55, true);
    }
    // 上下尾鳍
    s.line(cx - R * 0.2, cy - R * 0.55, cx - R * 1.0, cy - R * 0.95, R * 0.16, mix(col, acc, 0.35), 0.45, true, 0.7);
    s.line(cx - R * 0.2, cy + R * 0.55, cx - R * 1.0, cy + R * 0.95, R * 0.16, mix(col, acc, 0.35), 0.45, true, 0.7);
    // 弹头亮点与外围辉光
    s.glint(cx + R * 0.95, cy, R * 0.9, core, 0.7 + 0.5 * fr.next(), 0);
    s.glow(cx + R * 0.5, cy, R * 2.4, col, 0.16 + 0.12 * fr.next(), 2);
    // 光屑
    const n = Math.round(clamp(p.sparks, 0, 32));
    for (let i = 0; i < n; i++) {
      const e = c.sparks[i];
      const u = (t + e.ph) % 1;
      const x = cx - R * 0.3 - u * (T + R);
      const y = cy + e.y * (1 - u * 0.5) + Math.sin(u * TAU + e.ph * TAU) * 0.05;
      const al = Math.sin(u * Math.PI) * e.b * (0.5 + 0.5 * fr.next());
      if (al <= 0.02) continue;
      s.line(x + 0.05, y, x, y, e.sz * 0.8, mix(col, acc, 0.4), al * 0.6, true, 0.8);
      s.glow(x, y, e.sz * 1.6, mix(col, core, 0.4), al * 0.5, 2);
    }
  },
});

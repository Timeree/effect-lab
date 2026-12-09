import { defineEffect, TAU, spawn, mix, clamp } from '../../core/index.js';

// 奇点炮弹：弹头朝上，黑核 + 光子环，向下拖出紫色时空撕裂
export default defineEffect({
  id: 'projectile.singularityshell',
  name: '奇点炮弹',
  category: 'projectile',
  desc: '弹头朝上的微黑洞炮弹：亮光子环、被吸入的碎屑与向下的紫色时空拖尾',
  loop: true,
  fps: 14,
  frames: 12,
  params: { color: '#9b5cff', core: '#ffffff', accent: '#ff5ca8', bulk: 0.15, trail: 0.8, debris: 16, turb: 0.6 },
  schema: [
    { key: 'color', label: '时空色', type: 'color' },
    { key: 'core', label: '光子环色', type: 'color' },
    { key: 'accent', label: '尾迹副色', type: 'color' },
    { key: 'bulk', label: '黑洞大小', type: 'range', min: 0.08, max: 0.24, step: 0.01 },
    { key: 'trail', label: '拖尾长度', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'debris', label: '吸入碎屑', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'turb', label: '扭曲', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.35 },
  init(c) {
    c.debris = spawn(c.fork('debris'), 30, (r) => ({
      a: r.angle(), r0: r.range(1.4, 2.6), spin: r.sign() * r.range(0.6, 1.6), ph: r.range(0, 1),
      sz: r.range(0.01, 0.026), b: r.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const R = clamp(p.bulk, 0.06, 0.28);
    const T = clamp(p.trail, 0.15, 1.2) * 0.72;
    const turb = clamp(p.turb);
    const cx = 0, cy = -R * 0.95, tailY = cy + R * 1.25, tipY = cy - R * 1.35;
    const fr = c.rngAt(c.frame * 43 + 9);
    const P = 2;
    // 向上的时空尖刺
    s.line(cx, tipY, cx, tipY - R * 0.9, R * 0.22, mix(col, core, 0.4), 0.5, true, 0.7);
    // 向下拖出的时空光带
    for (let i = 0; i < 24; i++) {
      const u = i / 23;
      const y = tailY + u * T;
      const wob = (noise.pfbm2(u * 6 + 2, t * P, P, 3) - 0.5) * R * (0.5 + turb);
      const rr = R * (0.75 - u * 0.6);
      s.glow(cx + wob, y, rr, mix(col, acc, u * 0.5), Math.pow(1 - u, 1.7) * (0.35 + 0.3 * fr.next()), 2);
      if (i % 5 === 0) s.arc(cx + wob, y, rr * 1.4, 0.012, t * TAU + i, t * TAU + i + 1.3, core, 0.3, 0.6);
    }
    // 光子环：反向旋转的环 + 星芒
    s.ring(cx, cy, R * 1.35, R * 0.09, core, 0.85 * (0.7 + 0.3 * fr.next()), 0.7);
    s.ring(cx, cy, R * 1.7, R * 0.05, col, 0.55, 0.8);
    for (let i = 0; i < 3; i++) {
      const a0 = t * TAU + (i / 3) * TAU;
      s.arc(cx, cy, R * 1.55, R * 0.08, a0, a0 + 1.0, acc, 0.55, 0.6);
    }
    // 黑核
    s.disc(cx, cy, R * 0.95, [0.02, 0.01, 0.06], 1, 0.25, false);
    s.glow(cx, cy, R * 2.3, col, 0.2 + 0.1 * fr.next(), 2);
    // 被吸入的碎屑：螺旋收向核心
    const nd = Math.round(clamp(p.debris, 0, 30));
    for (let i = 0; i < nd; i++) {
      const e = c.debris[i];
      const u = (t + e.ph) % 1;
      const rr = R * (1.1 + (e.r0 - 1.1) * (1 - u));
      const a = e.a + e.spin * u * TAU * 1.5;
      const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
      const al = Math.sin(u * Math.PI) * e.b * (0.5 + 0.5 * fr.next());
      if (al <= 0.02) continue;
      s.line(x + Math.cos(a) * 0.04, y + Math.sin(a) * 0.04, x, y, e.sz * 0.8, mix(col, core, 0.4), al * 0.6, true, 0.8);
      s.glow(x, y, e.sz * 1.5, core, al * 0.5, 2);
    }
  },
});

import { defineEffect, TAU } from '../../core/index.js';

// 镜头光晕：横向拉丝 + 十字星芒 + 沿对角线排列的鬼影光斑
export default defineEffect({
  id: 'light.flare',
  name: '镜头光晕',
  category: 'light',
  desc: '横向拉丝的镜头光晕，带十字星芒与一串鬼影光斑',
  loop: true,
  fps: 16,
  params: { color: '#6fb6ff', core: '#ffffff', color2: '#ff7ad9', streak: 1, ghosts: 5, pulse: 0.5 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'color2', label: '鬼影色', type: 'color' },
    { key: 'streak', label: '拉丝强度', type: 'range', min: 0, max: 2, step: 0.01 },
    { key: 'ghosts', label: '鬼影数', type: 'range', min: 0, max: 8, step: 1 },
    { key: 'pulse', label: '脉动', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 10, dither: 0.6, bloom: 0.25 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), col2 = c.color('color2');
    const k = 1 - p.pulse * (0.5 - 0.5 * Math.cos(t * TAU));
    const sl = 0.75 + 0.25 * Math.sin(t * TAU);
    s.each((x, y, px, py) => {
      const ax = Math.abs(x), ay = Math.abs(y);
      // 横向拉丝：中间粗、两端细
      const fx = Math.max(0, 1 - ax / 0.98);
      let v = Math.max(0, 1 - ay / (0.02 + 0.075 * fx * fx)) * fx * p.streak * sl;
      v += Math.max(0, 1 - ay / 0.035) * fx * fx * fx * 0.8 * p.streak;
      // 纵向短芒
      const fy = Math.max(0, 1 - ay / 0.55);
      v += Math.max(0, 1 - ax / (0.02 + 0.05 * fy * fy)) * fy * 0.8;
      // 斜向细芒
      const u = Math.abs(x - y) * 0.7071, w = Math.abs(x + y) * 0.7071;
      const fd = Math.max(0, 1 - Math.max(u, w) / 0.36);
      v += (Math.max(0, 1 - u / 0.035) + Math.max(0, 1 - w / 0.035)) * fd * 0.4;
      // 核心
      const d = Math.hypot(x, y);
      const fc = Math.max(0, 1 - d / 0.3);
      const cc = fc * fc;
      v = v * k;
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      if (cc > 0.01) s.addPx(px, py, core[0], core[1], core[2], cc * k);
    });
    const n = Math.round(p.ghosts);
    const rng = c.rngAt(0);
    const ga = rng.range(0.35, 0.8), gd = rng.range(0.17, 0.21); // 鬼影连线的方向与间距（种子决定）
    for (let i = 1; i <= n; i++) {
      const gx = Math.cos(ga) * i * gd, gy = Math.sin(ga) * i * gd;
      const r = 0.06 + 0.035 * ((i * 7) % 3);
      const cc = i % 2 ? col2 : col;
      const a = (0.75 - i * 0.06) * k;
      if (i % 3 === 0) s.ring(gx, gy, r, r * 0.5, cc, a * 1.3, 0.5, true);
      else s.disc(gx, gy, r, cc, a * 0.6, 0.6, true);
      s.disc(-gx, -gy, r * 0.7, cc, a * 0.4, 0.6, true);
    }
  },
});

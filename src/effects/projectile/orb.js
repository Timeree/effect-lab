import { defineEffect, energyRamp, boltPath, spawn, TAU } from '../../core/index.js';

// 能量球：噪声核心 + 光晕 + 向下的彗尾 + 噼啪电火花，居中悬停
export default defineEffect({
  id: 'projectile.orb',
  name: '能量球',
  category: 'projectile',
  desc: '居中悬停的等离子能量球：翻滚噪声核心、光晕与向下的彗尾，伴随噼啪电火花；等离子、火球、虚空三种样式',
  loop: true,
  fps: 9,
  frames: 8,
  params: { color: '#59c8ff', core: '#ffffff', radius: 0.16, tail: 0.8, style: 'plasma' },
  schema: [
    { key: 'color', label: '能量色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['plasma', '等离子'], ['fire', '火球'], ['void', '虚空']] },
    { key: 'radius', label: '球半径', type: 'range', min: 0.08, max: 0.28, step: 0.01 },
    { key: 'tail', label: '彗尾长度', type: 'range', min: 0.2, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 5, (r) => ({ a: r.range(-2.6, 2.6), d: r.range(1.5, 2.4), sway: r.range(0.2, 0.4) }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius * 1.75, T = p.tail * 0.9, P = 4; // 整数周期 → 噪声首尾无缝
    const oy = -(T - R) / 2; // 球心：让球体与彗尾整体居中
    const fire = p.style === 'fire', hole = p.style === 'void';
    s.each((x, y, px, py) => {
      const dy = y - oy, al = dy; // al：球心下方（尾巴方向）
      if (dy < -R * 1.2 || al > T) return;
      const d = Math.hypot(x, dy);
      const n = noise.pfbm2(x * 6 + 7, (dy * 6 + 3 - t * P), P, 3);
      let h = 0;
      // 球体：边缘被噪声轻微侵蚀的圆球，内部是翻滚的噪声纹理
      const f = 1 - d / (R * (0.9 + 0.2 * n));
      if (f > 0) h = Math.sqrt(f) * (0.7 + 0.7 * n) * 1.6;
      if (al > 0 && al < T) {
        // 彗尾：从球体下方收细
        const u = al / T;
        const e = Math.abs(x) / (R * 0.72 * (1 - u) * (0.8 + 0.5 * n) + 1e-4);
        if (e < 1) h = Math.max(h, (1 - e * e) * Math.pow(1 - u, fire ? 0.6 : 1.1) * (0.4 + 0.8 * n));
      }
      if (h > 0.03) s.heatPx(px, py, h);
    });
    s.emit(energyRamp(col, core, hole ? 0.25 : 0.35));
    if (hole) {
      // 虚空：暗核 + 亮边
      s.disc(0, oy, R * 0.62, [0.06, 0.04, 0.12], 1, 0.2, false);
      s.ring(0, oy, R * 0.74, 0.035, core, 0.9, 0.6);
    }
    s.glow(0, oy, R * 2.6, col, 0.5, 2);
    if (!hole) s.glow(0, oy, R * 1.3, core, 0.45, 2);
    // 电火花：每两帧重新随机
    const k = Math.floor(t * 8);
    for (let i = 0; i < c.sparks.length; i++) {
      const sp = c.sparks[i], r = c.rngAt(k * 16 + i);
      const a0 = sp.a + r.range(-0.5, 0.5), a1 = a0 + r.range(-0.6, 0.6), d1 = Math.min(R * sp.d, 0.62);
      const pts = boltPath(r, Math.cos(a0) * R * 0.8, oy + Math.sin(a0) * R * 0.8, Math.cos(a1) * d1, oy + Math.sin(a1) * d1, sp.sway, 3);
      for (let j = 1; j < pts.length; j++) {
        s.line(pts[j - 1][0], pts[j - 1][1], pts[j][0], pts[j][1], 0.075, col, 0.8, true);
        s.line(pts[j - 1][0], pts[j - 1][1], pts[j][0], pts[j][1], 0.05, core, 1, true);
      }
    }
  },
});

import { defineEffect, energyRamp, boltPath, spawn, mix, TAU } from '../../core/index.js';

// GID-008 湮星弹 —— 「能量球」(projectile.orb) 的炫酷增强版：
// 保留"翻滚噪声核心 + 下坠彗尾 + 噼啪电火花"的特征,叠加双层反向
// 旋转的星环、绕行光点、带分支的电弧与沿彗尾洒落的周期余烬
export default defineEffect({
  id: 'projectile.starorb',
  name: '湮星弹',
  category: 'projectile',
  desc: '增强版能量球：双层反向星环、绕行光点、分支电弧与彗尾余烬',
  loop: true,
  fps: 10,
  frames: 12,
  params: { color: '#59c8ff', core: '#ffffff', accent: '#ff5ca8', style: 'plasma', radius: 0.16, tail: 0.8, halo: 1 },
  schema: [
    { key: 'color', label: '能量色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '星环色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['plasma', '等离子'], ['fire', '火球'], ['void', '虚空']] },
    { key: 'radius', label: '球半径', type: 'range', min: 0.08, max: 0.28, step: 0.01 },
    { key: 'tail', label: '彗尾长度', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'halo', label: '星环层数', type: 'int', min: 0, max: 2, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.35 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 7, (r) => ({ a: r.range(-2.6, 2.6), d: r.range(1.5, 2.4), sway: r.range(0.2, 0.4) }));
    c.embers = spawn(c.fork('embers'), 10, (r) => ({ ph: r.range(0, 1), x0: r.range(-0.6, 0.6), sw: r.range(0.5, 1.4), sz: r.range(0.015, 0.035) }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const R = p.radius * 1.75, T = p.tail * 0.9, P = 4; // 整数周期 → 噪声首尾无缝
    const oy = -(T - R) / 2; // 球心：让球体与彗尾整体居中
    const fire = p.style === 'fire', hole = p.style === 'void';
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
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
      // 虚空：暗核 + 亮边 + 三段旋转的星环弧
      s.disc(0, oy, R * 0.62, [0.06, 0.04, 0.12], 1, 0.2, false);
      s.ring(0, oy, R * 0.74, 0.035, core, 0.9, 0.6);
      for (let i = 0; i < 3; i++) {
        const a0 = t * TAU + (i / 3) * TAU;
        s.arc(0, oy, R * 0.95, 0.03, a0, a0 + 1.1, acc, 0.7, 0.5);
      }
    }
    s.glow(0, oy, R * 2.6, col, 0.5, 2);
    s.glow(0, oy, R * 1.3, core, 0.45 * (0.7 + 0.3 * beat), 2);
    // 星环：反向旋转的虚线弧（整数圈 → 无缝）
    const halos = Math.max(0, Math.round(p.halo));
    for (let h = 0; h < halos; h++) {
      const rr = R * (1.55 + 0.4 * h);
      const segs = 6 + h * 2;
      const dir = h % 2 ? -1 : 1;
      for (let i = 0; i < segs; i++) {
        const a0 = dir * t * TAU + (i / segs) * TAU;
        s.arc(0, oy, rr, 0.03, a0, a0 + (TAU / segs) * 0.42, h % 2 ? acc : col, 0.85, 0.5);
        s.arc(0, oy, rr, 0.012, a0, a0 + (TAU / segs) * 0.42, core, 0.7, 0.5);
      }
    }
    // 绕行光点
    for (let i = 0; i < 3; i++) {
      const a = (i % 2 ? -1 : 1) * t * TAU + (i / 3) * TAU;
      const x = Math.cos(a) * R * 1.35, y = oy + Math.sin(a) * R * 1.35;
      s.glint(x, y, 0.06, core, 0.85, a);
      s.glow(x, y, 0.06, i === 0 ? acc : col, 0.5, 2);
    }
    // 彗尾余烬：沿尾巴洒落、两端淡入淡出 → 无缝
    for (let i = 0; i < c.embers.length; i++) {
      const e = c.embers[i];
      const u = (t + e.ph) % 1;
      const yy = oy + R * 0.6 + u * T;
      const xx = Math.sin(u * TAU * e.sw + e.x0 * 9) * R * 0.4 * (0.4 + u);
      const al = Math.sin(u * Math.PI) * 0.7;
      s.glow(xx, yy, e.sz * (1 + u), mix(col, core, 0.4), al, 2);
    }
    // 电火花：每帧重新随机,偶数条带分支（双层描边,避免边缘过亮拉远取景）
    const k = c.frame;
    for (let i = 0; i < c.sparks.length; i++) {
      const sp = c.sparks[i], r = c.rngAt(k * 32 + i);
      const a0 = sp.a + r.range(-0.5, 0.5), a1 = a0 + r.range(-0.6, 0.6), d1 = Math.min(R * sp.d, 0.55);
      const pts = boltPath(r, Math.cos(a0) * R * 0.8, oy + Math.sin(a0) * R * 0.8, Math.cos(a1) * d1, oy + Math.sin(a1) * d1, sp.sway, 3);
      for (let j = 1; j < pts.length; j++) {
        s.line(pts[j - 1][0], pts[j - 1][1], pts[j][0], pts[j][1], 0.075, col, 0.8, true);
        s.line(pts[j - 1][0], pts[j - 1][1], pts[j][0], pts[j][1], 0.05, core, 1, true);
      }
      if (i % 2 === 0) {
        const m = pts[Math.floor(pts.length / 2)];
        const r2 = c.rngAt(k * 32 + i + 100);
        let bx = m[0] + r2.range(-0.16, 0.16), by = m[1] + r2.range(-0.16, 0.16);
        const bd = Math.hypot(bx, by);
        if (bd > 0.58) { bx *= 0.58 / bd; by *= 0.58 / bd; } // 限制分支末端,避免把自动取景拉太远
        const bpts = boltPath(r2, m[0], m[1], bx, by, 0.12, 2);
        for (let j = 1; j < bpts.length; j++) {
          s.line(bpts[j - 1][0], bpts[j - 1][1], bpts[j][0], bpts[j][1], 0.045, acc, 0.6, true);
          s.line(bpts[j - 1][0], bpts[j - 1][1], bpts[j][0], bpts[j][1], 0.028, core, 0.8, true);
        }
      }
    }
  },
});

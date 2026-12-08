import { defineEffect, boltPath, spawn, mix, scale, ramp, clamp, TAU } from '../../core/index.js';

// GID-008 湮星弹 —— 「能量球」(projectile.orb) 的炫酷增强版：
// 保留"翻滚噪声核心 + 下坠彗尾 + 噼啪电火花"的特征,叠加双层反向
// 旋转的星环、绕行光点、带分支的电弧与沿彗尾洒落的周期余烬。
// 新增：湍流域扭曲、逐帧能量闪烁、喷出/绕行粒子与核心周围的扭曲等离子环。

export default defineEffect({
  id: 'projectile.starorb',
  name: '湮星弹',
  category: 'projectile',
  desc: '增强版能量球：湍流翻滚核心、双层反向星环、绕行/喷出粒子、分支电弧与彗尾余烬',
  loop: true,
  fps: 10,
  frames: 12,
  params: { color: '#59c8ff', core: '#ffffff', accent: '#ff5ca8', style: 'plasma', radius: 0.16, tail: 0.8, halo: 1, turb: 0.6, flare: 0.6, debris: 0.7 },
  schema: [
    { key: 'color', label: '能量色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '星环色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['plasma', '等离子'], ['fire', '火球'], ['void', '虚空']] },
    { key: 'radius', label: '球半径', type: 'range', min: 0.08, max: 0.28, step: 0.01 },
    { key: 'tail', label: '彗尾长度', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'halo', label: '星环层数', type: 'int', min: 0, max: 2, step: 1 },
    { key: 'turb', label: '湍流扭曲', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'flare', label: '能量闪烁', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'debris', label: '火花粒子', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.35 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 7, (r) => ({ a: r.range(-2.6, 2.6), d: r.range(1.5, 2.4), sway: r.range(0.2, 0.4) }));
    c.embers = spawn(c.fork('embers'), 16, (r) => ({ ph: r.range(0, 1), x0: r.range(-0.6, 0.6), sw: r.range(0.5, 1.4), sz: r.range(0.015, 0.035) }));
    // 绕球运行的小光点（整数圈 → 无缝）
    c.orbit = spawn(c.fork('orbit'), 6, (r) => ({
      rad: r.range(1.15, 1.5), a: r.angle(), w: r.sign() * r.int(1, 2),
      sz: r.range(0.012, 0.026), b: r.range(0.4, 1),
    }));
    // 从球体向外喷出的能量碎屑
    c.ejecta = spawn(c.fork('ejecta'), 18, (r) => ({
      a: r.angle(), ph: r.range(0, 1), dist: r.range(0.45, 1.0),
      sz: r.range(0.012, 0.03), b: r.range(0.35, 1), sw: r.range(-1, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const R0 = p.radius * 1.75, T = p.tail * 0.9, P = 4; // 整数周期 → 噪声首尾无缝
    const turb = clamp(p.turb), flare = clamp(p.flare), debris = clamp(p.debris);
    const breath = 1 + 0.045 * Math.sin(TAU * 2 * t); // 尺度呼吸
    const R = R0 * breath;
    const oy = -(T - R0) / 2; // 球心：让球体与彗尾整体居中
    const fire = p.style === 'fire', hole = p.style === 'void';
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);

    // 逐帧独立随机：能量闪烁 / 星环抖动 / 电火花强度
    const fr = c.rngAt(c.frame * 67 + 9);
    const pr = c.rngAt(c.frame * 157 + 3);
    const jp = 1 - flare * 0.5 + flare * fr.next(); // 0.5..1.5
    const jp2 = 0.55 + 0.65 * fr.next();

    s.each((x, y, px, py) => {
      const dy = y - oy, al = dy; // al：球心下方（尾巴方向）
      if (dy < -R * 1.25 || al > T * 1.05) return;
      // 噪声湍流：低频域扭曲 + 高频细节
      const n1 = noise.pfbm2(x * 6 + 7, dy * 6 + 3 - t * P, P, 3);
      const n2 = noise.pfbm2(x * 13 + 2, dy * 13 - t * (P * 2) + 5, P * 2, 2);
      const wx = x + (n2 - 0.5) * 0.07 * turb;
      const wy = dy + (n1 - 0.5) * 0.07 * turb;
      const d = Math.hypot(wx, wy);
      const a = Math.atan2(wy, wx);
      // 球体：边缘被湍流侵蚀的圆球，内部是翻涌的等离子纹理
      const rimN = n1 * 0.65 + n2 * 0.35;
      const f = 1 - d / (R * (0.86 + 0.26 * rimN));
      let h = 0;
      if (f > 0) {
        const swirl = 0.5 + 0.5 * Math.sin(a * 5 + Math.log(d + 0.06) * 7 - t * TAU * 2 + n2 * 9);
        h = Math.sqrt(f) * (0.5 + 0.5 * rimN + 0.5 * swirl * turb) * 0.92;
      }
      if (al > 0 && al < T) {
        // 彗尾：从球体下方收细，边缘被湍流打散
        const u = al / T;
        const nt = noise.pfbm2(x * 7 + 3, al * 7 - t * P + 5, P, 2);
        const e = Math.abs(wx + (nt - 0.5) * 0.09 * turb) / (R * 0.7 * (1 - u) * (0.68 + 0.6 * nt) + 1e-4);
        if (e < 1) h = Math.max(h, (1 - e * e) * Math.pow(1 - u, fire ? 0.55 : 1.05) * (0.32 + 0.82 * nt));
      }
      if (h > 0.03) s.heatPx(px, py, h);
    });
    // 自定义色带：中段保持能量色，只有最热的核心才逼近亮芯色，避免糊成白块
    const burn = ramp([
      [0, scale(col, hole ? 0.2 : 0.26), 0],
      [0.3, col, 0.7],
      [0.7, mix(col, core, 0.5), 1],
      [1, mix(core, col, 0.2), 1],
    ]);
    s.emit(burn, false, 0.7 + 0.05 * jp);
    if (hole) {
      // 虚空：暗核 + 亮边 + 三段旋转的星环弧
      s.disc(0, oy, R * 0.6, [0.06, 0.04, 0.12], 1, 0.2, false);
      s.ring(0, oy, R * 0.74, 0.035, core, 0.8 * jp2 + 0.2, 0.6);
      for (let i = 0; i < 3; i++) {
        const a0 = t * TAU + (i / 3) * TAU;
        s.arc(0, oy, R * 0.95, 0.03, a0, a0 + 1.1, acc, 0.6 * jp2 + 0.15, 0.5);
      }
    }
    s.glow(0, oy, R * 2.4, col, (hole ? 0.24 : 0.34) * jp, 2);
    s.glow(0, oy, R * 1.25, core, 0.18 * jp * (0.7 + 0.3 * beat), 2.2);

    // 核心周围的扭曲等离子环（分段弧 + 逐帧抖动，边缘翻涌）
    const fsegs = 20;
    for (let i = 0; i < fsegs; i++) {
      const a0 = t * TAU + (i / fsegs) * TAU;
      const rr = R * (1.0 + 0.04 * Math.sin(i * 1.6 - t * TAU * 2) + 0.02 * (pr.next() - 0.5) * turb);
      s.arc(0, oy, rr, 0.01, a0, a0 + (TAU / fsegs) * 0.8, mix(col, core, 0.4), 0.2 * jp2, 0.7);
    }

    // 星环：反向旋转的虚线弧（整数圈 → 无缝），半径带轻微扭曲
    const halos = Math.max(0, Math.round(p.halo));
    for (let h = 0; h < halos; h++) {
      const rr0 = R * (1.45 + 0.42 * h);
      const segs = 6 + h * 2;
      const dir = h % 2 ? -1 : 1;
      for (let i = 0; i < segs; i++) {
        const a0 = dir * t * TAU + (i / segs) * TAU;
        const wob = 0.009 * Math.sin(i * 2.1 + t * TAU * 2 + h * 1.7) + (pr.next() - 0.5) * 0.012 * flare;
        const rr = rr0 + wob;
        s.arc(0, oy, rr, 0.03, a0, a0 + (TAU / segs) * 0.42, h % 2 ? acc : col, 0.72 * jp2, 0.5);
        s.arc(0, oy, rr, 0.012, a0, a0 + (TAU / segs) * 0.42, core, 0.62 * jp2, 0.5);
      }
    }
    // 贴球的细反向内环，增加多层感
    if (halos > 0) {
      const iseg = 16;
      for (let i = 0; i < iseg; i++) {
        const a0 = -t * TAU + (i / iseg) * TAU;
        const rr = R * 1.02 + 0.008 * Math.sin(i * 1.7 + t * TAU * 2) + (pr.next() - 0.5) * 0.006;
        s.arc(0, oy, rr, 0.012, a0, a0 + (TAU / iseg) * 0.7, acc, 0.42 * jp2, 0.6);
      }
    }
    // 绕行光点
    for (let i = 0; i < 3; i++) {
      const a = (i % 2 ? -1 : 1) * t * TAU + (i / 3) * TAU;
      const x = Math.cos(a) * R * 1.35, y = oy + Math.sin(a) * R * 1.35;
      s.glint(x, y, 0.06, core, 0.75 * (0.6 + 0.5 * jp2), a);
      s.glow(x, y, 0.06, i === 0 ? acc : col, 0.42 * jp2, 2);
    }
    for (const o of c.orbit) {
      const a = o.a + t * TAU * o.w;
      const rr = R * o.rad;
      const x = Math.cos(a) * rr, y = oy + Math.sin(a) * rr;
      const al = o.b * (0.5 + 0.6 * fr.next());
      const a2 = a - Math.sign(o.w) * 0.28;
      s.line(x, y, Math.cos(a2) * rr, oy + Math.sin(a2) * rr, o.sz * 0.8, mix(col, acc, 0.5), al * 0.6, true, 0.7);
      s.glint(x, y, o.sz, core, al, a);
    }
    // 喷出的能量碎屑：向外飞散并淡出，两端不可见 → 无缝
    const nEj = Math.round(c.ejecta.length * debris);
    for (let i = 0; i < nEj; i++) {
      const e = c.ejecta[i];
      const u = (e.ph + t * 2) % 1;
      const rr = R * (1.06 + u * e.dist);
      const a = e.a + e.sw * u + Math.sin(u * TAU * 2 + e.ph * TAU) * 0.18;
      const u2 = Math.max(0, u - 0.04);
      const rr2 = R * (1.06 + u2 * e.dist);
      const a2 = e.a + e.sw * u2 + Math.sin(u2 * TAU * 2 + e.ph * TAU) * 0.18;
      const al = Math.sin(Math.PI * u) * e.b * (0.5 + 0.6 * fr.next());
      s.line(Math.cos(a) * rr, oy + Math.sin(a) * rr, Math.cos(a2) * rr2, oy + Math.sin(a2) * rr2, e.sz * 0.9, mix(col, acc, 0.35), al * 0.7, true, 0.8);
      s.glow(Math.cos(a) * rr, oy + Math.sin(a) * rr, e.sz * 1.5, mix(col, core, 0.3), al * 0.45, 2);
    }
    // 彗尾余烬：沿尾巴洒落、两端淡入淡出 → 无缝
    const nEm = Math.round(c.embers.length * (0.4 + 0.6 * debris));
    for (let i = 0; i < nEm; i++) {
      const e = c.embers[i];
      const u = (t + e.ph) % 1;
      const yy = oy + R * 0.6 + u * T;
      const xx = Math.sin(u * TAU * e.sw + e.x0 * 9) * R * 0.4 * (0.4 + u);
      const al = Math.sin(u * Math.PI) * (0.35 + 0.45 * fr.next());
      s.glow(xx, yy, e.sz * (1 + u), mix(col, core, 0.4), al, 2);
    }
    // 电火花：每帧重新随机,偶数条带分支（双层描边,避免边缘过亮拉远取景）
    const k = c.frame;
    for (let i = 0; i < c.sparks.length; i++) {
      const sp = c.sparks[i], r = c.rngAt(k * 32 + i);
      const a0 = sp.a + r.range(-0.5, 0.5), a1 = a0 + r.range(-0.6, 0.6), d1 = Math.min(R * sp.d, 0.55);
      const pts = boltPath(r, Math.cos(a0) * R * 0.8, oy + Math.sin(a0) * R * 0.8, Math.cos(a1) * d1, oy + Math.sin(a1) * d1, sp.sway, 3);
      for (let j = 1; j < pts.length; j++) {
        s.line(pts[j - 1][0], pts[j - 1][1], pts[j][0], pts[j][1], 0.06, col, 0.7 * jp, true);
        s.line(pts[j - 1][0], pts[j - 1][1], pts[j][0], pts[j][1], 0.04, core, 0.9 * jp, true);
      }
      if (i % 2 === 0) {
        const m = pts[Math.floor(pts.length / 2)];
        const r2 = c.rngAt(k * 32 + i + 100);
        let bx = m[0] + r2.range(-0.16, 0.16), by = m[1] + r2.range(-0.16, 0.16);
        const bd = Math.hypot(bx, by);
        if (bd > 0.58) { bx *= 0.58 / bd; by *= 0.58 / bd; } // 限制分支末端,避免把自动取景拉太远
        const bpts = boltPath(r2, m[0], m[1], bx, by, 0.12, 2);
        for (let j = 1; j < bpts.length; j++) {
          s.line(bpts[j - 1][0], bpts[j - 1][1], bpts[j][0], bpts[j][1], 0.04, acc, 0.55 * jp, true);
          s.line(bpts[j - 1][0], bpts[j - 1][1], bpts[j][0], bpts[j][1], 0.026, core, 0.75 * jp, true);
        }
      }
    }
  },
});

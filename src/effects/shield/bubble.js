import { defineEffect, TAU, mod, smoothstep, spawn, sdNgon, hash1, boltPath, drawBolt, clamp } from '../../core/index.js';

// 能量罩：菲涅尔边缘 + 淡淡的内部填充 + 旋转的高光弧 + 罩内漂浮的能量微粒。
// 叠加：逐帧边缘爆闪、沿角度的湍流起伏、表面流动薄膜、沿罩面游走的微粒与电弧。
export default defineEffect({
  id: 'shield.bubble',
  name: '能量罩',
  category: 'shield',
  desc: '菲涅尔边缘的能量罩，带旋转高光弧、湍流起伏、逐帧边缘爆闪与罩面流动的微粒电弧',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#5cc8ff', core: '#ffffff', radius: 0.8, sweep: 0.6, motes: 12, style: 'bubble', turb: 0.6, sparks: 2 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['bubble', '气泡'], ['faceted', '多面体'], ['double', '双层']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.9, step: 0.01 },
    { key: 'sweep', label: '高光弧长', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'motes', label: '微粒数', type: 'range', min: 0, max: 30, step: 1 },
    { key: 'turb', label: '湍流强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'sparks', label: '边缘电弧', type: 'int', min: 0, max: 4, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.motes = spawn(c.fork('motes'), clamp(Math.round(c.p.motes), 0, 30), (r) => ({
      a: r.angle(), rr: Math.sqrt(r.next()) * 0.8, turns: r.pick([1, -1]), size: r.range(0.05, 0.09), ph: r.next(),
    }));
    // 沿罩面游走的微观粒子
    c.surf = spawn(c.fork('surf'), 18, (r) => ({
      a: r.angle(), spin: r.pick([1, -1]) * r.int(1, 2), ph: r.next(),
      size: r.range(0.012, 0.03), off: r.range(0.04, 0.14),
    }));
    // 电弧的锚点角度（逐帧再加抖动）
    c.arcs = spawn(c.fork('arcs'), 8, (r) => ({ a: r.angle(), len: r.range(0.1, 0.24) }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, faceted = p.style === 'faceted', dbl = p.style === 'double';
    const turb = clamp(p.turb, 0, 1.5), P = 3;
    const fr = c.rngAt(c.frame);
    const gl = 0.86 + 0.28 * fr.next(); // 整帧明暗抖动
    const rot = (t * TAU) / 8; // 多面体一个循环转过一个面 → 无缝
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const seg = TAU / 8, ap = R * Math.cos(seg / 2);
    s.eachIn(0, 0, R * 1.1 + 0.04, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      const a = Math.atan2(y, x);
      let dn = d / R, edge = 0, facet = 0; // dn：归一化半径（1 = 罩面）
      if (faceted) {
        const lx = x * ca + y * sa, ly = -x * sa + y * ca;
        const ang = Math.atan2(ly, lx);
        dn = 1 + sdNgon(lx, ly, 8, R) / ap;
        const fa = mod(ang, seg);
        edge = 1 - smoothstep(0, 0.045, Math.min(fa, seg - fa) * d); // 面与面之间的棱线
        facet = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.cos(Math.floor(ang / seg) * seg + seg / 2 - 2.2), 1.5);
      }
      // 湍流：罩面半径随角度的整数谐波起伏 + 时间流动（无缝），边缘轻微蠕动
      const wob = turb * (0.012 * Math.sin(a * 5 - t * TAU) + 0.008 * Math.sin(a * 9 + t * TAU * 2));
      dn += faceted ? wob * 0.7 : wob;
      if (dn >= 1) return;
      const rim = smoothstep(0.9, 1, dn);
      // 表面薄膜：可平铺噪声沿 y 流动，产生能量流纹
      const nf = noise.pfbm2(x * 7 + 2.1, y * 7 - t * P, P, 2) - 0.5;
      let v = Math.pow(dn, 4) * 0.9 + rim * 1.25 + 0.1 + edge * 0.5 + facet * 0.28;
      let h = rim * 0.85;
      v += nf * 0.7 * turb * (0.35 + 0.65 * Math.pow(dn, 3));
      h += Math.max(0, nf) * 0.18 * turb;
      if (dbl) {
        const d2 = dn / 0.6; // 内层罩
        if (d2 < 1) {
          const r2 = smoothstep(0.88, 1, d2);
          v += Math.pow(d2, 5) * 0.7 + r2 * 0.8;
          h += r2 * 0.4;
        }
      }
      v *= gl;
      h *= gl;
      // 边缘逐帧爆闪：每帧随机挑少量像素点亮
      if (rim > 0.22) {
        const g = hash1((px * 73856093) ^ (py * 19349641), (c.frame * 17 + c.noise.seed) | 0);
        if (g > 0.88) { const st = (g - 0.88) * 9; v += st * 0.8; h += st; }
      }
      // 高频细涟漪层
      const rw = 0.5 + 0.5 * Math.sin(d * 54 - t * TAU * 2 + a * 3);
      v += rw * 0.04 * rim;
      s.addPx(px, py, col[0], col[1], col[2], Math.min(1.3, v));
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
    // 湍流边缘上的亮线：让圆形轮廓在起伏中依然清晰
    let rpx = 0, rpy = 0;
    for (let i = 0; i <= 72; i++) {
      const a = (i / 72) * TAU;
      const rr = R * (1 + turb * (0.012 * Math.sin(a * 5 - t * TAU) + 0.008 * Math.sin(a * 9 + t * TAU * 2)));
      const xx = Math.cos(a) * rr, yy = Math.sin(a) * rr;
      if (i > 0) {
        s.line(rpx, rpy, xx, yy, 0.018, col, 0.55 * gl, true, 0, 0.6);
        s.line(rpx, rpy, xx, yy, 0.008, core, 0.45 * gl, true, 0, 0.6);
      }
      rpx = xx; rpy = yy;
    }
    // 旋转的高光弧：一圈两个，转半圈即无缝
    const span = p.sweep * 1.4, a0 = t * Math.PI;
    if (span > 0.02) {
      for (let i = 0; i < 2; i++) {
        const b = a0 + i * Math.PI;
        s.arc(0, 0, R * 0.8, 0.11, b - 0.12, b + span * 0.7, col, 0.5 * gl, 1, true);
        s.arc(0, 0, R * 0.8, 0.045, b, b + span, core, 0.85 * gl, 0.6, true);
        if (dbl) s.arc(0, 0, R * 0.45, 0.04, -a0 * 2 + i * Math.PI, -a0 * 2 + i * Math.PI + span, core, 0.7 * gl, 0.6, true);
      }
    }
    // 罩面微粒：贴着球面绕行、逐帧闪烁
    for (const m of c.surf) {
      const a = m.a + m.spin * t * TAU; // 整数圈 → 无缝
      const rr = R * (0.82 + m.off * Math.sin(a * 3 + (t + m.ph) * TAU));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const tw = 0.5 + 0.5 * Math.sin((t + m.ph) * TAU * 2);
      const f = hash1((m.ph * 4096) | 0, (c.frame * 23 + c.noise.seed) | 0);
      const flash = f > 0.87 ? (f - 0.87) * 5 : 0;
      s.glow(x, y, m.size * (1.1 + 0.6 * tw), col, (0.1 + 0.16 * tw + 0.22 * flash) * gl, 2);
      s.glint(x, y, m.size * (1.0 + 0.5 * tw), core, (0.18 + 0.3 * tw + 0.35 * flash) * gl, a);
    }
    // 罩内漂浮的能量微粒
    for (const m of c.motes) {
      const a = m.a + m.turns * t * TAU; // 整数圈 → 无缝
      const r = m.rr * R * (1 + 0.1 * Math.sin((t + m.ph) * TAU));
      const tw = 0.5 + 0.5 * Math.sin((t + m.ph) * TAU);
      const f = hash1((m.ph * 4096) | 0, (c.frame * 37 + c.noise.seed) | 0);
      const flash = f > 0.88 ? (f - 0.88) * 6 : 0;
      s.glint(Math.cos(a) * r, Math.sin(a) * r, m.size * (0.4 + 0.45 * tw), core, (0.25 + 0.45 * tw + 0.35 * flash) * gl, a);
    }
    // 边缘电弧：每帧重新随机，沿罩沿劈啪跳动
    const ns = clamp(Math.round(p.sparks), 0, 4);
    for (let i = 0; i < ns; i++) {
      const base = c.arcs[i % c.arcs.length];
      const r = c.rngAt(c.frame * 211 + i * 733 + 5);
      const a0 = base.a + r.range(-0.25, 0.25);
      const a1 = a0 + base.len * r.range(0.7, 1.3) * r.sign();
      const rr0 = R * r.range(0.98, 1.03), rr1 = R * r.range(0.9, 1.0);
      drawBolt(s, boltPath(r, Math.cos(a0) * rr0, Math.sin(a0) * rr0, Math.cos(a1) * rr1, Math.sin(a1) * rr1, 0.15, 3), 0.026, col, core, 0.45 + 0.4 * gl);
    }
  },
});

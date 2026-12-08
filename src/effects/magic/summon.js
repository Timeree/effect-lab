import { defineEffect, TAU, polar, clamp, ease, pulse, smoothstep, spawn } from '../../core/index.js';

// 召唤阵：地面法阵淡入并旋转、光柱升起、粒子螺旋上升、结尾闪光
// 增强：环上符文刻度逐帧明灭、反向内环、光柱流光、地面火星与结尾放射光芒。
export default defineEffect({
  id: 'magic.summon',
  name: '召唤阵',
  category: 'magic',
  desc: '地面法阵淡入旋转，光柱升起，粒子螺旋上升，结尾闪光',
  fps: 14,
  frames: 22,
  params: { color: '#b06bff', core: '#ffffff', radius: 0.62, pillar: 1, particles: 14, runes: 12 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'radius', label: '法阵半径', type: 'range', min: 0.3, max: 0.85, step: 0.01 },
    { key: 'pillar', label: '光柱强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'particles', label: '粒子数', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'runes', label: '符文刻度', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.pts = spawn(c.fork('pts'), Math.round(c.p.particles), (r) => ({
      delay: r.range(0.12, 0.5), life: r.range(0.3, 0.45), a: r.angle(), turns: r.range(0.8, 1.6) * r.sign(),
      rr: r.range(0.35, 1), size: r.range(0.06, 0.1),
    }));
    // 法阵边缘溅起的细小火星：后段持续补充画面
    c.sparks = spawn(c.fork('sparks'), 26, (r) => ({
      a: r.angle(), rr: r.range(0.45, 1.05), delay: r.range(0.1, 0.72), life: r.range(0.2, 0.34),
      size: r.range(0.028, 0.058), rise: r.range(0.7, 1.35), turns: r.range(0.15, 0.5) * r.sign(),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, cy = 0.36, sq = 0.42; // 法阵中心与纵向压扁（伪 3D 俯视）
    const a = (0.25 + 0.75 * smoothstep(0, 0.25, t)) * (1 - smoothstep(0.88, 1, t));
    if (a <= 0.004) return; // 末帧完全消散
    const rot = ease.outCubic(t) * TAU * 0.75;
    const fr = c.rngAt(c.frame * 37 + 5);
    // 地面法阵：椭圆环 + 旋转的六芒星
    const line = (pts, w, color, al) => {
      for (let i = 0; i < pts.length; i++) {
        const A = pts[i], B = pts[(i + 1) % pts.length];
        s.line(A[0], cy + A[1] * sq, B[0], cy + B[1] * sq, w, color, al, true);
      }
    };
    const circ = (r, n = 24) => Array.from({ length: n }, (_, i) => polar((i / n) * TAU, r));
    const tri = (r, a0) => Array.from({ length: 3 }, (_, i) => polar(a0 + (i / 3) * TAU, r));
    // 地面光池：中心更亮、边缘柔和
    s.glow(0, cy, R * 1.2, col, 0.32 * a, 1.5);
    s.glow(0, cy, R * 0.62, core, 0.13 * a, 1.8);
    line(circ(R), 0.055, col, a);
    line(circ(R * 0.8), 0.04, col, a * 0.8);
    line(tri(R * 0.8, rot), 0.045, col, a);
    line(tri(R * 0.8, rot + Math.PI / 3), 0.045, col, a);
    // 内层反向虚线环：缓慢反向旋转
    for (let i = 0; i < 10; i++) {
      const a0 = -rot * 0.8 + (i / 10) * TAU;
      s.arc(0, cy, R * 0.58, 0.02, a0, a0 + 0.42, col, 0.34 * a * (0.5 + 0.5 * fr.next()), 0.5);
    }
    // 环上符文刻度：短径向笔画，逐帧明灭
    const nRune = clamp(Math.round(p.runes), 0, 24);
    for (let i = 0; i < nRune; i++) {
      const ang = rot * 0.9 + (i / nRune) * TAU;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const rr = R * 0.9;
      const fl = 0.35 + 0.75 * fr.next();
      const x0 = ca * rr * 0.94, y0 = cy + sa * rr * 0.94 * sq;
      const x1 = ca * rr * 1.04, y1 = cy + sa * rr * 1.04 * sq;
      s.line(x0, y0, x1, y1, 0.028, col, a * fl, true);
      if (i % 3 === 0) {
        const tx = -sa * 0.04, ty = ca * 0.04 * sq;
        s.line(x1 - tx, y1 - ty, x1 + tx, y1 + ty, 0.018, core, a * fl * 0.8, true);
      }
    }
    // 入场扩散环
    const u0 = clamp(t / 0.32);
    if (u0 > 0 && u0 < 1) line(circ(R * (0.35 + 0.85 * ease.outCubic(u0))), 0.03, core, (1 - u0) * (1 - u0) * a * 0.55);
    // 光柱：自下而上生长
    const H = 1.2 * smoothstep(0.15, 0.6, t), w = R * 0.5;
    if (H > 0.03 && p.pillar > 0) {
      s.eachIn(0, cy - H / 2, Math.max(H / 2, w) + 0.05, (x, y, px, py) => {
        if (y > cy || y < cy - H) return;
        const u = (cy - y) / H; // 0 底部 → 1 顶部
        const f = Math.max(0, 1 - Math.abs(x) / w) * (1 - smoothstep(0.7, 1, u)); // 顶部收尖
        const n = noise.fbm2(x * 5 + 3, y * 3 - t * 9, 2);
        const v = Math.pow(f, 1.4) * (1 - 0.5 * u) * (0.55 + 0.7 * n) * p.pillar * a;
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
        const k = Math.pow(f, 4) * (1 - 0.55 * u) * p.pillar * a;
        if (k > 0.02) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, k));
      });
      // 光柱内的流光丝：细长、随噪声摆动
      for (let k = -2; k <= 2; k++) {
        const xb = k * w * 0.34;
        for (let j = 0; j < 4; j++) {
          const u0s = j / 4, u1s = (j + 1) / 4;
          const x0 = xb * (1 - u0s) + Math.sin(u0s * 5 + t * 7 + k) * 0.03;
          const x1 = xb * (1 - u1s) + Math.sin(u1s * 5 + t * 7 + k) * 0.03;
          s.line(x0, cy - H * u0s, x1, cy - H * u1s, 0.014, core, a * 0.7 * (1 - u0s), true, 0.6);
        }
      }
      s.line(0, cy, 0, cy - H * 0.96, 0.05, core, a * 0.5, true, 0.5);
    }
    // 粒子：绕光柱螺旋上升（近大远小）
    for (const pt of c.pts) {
      const age = (t - pt.delay) / pt.life;
      if (!(age >= 0 && age < 1)) continue;
      const ang = pt.a + age * pt.turns * TAU, r = R * pt.rr * (1 - 0.6 * age);
      const x = Math.cos(ang) * r, y = cy + Math.sin(ang) * r * sq - age * 1.15;
      const al = Math.sin(age * Math.PI) * (1 - smoothstep(0.88, 1, t)) * (0.65 + 0.35 * Math.sin(ang));
      if (al <= 0.02) continue;
      const xp = Math.cos(ang - 0.14) * (r + 0.03), yp = cy + Math.sin(ang - 0.14) * (r + 0.03) * sq - (age - 0.03) * 1.15;
      s.line(xp, yp, x, y, pt.size * 0.45, col, al * 0.45, true, 0.7);
      s.glow(x, y, pt.size * 1.8, col, al * 0.7, 2);
      s.glint(x, y, pt.size, core, al);
    }
    // 法阵边缘火星：细小、快速、带上升拖尾
    for (const sp of c.sparks) {
      const age = (t - sp.delay) / sp.life;
      if (!(age >= 0 && age < 1)) continue;
      const ang = sp.a + age * sp.turns * TAU;
      const r = R * sp.rr * (1 + 0.05 * age);
      const x = Math.cos(ang) * r, y = cy + Math.sin(ang) * r * sq - age * sp.rise;
      const al = Math.sin(age * Math.PI) * (1 - smoothstep(0.88, 1, t)) * 0.8;
      if (al <= 0.02) continue;
      s.line(x, y + 0.09, x, y, sp.size * 0.4, col, al * 0.4, true, 0.8);
      s.glow(x, y, sp.size, col, al * 0.6, 2);
      if (sp.size > 0.045) s.glint(x, y, sp.size * 0.9, core, al * 0.75, ang);
    }
    // 结尾闪光 + 放射光芒
    const fl = pulse(t, 0.66, 0.76, 0.8, 0.94);
    if (fl > 0) {
      const rr = R * (0.9 + 0.35 * smoothstep(0.66, 0.94, t));
      s.glow(0, cy - 0.3, 0.8, col, fl * 0.9, 1.6);
      s.glow(0, cy - 0.3, 0.4, core, fl * 1.2, 2);
      s.glint(0, cy - 0.3, 0.55, core, fl);
      line(circ(rr), 0.05, core, fl);
      for (let i = 0; i < 10; i++) {
        const ang = (i / 10) * TAU + 0.2;
        const r1 = 0.22 + 0.5 * fl, r2 = 0.3 + 0.62 * fl;
        s.line(Math.cos(ang) * r1, cy - 0.3 + Math.sin(ang) * r1, Math.cos(ang) * r2, cy - 0.3 + Math.sin(ang) * r2, 0.026, i % 2 ? col : core, fl * 0.6, true, 0.85);
      }
    }
  },
});

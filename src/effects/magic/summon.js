import { defineEffect, TAU, polar, smoothstep, ease, pulse, spawn } from '../../core/index.js';

// 召唤阵：地面法阵淡入并旋转、光柱升起、粒子螺旋上升、结尾闪光
export default defineEffect({
  id: 'magic.summon',
  name: '召唤阵',
  category: 'magic',
  desc: '地面法阵淡入旋转，光柱升起，粒子螺旋上升，结尾闪光',
  fps: 14,
  frames: 22,
  params: { color: '#b06bff', core: '#ffffff', radius: 0.62, pillar: 1, particles: 14 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'radius', label: '法阵半径', type: 'range', min: 0.3, max: 0.85, step: 0.01 },
    { key: 'pillar', label: '光柱强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'particles', label: '粒子数', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.pts = spawn(c.fork('pts'), Math.round(c.p.particles), (r) => ({
      delay: r.range(0.12, 0.5), life: r.range(0.3, 0.45), a: r.angle(), turns: r.range(0.8, 1.6) * r.sign(),
      rr: r.range(0.35, 1), size: r.range(0.06, 0.1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, cy = 0.36, sq = 0.42; // 法阵中心与纵向压扁（伪 3D 俯视）
    const a = (0.25 + 0.75 * smoothstep(0, 0.25, t)) * (1 - smoothstep(0.88, 1, t));
    if (a <= 0.004) return; // 末帧完全消散
    const rot = ease.outCubic(t) * TAU * 0.75;
    // 地面法阵：椭圆环 + 旋转的六芒星
    const line = (pts, w, color, al) => {
      for (let i = 0; i < pts.length; i++) {
        const A = pts[i], B = pts[(i + 1) % pts.length];
        s.line(A[0], cy + A[1] * sq, B[0], cy + B[1] * sq, w, color, al, true);
      }
    };
    const circ = (r, n = 24) => Array.from({ length: n }, (_, i) => polar((i / n) * TAU, r));
    const tri = (r, a0) => Array.from({ length: 3 }, (_, i) => polar(a0 + (i / 3) * TAU, r));
    s.glow(0, cy, R * 1.1, col, 0.35 * a, 1.5);
    line(circ(R), 0.055, col, a);
    line(circ(R * 0.8), 0.04, col, a * 0.8);
    line(tri(R * 0.8, rot), 0.045, col, a);
    line(tri(R * 0.8, rot + Math.PI / 3), 0.045, col, a);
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
    }
    // 粒子：绕光柱螺旋上升（近大远小）
    for (const pt of c.pts) {
      const age = (t - pt.delay) / pt.life;
      if (!(age >= 0 && age < 1)) continue;
      const ang = pt.a + age * pt.turns * TAU, r = R * pt.rr * (1 - 0.6 * age);
      const x = Math.cos(ang) * r, y = cy + Math.sin(ang) * r * sq - age * 1.15;
      const al = Math.sin(age * Math.PI) * (1 - smoothstep(0.88, 1, t)) * (0.65 + 0.35 * Math.sin(ang));
      if (al <= 0.02) continue;
      s.glow(x, y, pt.size * 1.8, col, al * 0.7, 2);
      s.glint(x, y, pt.size, core, al);
    }
    // 结尾闪光
    const fl = pulse(t, 0.66, 0.76, 0.8, 0.94);
    if (fl > 0) {
      const rr = R * (0.9 + 0.35 * smoothstep(0.66, 0.94, t));
      s.glow(0, cy - 0.3, 0.8, col, fl * 0.9, 1.6);
      s.glow(0, cy - 0.3, 0.4, core, fl * 1.2, 2);
      s.glint(0, cy - 0.3, 0.55, core, fl);
      line(circ(rr), 0.05, core, fl);
    }
  },
});

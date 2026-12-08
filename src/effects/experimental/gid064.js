import { defineEffect, TAU, fract, clamp, pulse, spawn } from '../../core/index.js';

// GID-064 隐身：半透明轮廓 + 扫描光带 + 断续的轮廓闪光
export default defineEffect({
  id: 'exp.064',
  name: 'GID-064 隐身',
  category: 'experimental',
  desc: '身体只剩半透明的冷光轮廓，扫描带上下流动，并周期性地断续闪出亮边',
  loop: true,
  fps: 16,
  frames: 18,
  params: { color: '#3fe8f2', core: '#ffffff', radius: 0.5, flicker: 3, glints: 6 },
  schema: [
    { key: 'color', label: '隐身色', type: 'color' },
    { key: 'core', label: '闪光色', type: 'color' },
    { key: 'radius', label: '体型', type: 'range', min: 0.3, max: 0.75, step: 0.01 },
    { key: 'flicker', label: '闪烁次数', type: 'int', min: 1, max: 6, step: 1 },
    { key: 'glints', label: '边缘亮点', type: 'int', min: 0, max: 14, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.spots = spawn(c.fork('spots'), Math.round(c.p.glints), (r) => ({
      a: r.angle(), rr: r.range(0.88, 1.04), ph: r.next(),
      size: r.range(0.06, 0.12), tw: r.next(),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = clamp(p.radius, 0.25, 0.8);
    const n = Math.max(1, Math.round(p.flicker));
    const phase = c.rngAt(17).next();
    const bp = fract(t * n + phase);
    // 断续闪光：每个小周期亮一下
    const flash = pulse(bp, 0, 0.025, 0.1, 0.2);
    const breath = 0.6 + 0.4 * Math.sin(t * TAU);
    // 半透明身体轮廓：椭圆截面 + 流动扫描条纹 + 边缘亮边
    s.eachIn(0, 0, R * 1.5, (x, y, px, py) => {
      const ex = x / (R * 0.6), ey = y / (R * 1.3);
      const d = Math.hypot(ex, ey);
      if (d >= 1) return;
      const inner = Math.pow(1 - d, 1.1);
      const rim = Math.max(0, 1 - Math.abs(d - 0.92) / 0.09);
      const scan = Math.pow(0.5 + 0.5 * Math.sin(y * 11 - t * TAU * 3), 5);
      const nz = noise.pfbm2(x * 4 + 9, y * 2.5 - t * 4, 4, 2);
      let v = (inner * 0.2 + rim * 0.45 + scan * inner * 0.22) * (0.6 + 0.4 * breath) * (0.65 + 0.55 * nz);
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      if (flash > 0.01) {
        const f = (rim * 1.1 + inner * 0.4) * flash;
        if (f > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, f));
      }
    });
    // 横向扫描光带：每循环自下而上扫过一次，首尾淡出
    const su = fract(t + phase);
    const sy = 0.8 - su * 1.6;
    const sa = Math.sin(su * Math.PI) * 0.8;
    if (sa > 0.01) {
      const hw = Math.sqrt(Math.max(0, 1 - Math.pow((sy / (R * 1.3)), 2))) * R * 0.6;
      s.line(-hw, sy, hw, sy, 0.04, col, sa, true, 0, 0.9);
      s.line(-hw * 0.8, sy, hw * 0.8, sy, 0.016, core, sa * 0.8, true, 0, 0.9);
    }
    // 边缘亮点：各自按相位断续闪烁
    for (const sp of c.spots) {
      const a = sp.a + t * TAU; // 绕身体转一圈
      const x = Math.cos(a) * R * 0.62, y = Math.sin(a) * R * 1.28;
      const u = fract(t * n + sp.ph);
      const on = pulse(u, 0, 0.04, 0.12, 0.24);
      if (on <= 0.01) continue;
      const tw = 0.6 + 0.4 * Math.sin((t + sp.tw) * TAU * 2);
      s.glint(x, y, sp.size * (0.8 + 0.4 * tw), core, on * tw, a, 0.14);
      s.glow(x, y, sp.size * 1.8, col, on * tw * 0.65, 1.7);
    }
  },
});

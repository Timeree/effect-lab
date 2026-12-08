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
  params: { color: '#3fe8f2', core: '#ffffff', radius: 0.5, flicker: 3, glints: 6, motes: 8 },
  schema: [
    { key: 'color', label: '隐身色', type: 'color' },
    { key: 'core', label: '闪光色', type: 'color' },
    { key: 'radius', label: '体型', type: 'range', min: 0.3, max: 0.75, step: 0.01 },
    { key: 'flicker', label: '闪烁次数', type: 'int', min: 1, max: 6, step: 1 },
    { key: 'glints', label: '边缘亮点', type: 'int', min: 0, max: 14, step: 1 },
    { key: 'motes', label: '散逸微粒', type: 'int', min: 0, max: 20, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.spots = spawn(c.fork('spots'), Math.round(c.p.glints), (r) => ({
      a: r.angle(), rr: r.range(0.88, 1.04), ph: r.next(),
      size: r.range(0.06, 0.12), tw: r.next(),
    }));
    // 从轮廓上散逸的冷光微粒：缓缓向外飘、渐隐
    c.motes = spawn(c.fork('motes'), Math.round(c.p.motes), (r) => ({
      a: r.angle(), rr: r.range(0.92, 1.06), out: r.range(0.14, 0.4),
      ph: r.next(), size: r.range(0.012, 0.03), tw: r.next(), spin: r.pick([-1, 1]),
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
    // 逐帧小故障：偶尔让扫描带轻微错位、亮边跳一下
    const gl = c.rngAt((c.frame | 0) * 19 + 7);
    const gj = gl.next();
    const scanShift = gj > 0.76 ? (gl.next() - 0.5) * 0.1 : 0;
    const flick = 0.88 + 0.12 * gl.next();
    const breath = 0.6 + 0.4 * Math.sin(t * TAU);
    // 半透明身体轮廓：椭圆截面 + 流动扫描条纹 + 边缘亮边
    s.eachIn(0, 0, R * 1.5, (x, y, px, py) => {
      const ex = x / (R * 0.6), ey = y / (R * 1.3);
      const d = Math.hypot(ex, ey);
      if (d >= 1) return;
      const inner = Math.pow(1 - d, 1.1);
      const rim = Math.max(0, 1 - Math.abs(d - 0.92) / 0.09);
      const scan = Math.pow(0.5 + 0.5 * Math.sin((y + scanShift) * 11 - t * TAU * 3), 5);
      const nz = noise.pfbm2(x * 4 + 9, y * 2.5 - t * 4, 4, 2);
      let v = (inner * 0.2 + rim * 0.45 * flick + scan * inner * 0.22) * (0.6 + 0.4 * breath) * (0.65 + 0.55 * nz);
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      if (flash > 0.01) {
        const f = (rim * 1.1 + inner * 0.4) * flash * flick;
        if (f > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, f));
      }
    });
    // 隐身信号残像：轮廓的轻微错位重影，强化"正在消失"的感觉
    for (let g = 1; g <= 2; g++) {
      const gx = (g === 1 ? 0.018 : -0.026) + 0.005 * Math.sin(t * TAU * 2 + g);
      const ga = (0.1 - g * 0.03) * (0.55 + 0.45 * breath) * flick;
      let ox = 0, oy = 0;
      for (let i = 0; i <= 36; i++) {
        const a = (i / 36) * TAU;
        const ex = Math.cos(a) * R * 0.6 + gx;
        const ey = Math.sin(a) * R * 1.3;
        if (i > 0) s.line(ox, oy, ex, ey, 0.012, col, ga, true, 0);
        ox = ex; oy = ey;
      }
    }
    // 逐帧扫描故障：身体上偶尔拉出几条错位亮线
    const gd = c.rngAt((c.frame | 0) * 23 + 11);
    for (let i = 0; i < 3; i++) {
      const yy = (gd.next() * 2 - 1) * R * 1.12;
      const xx = (gd.next() - 0.5) * R * 0.9;
      const w = R * (0.08 + gd.next() * 0.22);
      const aa = 0.08 + gd.next() * 0.16;
      s.line(xx, yy, xx + w, yy, 0.014, core, aa, true, 0.6);
    }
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
    // 散逸微粒：沿轮廓向外飘散并逐渐消失，强化"正在隐形"的感觉
    for (const m of c.motes) {
      const u = fract(t + m.ph);
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const a = m.a + m.spin * t * TAU;
      const rr = m.rr + m.out * u;
      const x = Math.cos(a) * R * 0.6 * rr;
      const y = Math.sin(a) * R * 1.3 * rr;
      const tw = 0.5 + 0.5 * Math.sin((u * 3 + m.tw) * TAU);
      s.glow(x, y, m.size * 2.4, col, fade * tw * 0.4, 1.8);
      s.add(x, y, core, fade * tw * 0.55);
    }
  },
});

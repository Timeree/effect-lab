import { defineEffect, TAU, clamp, fract, spawn, boltPath, mix, sdHex } from '../../core/index.js';

// GID-054 冰晶凝结：由中心向外分叉生长的冰晶枝，带着霜环与闪烁的冷光
export default defineEffect({
  id: 'exp.054',
  name: 'GID-054 冰晶凝结',
  category: 'experimental',
  desc: '从中心凝结并向四周分叉生长的冰晶，枝杈逐渐伸长又消融，冷光闪烁',
  loop: true,
  fps: 14,
  frames: 18,
  params: { color: '#86e4ff', core: '#ffffff', arms: 6, branches: 1, radius: 0.84 },
  schema: [
    { key: 'color', label: '冰色', type: 'color' },
    { key: 'core', label: '亮晶色', type: 'color' },
    { key: 'arms', label: '主枝数', type: 'int', min: 4, max: 12, step: 1 },
    { key: 'branches', label: '分叉数', type: 'int', min: 0, max: 4, step: 1 },
    { key: 'radius', label: '晶体半径', type: 'range', min: 0.4, max: 0.95, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.2 },
  init(c) {
    const r = c.fork('crystal');
    const n = clamp(Math.round(c.p.arms), 4, 12);
    const R = clamp(c.p.radius, 0.3, 0.98);
    const nb = clamp(Math.round(c.p.branches), 0, 4);
    c.paths = [];
    c.shards = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r.range(-0.13, 0.13);
      const len = R * r.range(0.78, 1);
      const main = boltPath(r, 0, 0, Math.cos(a) * len, Math.sin(a) * len, 0.055, 3);
      c.paths.push({ pts: main, w: r.range(0.036, 0.056) });
      c.shards.push({ a, len, w: r.range(0.075, 0.13) });
      for (let b = 0; b < nb; b++) {
        const j = r.int(2, main.length - 3);
        const [bx, by] = main[j];
        const ba = a + (b % 2 ? -1 : 1) * r.range(0.45, 0.95);
        const bl = len * r.range(0.2, 0.36);
        const bp = boltPath(r, bx, by, bx + Math.cos(ba) * bl, by + Math.sin(ba) * bl, 0.06, 2);
        c.paths.push({ pts: bp, w: r.range(0.016, 0.028) });
      }
    }
    c.sparkles = Array.from({ length: 16 }, () => ({
      a: r.angle(), rr: r.range(0.18, 1), phase: r.range(0, TAU), size: r.range(0.035, 0.075), spin: r.range(-2, 2),
    }));
    // 绕晶体缓慢飘散的冰尘：首尾用 sin 包络收掉，保证循环无缝
    c.dust = spawn(c.fork('dust'), 30, (rg) => ({
      phase: rg.range(0, 1), a: rg.angle(), rr: rg.range(0.12, 1.05),
      size: rg.range(0.008, 0.018), spin: rg.range(-1.5, 1.5), glint: rg.next() < 0.35,
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    // 偏饱和的冰蓝，避免浅色参数整体糊成白色
    const ice = mix(col, [0.18, 0.48, 1], 0.42);
    const R = clamp(p.radius, 0.3, 0.98);
    const env = Math.sin(Math.PI * t);
    const growth = env * env; // 首尾归零 → 循环无缝
    if (growth <= 0.002) {
      // 起始帧留一颗待萌发的晶种，避免循环里出现纯黑一帧
      s.glow(0, 0, 0.06, mix(ice, core, 0.4), 0.24, 1.8);
      s.add(0, 0, core, 0.65);
      s.glint(0, 0, 0.07, core, 0.3, t * TAU, 0.12);
      return;
    }
    const maxR = R * growth;

    // 半透明的晶面：让冰晶呈现有厚度的楔形，而不只是一束亮线
    const rimCol = mix(ice, core, 0.35);
    s.eachIn(0, 0, R * 1.08, (x, y, px, py) => {
      const rr = Math.hypot(x, y);
      if (rr > maxR + 0.02) return;
      for (const sh of c.shards) {
        const ca = Math.cos(sh.a), sa = Math.sin(sh.a);
        const u = x * ca + y * sa;
        const limLen = sh.len * growth;
        if (u <= 0 || u > limLen) continue;
        const v = Math.abs(-x * sa + y * ca);
        const lim = sh.w * (1 - (u / Math.max(1e-5, limLen)) * 0.88) * (0.35 + 0.65 * growth);
        if (v > lim) continue;
        const edge = 1 - v / Math.max(1e-5, lim);
        const facet = 0.6 + 0.4 * Math.cos(u * 11 + sh.a * 3);
        const a = Math.pow(Math.max(0, edge), 1.4) * 0.22 * growth * facet;
        if (a > 0.008) s.addPx(px, py, ice[0], ice[1], ice[2], a);
        const rim = Math.exp(-Math.pow((v - lim) / 0.011, 2)) * 0.2 * growth;
        if (rim > 0.01) s.addPx(px, py, rimCol[0], rimCol[1], rimCol[2], rim);
      }
    });

    // 中心六角晶核
    const hexR = R * 0.24 * growth;
    if (hexR > 0.008) {
      s.eachIn(0, 0, hexR * 1.02, (x, y, px, py) => {
        const q = sdHex(x, y) / hexR;
        if (q >= 1) return;
        s.addPx(px, py, ice[0], ice[1], ice[2], (1 - q) * 0.2 * growth);
        if (q > 0.82) s.addPx(px, py, core[0], core[1], core[2], 0.16 * growth);
      });
    }

    // 冰晶主枝与分叉：越靠近根部越粗，尖端收细
    for (const path of c.paths) {
      const pts = path.pts;
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i];
        const ra = Math.hypot(a[0], a[1]), rb = Math.hypot(b[0], b[1]);
        if (ra >= maxR) continue;
        let ex = b[0], ey = b[1];
        if (rb > maxR) {
          const k = (maxR - ra) / Math.max(1e-5, rb - ra);
          ex = a[0] + (b[0] - a[0]) * k;
          ey = a[1] + (b[1] - a[1]) * k;
        }
        const u = clamp(((ra + rb) * 0.5) / R);
        const w = path.w * (1 - 0.5 * u) * (0.55 + 0.45 * growth);
        s.line(a[0], a[1], ex, ey, w * 2.6, ice, 0.24 * growth, true, 0, 0.7);
        s.line(a[0], a[1], ex, ey, w, ice, 0.92, true, 0, 0.6);
        s.line(a[0], a[1], ex, ey, w * 0.32, mix(col, core, 0.55), 0.42, true, 0, 0.7);
      }
    }

    // 中心霜核与六角闪光
    s.glow(0, 0, R * 0.36, ice, 0.26 * growth, 1.7);
    s.glow(0, 0, R * 0.14, core, 0.38 * growth, 1.9);
    const cr = R * 0.17 * growth;
    if (cr > 0.01) {
      s.ring(0, 0, cr, 0.022, ice, 0.72 * growth, 0.8, true);
      s.ring(0, 0, cr * 0.72, 0.013, core, 0.5 * growth, 0.7, true);
    }
    s.glint(0, 0, R * 0.42 * growth, core, 0.4 * growth, t * TAU, 0.11);

    // 沿晶体分布的寒光闪点
    for (const sp of c.sparkles) {
      const tw = 0.5 + 0.5 * Math.sin(t * TAU * 2 + sp.phase);
      const a = tw * tw * 0.7 * growth;
      if (a <= 0.012) continue;
      const rr = sp.rr * R * growth;
      s.glint(Math.cos(sp.a) * rr, Math.sin(sp.a) * rr, sp.size, core, a, sp.a + t * TAU + sp.spin * growth, 0.12);
    }

    // 缓慢外飘的冰尘：小颗粒绕晶体旋转，偶尔闪一下
    for (const d of c.dust) {
      const ph = fract(t + d.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.03) continue;
      const ang = d.a + d.spin * ph * 2;
      const rr = (0.18 + d.rr * 0.9) * R * growth * (0.85 + 0.25 * ph);
      const x = Math.cos(ang) * rr, y = Math.sin(ang) * rr;
      const a = env * 0.55 * growth;
      s.add(x, y, mix(col, core, 0.45), a * 0.7);
      if (d.glint) {
        const tw = 0.5 + 0.5 * Math.sin(t * TAU * 3 + d.phase * 9);
        s.glint(x, y, d.size * 2.4, core, a * tw, ang + t * TAU, 0.14);
      }
    }

    // 枝梢的寒气：跟着晶体一起呼吸的冷雾团
    if (growth > 0.15) {
      for (let i = 0; i < c.paths.length; i += Math.max(1, Math.round(c.paths.length / 4))) {
        const pts = c.paths[i].pts;
        const tip = pts[pts.length - 1];
        const rr = Math.hypot(tip[0], tip[1]);
        if (rr < maxR * 0.9) continue;
        const breath = 0.8 + 0.2 * Math.sin(t * TAU * 2 + i);
        s.puff(tip[0], tip[1], R * 0.11 * growth * breath, mix(col, core, 0.5), 0.1 * growth, 0.6, i * 3.7, 0.6, true);
      }
    }

    // 冷雾
    s.glow(0, 0, R * (0.28 + 0.18 * growth), mix(col, core, 0.35), 0.12 * growth, 1.4);
  },
});

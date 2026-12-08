import { defineEffect, TAU, clamp, boltPath, mix, sdHex } from '../../core/index.js';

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
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = clamp(p.radius, 0.3, 0.98);
    const env = Math.sin(Math.PI * t);
    const growth = env * env; // 首尾归零 → 循环无缝
    if (growth <= 0.002) return;
    const maxR = R * growth;

    // 半透明的晶面：让冰晶呈现有厚度的楔形，而不只是一束亮线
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
        if (a > 0.008) s.addPx(px, py, col[0], col[1], col[2], a);
        const rim = Math.exp(-Math.pow((v - lim) / 0.011, 2)) * 0.28 * growth;
        if (rim > 0.01) s.addPx(px, py, core[0], core[1], core[2], rim);
      }
    });

    // 中心六角晶核
    const hexR = R * 0.24 * growth;
    if (hexR > 0.008) {
      s.eachIn(0, 0, hexR * 1.02, (x, y, px, py) => {
        const q = sdHex(x, y) / hexR;
        if (q >= 1) return;
        s.addPx(px, py, col[0], col[1], col[2], (1 - q) * 0.16 * growth);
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
        s.line(a[0], a[1], ex, ey, w * 2.6, col, 0.2 * growth, true, 0, 0.7);
        s.line(a[0], a[1], ex, ey, w, col, 0.9, true, 0, 0.6);
        s.line(a[0], a[1], ex, ey, w * 0.36, core, 0.58, true, 0, 0.7);
      }
    }

    // 中心霜核与六角闪光
    s.glow(0, 0, R * 0.36, col, 0.24 * growth, 1.7);
    s.glow(0, 0, R * 0.14, core, 0.38 * growth, 1.9);
    const cr = R * 0.17 * growth;
    if (cr > 0.01) {
      s.ring(0, 0, cr, 0.022, col, 0.7 * growth, 0.8, true);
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
    // 冷雾
    s.glow(0, 0, R * (0.28 + 0.18 * growth), mix(col, core, 0.35), 0.12 * growth, 1.4);
  },
});

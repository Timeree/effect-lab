import { defineEffect, TAU, clamp, smoothstep, ease, spawn, boltPath, scale, mix } from '../../core/index.js';

// 震地冲击：放射状地裂 + 尖刺状碎石 + 翻滚的尘土 + 一圈冲击环
export default defineEffect({
  id: 'shockwave.slam',
  name: '震地冲击',
  category: 'shockwave',
  desc: '砸地：放射状地裂、尖刺状碎石、翻滚的尘土与一圈冲击环',
  fps: 16,
  frames: 16,
  params: { color: '#b9a27c', crack: '#2a2018', glow: '#ff8a3c', cracks: 7, radius: 0.78 },
  schema: [
    { key: 'color', label: '尘色', type: 'color' },
    { key: 'crack', label: '裂纹色', type: 'color' },
    { key: 'glow', label: '炽热色', type: 'color' },
    { key: 'cracks', label: '裂纹数', type: 'range', min: 3, max: 14, step: 1 },
    { key: 'radius', label: '影响半径', type: 'range', min: 0.4, max: 0.9, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.2 },
  init(c) {
    const n = Math.round(c.p.cracks), r = c.fork('cracks');
    c.cracks = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r.range(-0.3, 0.3), L = c.p.radius * r.range(0.62, 1);
      c.cracks.push(boltPath(r, Math.cos(a) * 0.05, Math.sin(a) * 0.05, Math.cos(a) * L, Math.sin(a) * L, 0.2, 3));
    }
    c.shards = spawn(c.fork('shards'), n * 3, (r) => ({
      a: r.angle(), d: r.range(0.4, 1), len: r.range(0.12, 0.22), w: r.range(0.05, 0.085),
      delay: r.range(0, 0.15), spin: r.range(-1.2, 1.2),
    }));
    c.dust = spawn(c.fork('dust'), 10, (r) => ({
      a: r.angle(), d: r.range(0.35, 0.95), size: r.range(0.1, 0.17), delay: r.range(0.03, 0.2), seed: r.range(0, 30),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), crack = c.color('crack'), glow = c.color('glow');
    const dark = scale(col, 0.6), lite = mix(col, [1, 1, 1], 0.3);
    const keep = 1 - smoothstep(0.55, 1, t); // 末尾整体消散
    // 地裂：从中心向外裂开，先是炽热亮芯，随后冷却成暗色裂纹
    const grow = ease.outCubic(clamp(t / 0.28)) * 8; // 每条折线 8 段
    const hot = 1 - smoothstep(0.1, 0.55, t);
    for (const pts of c.cracks) {
      for (let j = 0; j < pts.length - 1; j++) {
        const k = clamp(grow - j);
        if (k <= 0) break;
        const a = pts[j], b = pts[j + 1];
        const bx = a[0] + (b[0] - a[0]) * k, by = a[1] + (b[1] - a[1]) * k;
        const w = 0.055 * (1 - 0.55 * (j / 8)) + 0.012;
        s.line(a[0], a[1], bx, by, w, crack, keep, false, 0, 0.35);
        if (hot > 0.01) s.line(a[0], a[1], bx, by, w * 0.5, glow, hot * keep, true, 0, 0.35);
      }
    }
    // 冲击环 + 砸地瞬间的闪光
    const rf = 1 - smoothstep(0.15, 0.55, t);
    if (rf > 0.01) {
      const rr = p.radius * 1.05 * ease.outCubic(clamp(t / 0.45));
      s.ring(0, 0, rr, 0.07, glow, rf, 0.8, true);
      s.ring(0, 0, rr, 0.03, [1, 1, 1], rf, 0.8, true);
    }
    const gf = 1 - smoothstep(0, 0.3, t);
    if (gf > 0.01) s.glow(0, 0, 0.4, glow, gf * 1.2, 1.6);
    // 尘土
    for (const d of c.dust) {
      const tt = (t - d.delay) / (1 - d.delay);
      if (tt <= 0 || tt >= 1) continue;
      const r = p.radius * d.d * (0.2 + 0.8 * ease.outCubic(tt));
      const size = d.size * (0.5 + 0.7 * tt);
      const al = (1 - smoothstep(0.5, 1, tt)) * 0.85;
      const cx = Math.cos(d.a) * r, cy = Math.sin(d.a) * r;
      s.puff(cx, cy, size, dark, al, 0.35, d.seed, 0.3);
      s.puff(cx - 0.02, cy - 0.03, size * 0.6, col, al * 0.8, 0.3, d.seed + 9, 0.3);
    }
    // 尖刺状碎石：根部粗、尖端细
    for (const sh of c.shards) {
      const tt = (t - sh.delay) / (1 - sh.delay);
      if (tt <= 0 || tt >= 1) continue;
      const out = ease.outCubic(tt);
      const r = p.radius * sh.d * (0.25 + 0.75 * out);
      const ang = sh.a + sh.spin * 0.4 * tt;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const cx = Math.cos(sh.a) * r, cy = Math.sin(sh.a) * r;
      const len = sh.len * (0.5 + 0.5 * out), w = sh.w * (1 - 0.4 * tt);
      const al = 1 - smoothstep(0.5, 1, tt);
      s.line(cx - ca * len * 0.5, cy - sa * len * 0.5, cx, cy, w, dark, al, false, 0, 0.3);
      s.line(cx, cy, cx + ca * len * 0.5, cy + sa * len * 0.5, w * 0.5, dark, al, false, 0, 0.3);
      s.line(cx - ca * len * 0.3, cy - sa * len * 0.3, cx + ca * len * 0.15, cy + sa * len * 0.15, w * 0.35, lite, al * 0.8, false, 0, 0.3);
    }
  },
});

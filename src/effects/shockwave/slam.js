import { defineEffect, TAU, clamp, smoothstep, ease, spawn, boltPath, scale, mix } from '../../core/index.js';

// 震地冲击：放射状地裂 + 尖刺状碎石 + 翻滚的尘土 + 一圈冲击环
export default defineEffect({
  id: 'shockwave.slam',
  name: '震地冲击',
  category: 'shockwave',
  desc: '砸地：放射状地裂、尖刺状碎石、翻滚的尘土与一圈冲击环',
  fps: 16,
  frames: 16,
  params: { color: '#b9a27c', crack: '#2a2018', glow: '#ff8a3c', cracks: 7, radius: 0.78, embers: 14, pebbles: 12 },
  schema: [
    { key: 'color', label: '尘色', type: 'color' },
    { key: 'crack', label: '裂纹色', type: 'color' },
    { key: 'glow', label: '炽热色', type: 'color' },
    { key: 'cracks', label: '裂纹数', type: 'range', min: 3, max: 14, step: 1 },
    { key: 'radius', label: '影响半径', type: 'range', min: 0.4, max: 0.9, step: 0.01 },
    { key: 'embers', label: '飞溅火星', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'pebbles', label: '弹跳石粒', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.2 },
  init(c) {
    const n = Math.round(c.p.cracks), r = c.fork('cracks');
    c.cracks = [];
    c.branches = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r.range(-0.3, 0.3), L = c.p.radius * r.range(0.62, 1);
      const pts = boltPath(r, Math.cos(a) * 0.05, Math.sin(a) * 0.05, Math.cos(a) * L, Math.sin(a) * L, 0.2, 3);
      c.cracks.push(pts);
      // 主裂纹中段生出的细小分叉
      for (let j = r.int(2, 4); j > 0; j--) {
        const base = pts[r.int(2, pts.length - 2)];
        const ba = Math.atan2(base[1], base[0]) + r.range(-0.9, 0.9), bl = r.range(0.08, 0.18);
        c.branches.push(boltPath(r, base[0], base[1], base[0] + Math.cos(ba) * bl, base[1] + Math.sin(ba) * bl, 0.08, 2));
      }
    }
    c.shards = spawn(c.fork('shards'), n * 3, (r) => ({
      a: r.angle(), d: r.range(0.4, 1), len: r.range(0.12, 0.22), w: r.range(0.05, 0.085),
      delay: r.range(0, 0.15), spin: r.range(-1.2, 1.2),
    }));
    c.dust = spawn(c.fork('dust'), 10, (r) => ({
      a: r.angle(), d: r.range(0.35, 0.95), size: r.range(0.1, 0.17), delay: r.range(0.03, 0.2), seed: r.range(0, 30),
    }));
    // 从裂缝里迸出的炽热火星
    c.embers = spawn(c.fork('embers'), clamp(Math.round(c.p.embers), 0, 30), (r, i) => ({
      a: r.angle(), d: r.range(0.12, 0.85), delay: r.range(0, 0.3), rise: r.range(0.08, 0.26),
      size: r.range(0.008, 0.02), drift: r.range(-0.5, 0.5), i,
    }));
    // 被震起后落地弹跳的小石粒
    c.pebbles = spawn(c.fork('pebbles'), clamp(Math.round(c.p.pebbles), 0, 30), (r, i) => ({
      a: r.angle(), d: r.range(0.2, 0.95), delay: r.range(0, 0.24), hop: r.range(0.08, 0.22),
      size: r.range(0.01, 0.022), spin: r.range(-8, 8), i,
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), crack = c.color('crack'), glow = c.color('glow');
    const dark = scale(col, 0.6), lite = mix(col, [1, 1, 1], 0.3);
    const fr = c.rngAt(c.frame);
    const gl = 0.88 + 0.24 * fr.next(); // 逐帧明暗抖动
    const keep = 1 - smoothstep(0.55, 1, t); // 末尾整体消散
    // 地裂：从中心向外裂开，先是炽热亮芯，随后冷却成暗色裂纹
    const grow = ease.outCubic(clamp(t / 0.28)) * 8; // 每条折线 8 段
    const hot = (1 - smoothstep(0.1, 0.55, t)) * gl;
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
    // 细小分叉：主裂纹长到一半时才显现，更细更暗
    const bgrow = ease.outCubic(clamp((t - 0.08) / 0.35));
    if (bgrow > 0) {
      for (const pts of c.branches) {
        for (let j = 0; j < pts.length - 1; j++) {
          const a = pts[j], b = pts[j + 1];
          const k = clamp(bgrow * 3 - j);
          if (k <= 0) break;
          const bx = a[0] + (b[0] - a[0]) * k, by = a[1] + (b[1] - a[1]) * k;
          s.line(a[0], a[1], bx, by, 0.018, crack, keep * 0.8, false, 0, 0.4);
          if (hot > 0.01) s.line(a[0], a[1], bx, by, 0.009, glow, hot * 0.7 * keep, true, 0, 0.4);
        }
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
    // 迸出的炽热火星：从裂缝升起、逐帧明灭
    for (const em of c.embers) {
      const tt = (t - em.delay) / (1 - em.delay);
      if (tt <= 0 || tt >= 1) continue;
      const out = ease.outCubic(tt);
      const r = p.radius * em.d * (0.25 + 0.55 * out);
      const a = em.a + em.drift * 0.4 * tt;
      const x = Math.cos(a) * r, y = Math.sin(a) * r - em.rise * out;
      const f = c.rngAt(c.frame * 89 + em.i * 401 + 7).next();
      const al = (1 - smoothstep(0.25, 1, tt)) * (0.4 + 0.6 * f);
      if (al <= 0.01) continue;
      s.glow(x, y, em.size * 2.4, glow, al * 1.1, 1.8);
      s.add(x, y, mix(glow, [1, 1, 1], 0.5), al * 0.9);
    }
    // 弹跳石粒：抛物线跳起后落下淡出
    for (const pb of c.pebbles) {
      const tt = (t - pb.delay) / (1 - pb.delay);
      if (tt <= 0 || tt >= 1) continue;
      const r = p.radius * pb.d * (0.35 + 0.65 * ease.outCubic(tt));
      const jump = Math.sin(Math.min(1, tt * 1.5) * Math.PI) * pb.hop;
      const x = Math.cos(pb.a) * r, y = Math.sin(pb.a) * r - jump;
      const f = c.rngAt(c.frame * 47 + pb.i * 199 + 3).next();
      const al = (1 - smoothstep(0.5, 1, tt)) * (0.6 + 0.4 * f);
      const ang = pb.a + pb.spin * tt;
      const ca = Math.cos(ang) * pb.size, sa = Math.sin(ang) * pb.size;
      s.line(x - ca, y - sa, x + ca, y + sa, pb.size * 0.6, dark, al, false, 0, 0.4);
      s.add(x, y - pb.size * 0.5, lite, al * 0.6);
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

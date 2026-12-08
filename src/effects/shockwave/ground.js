import { defineEffect, TAU, smoothstep, ease, spawn, scale, mix, clamp } from '../../core/index.js';

// 地面冲击：贴地向外翻滚扩散的尘环，带飞溅的小碎屑、跳弹的石粒与贴地尘浪。
export default defineEffect({
  id: 'shockwave.ground',
  name: '地面冲击',
  category: 'shockwave',
  desc: '砸地后贴地向外翻滚扩散的尘环，带飞溅的小碎屑与跳弹的石粒',
  fps: 16,
  frames: 14,
  params: { color: '#c9b28a', count: 16, radius: 0.78, debris: 14, grit: 16, motes: 14 },
  schema: [
    { key: 'color', label: '尘色', type: 'color' },
    { key: 'count', label: '尘团数', type: 'range', min: 6, max: 30, step: 1 },
    { key: 'radius', label: '扩散半径', type: 'range', min: 0.4, max: 0.9, step: 0.01 },
    { key: 'debris', label: '碎屑数', type: 'range', min: 0, max: 30, step: 1 },
    { key: 'grit', label: '跳弹石粒', type: 'range', min: 0, max: 30, step: 1 },
    { key: 'motes', label: '浮尘微粒', type: 'range', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0 },
  init(c) {
    const n = Math.round(c.p.count);
    c.dust = spawn(c.fork('dust'), n, (r, i) => ({
      a: (i / n) * TAU + r.range(-0.12, 0.12), d: r.range(0.84, 1.04), size: r.range(0.17, 0.26),
      delay: r.range(0, 0.1), seed: r.range(0, 40), spin: r.range(-1, 1),
    }));
    c.chips = spawn(c.fork('chips'), Math.round(c.p.debris), (r, i) => ({
      a: r.angle(), d: r.range(0.7, 1.15), delay: r.range(0, 0.18), size: r.range(0.035, 0.06),
      spin: r.range(-1.4, 1.4), i,
    }));
    c.grit = spawn(c.fork('grit'), clamp(Math.round(c.p.grit), 0, 30), (r, i) => ({
      a: r.angle(), d: r.range(0.5, 1.1), delay: r.range(0, 0.24), size: r.range(0.012, 0.028),
      jump: r.range(0.1, 0.32), spin: r.range(-7, 7), i,
    }));
    // 悬浮的细尘：被尘浪带起后缓缓飘散、闪烁
    c.motes = spawn(c.fork('motes'), clamp(Math.round(c.p.motes), 0, 30), (r, i) => ({
      a: r.angle(), d: r.range(0.3, 1.12), delay: r.range(0, 0.3), size: r.range(0.007, 0.018),
      lift: r.range(0.02, 0.12), drift: r.range(-0.6, 0.6), i,
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), dark = scale(col, 0.55), lite = mix(col, [1, 1, 1], 0.35);
    const fr = c.rngAt(c.frame);
    const gl = 0.85 + 0.25 * fr.next();

    // 贴地尘浪前缘：一圈薄薄的扬尘，随时间向外推
    const frontT = clamp(t / 0.42);
    const front = p.radius * ease.outCubic(frontT);
    const ff = (1 - smoothstep(0.5, 1, t)) * gl;
    if (front > 0.04 && ff > 0.01) {
      s.ring(0, 0, front, 0.02, lite, ff * 0.28, 1, true);
      s.ring(0, 0, front * 0.92, 0.055, col, ff * 0.16, 1, true);
      // 被湍流揉皱的前缘：一圈细碎的明暗尘线，让扩散边不呆板
      const segs = 52;
      let px0 = 0, py0 = 0;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * TAU;
        const nz = noise.n2(Math.cos(a) * 2.7 + 3.3, Math.sin(a) * 2.7 - t * 2.6);
        const rr = front * (1 + (nz - 0.5) * 0.07);
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (i > 0) s.line(px0, py0, x, y, 0.016, lite, ff * 0.22 * (0.6 + 0.6 * nz), true, 0.4);
        px0 = x; py0 = y;
      }
      // 逆向内收的余波尘环，和主前缘交错
      s.ring(0, 0, front * (0.68 + 0.05 * fr.next()), 0.02, col, ff * 0.13, 1, true);
    }

    // 尘团：暗的底 + 亮的面，各画两层（外圈主尘环 + 里面拖尾的一圈）
    for (const pass of [0, 1]) {
      for (const d of c.dust) {
        const tt = (t - d.delay) / (1 - d.delay);
        if (tt <= 0 || tt >= 1) continue;
        const out = ease.outCubic(tt);
        const a = d.a + d.spin * 0.2 * tt; // 翻滚
        // 湍流让尘团一边滚一边上下起伏
        const nz = noise.n2(Math.cos(d.a) * 2.4 + d.seed, Math.sin(d.a) * 2.4 - t * 2.2);
        const r = p.radius * d.d * out * (pass ? 0.62 : 1) * (1 + (nz - 0.5) * 0.09);
        const size = d.size * (0.5 + 0.75 * tt) * (pass ? 0.7 : 1) * (0.86 + 0.3 * nz);
        const al = (1 - smoothstep(0.45, 1, tt)) * (pass ? 0.45 : 0.9);
        const cx = Math.cos(a) * r, cy = Math.sin(a) * r;
        s.puff(cx, cy, size, pass ? col : dark, al, 0.35, d.seed, 0.3);
        s.puff(cx - 0.02, cy - 0.03, size * 0.68, pass ? col : lite, al * 0.8, 0.3, d.seed + 9, 0.3);
        // 贴地的一层薄雾，被主尘环拖着走
        if (!pass) s.puff(cx * 1.02, cy * 1.02 + 0.02, size * 0.5, lite, al * 0.32, 0.4, d.seed + 17, 0.3);
      }
    }

    // 碎屑：飞得更远的小硬块，边飞边翻转
    for (const ch of c.chips) {
      const tt = (t - ch.delay) / (1 - ch.delay);
      if (tt <= 0 || tt >= 1) continue;
      const r = p.radius * ch.d * ease.outCubic(tt);
      const x = Math.cos(ch.a) * r, y = Math.sin(ch.a) * r;
      const ang = ch.a + ch.spin * tt;
      const sz = ch.size * (1 - 0.45 * tt);
      const al = 1 - smoothstep(0.55, 1, tt);
      const f = c.rngAt(c.frame * 53 + ch.i * 173 + 5).next();
      const ca = Math.cos(ang) * sz * 0.6, sa = Math.sin(ang) * sz * 0.6;
      s.line(x - ca, y - sa, x + ca, y + sa, sz * 0.55, dark, al * (0.7 + 0.3 * f), false, 0, 0.4);
    }

    // 跳弹石粒：带一次弹跳的小亮粒，落地后淡出
    for (const g of c.grit) {
      const tt = (t - g.delay) / (1 - g.delay);
      if (tt <= 0 || tt >= 1) continue;
      const r = p.radius * g.d * ease.outCubic(tt);
      const jump = Math.sin(Math.min(1, tt * 1.25) * Math.PI) * g.jump;
      const x = Math.cos(g.a) * r, y = Math.sin(g.a) * r - jump;
      const ang = g.a + g.spin * tt;
      const al = (1 - smoothstep(0.5, 1, tt));
      const ca = Math.cos(ang) * g.size, sa = Math.sin(ang) * g.size;
      s.line(x - ca, y - sa, x + ca, y + sa, g.size * 0.7, dark, al, false, 0, 0.4);
      s.add(x, y - g.size * 0.5, lite, al * 0.5);
    }

    // 悬浮细尘：被尘浪带起后缓缓飘散，逐帧闪烁
    for (const m of c.motes) {
      const tt = (t - m.delay) / (1 - m.delay);
      if (tt <= 0 || tt >= 1) continue;
      const out = ease.outCubic(tt);
      const r = p.radius * m.d * (0.35 + 0.65 * out);
      const a = m.a + m.drift * 0.15 * tt;
      const x = Math.cos(a) * r, y = Math.sin(a) * r - m.lift * tt;
      const f = c.rngAt(c.frame * 71 + m.i * 457 + 3).next();
      const al = (1 - smoothstep(0.35, 1, tt)) * (0.3 + 0.5 * f);
      if (al <= 0.01) continue;
      s.add(x, y, lite, al * 0.8);
      s.glow(x, y, m.size * 2.4, col, al * 0.5, 2);
    }

    // 砸地瞬间的中心尘团
    const fl = 1 - smoothstep(0, 0.22, t);
    if (fl > 0.01) s.glow(0, 0, 0.32, col, fl * 0.4, 1.5);
  },
});

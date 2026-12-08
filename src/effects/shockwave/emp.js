import { defineEffect, TAU, ease, smoothstep, spawn, clamp, mix, boltPath, drawBolt } from '../../core/index.js';

// 电磁脉冲：带电弧的环向外扩张，沿途留下衰减的同心扫描环，
// 叠加湍流揉皱的脉冲边、绕环游走的电离火花、内部放电弧与中心电火花。
export default defineEffect({
  id: 'shockwave.emp',
  name: '电磁脉冲',
  category: 'shockwave',
  desc: 'EMP：带电弧的脉冲环向外扩张，伴随衰减的同心扫描环、电离火花与中心电火花',
  fps: 14,
  frames: 24,
  params: { color: '#4fd8ff', core: '#e8fbff', arcs: 14, radius: 0.85, ripple: 3, jitter: 0.6, style: 'arc', sparks: 16 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['arc', '电弧环'], ['clean', '纯净环']] },
    { key: 'arcs', label: '电弧数', type: 'range', min: 0, max: 16, step: 1 },
    { key: 'radius', label: '范围', type: 'range', min: 0.5, max: 0.9, step: 0.01 },
    { key: 'ripple', label: '扫描环数', type: 'range', min: 0, max: 6, step: 1 },
    { key: 'jitter', label: '电弧抖动', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'sparks', label: '电离火花', type: 'range', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), clamp(Math.round(c.p.sparks), 0, 24), (r, i) => ({
      a: r.angle(), spin: r.pick([1, -1]) * r.int(1, 2), rr: r.range(0.9, 1.14),
      size: r.range(0.012, 0.03), ph: r.next(), i,
    }));
  },
  render(c) {
    const { s, t, p, frame, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const out = ease.outCubic(t);
    const R = p.radius * (0.12 + 0.95 * out);
    const fr = c.rngAt(frame);
    const gl = 0.88 + 0.24 * fr.next(); // 逐帧明暗抖动
    const a = (1 - smoothstep(0.55, 1, t)) * gl;
    if (a > 0) {
      const n = Math.round(p.ripple);
      for (let i = 1; i <= n; i++) {
        const k = i / (n + 1), rr = R * (1 - 0.55 * k);
        if (rr > 0.02) s.ring(0, 0, rr, 0.05, col, a * 0.5 * (1 - k), 0.8);
      }
      // 湍流揉皱的脉冲主边：一圈细碎的明暗电弧描边，保留圆环辨识度
      const segs = 56;
      let px0 = 0, py0 = 0;
      for (let i = 0; i <= segs; i++) {
        const ang = (i / segs) * TAU;
        const nz = noise.n2(Math.cos(ang) * 3.1 + 2.5, Math.sin(ang) * 3.1 - t * 2.8);
        const rr = R * (1 + (nz - 0.5) * 0.09 * (0.6 + p.jitter));
        const x = Math.cos(ang) * rr, y = Math.sin(ang) * rr;
        if (i > 0) s.line(px0, py0, x, y, 0.02, col, a * 0.28 * (0.5 + nz), true, 0.35);
        px0 = x; py0 = y;
      }
      s.ring(0, 0, R, 0.16, col, a * 0.55, 1);
      s.ring(0, 0, R, 0.06, core, a, 0.6);
      if (p.style === 'arc' && p.arcs > 0) {
        const m = Math.round(p.arcs), seg = Math.floor(frame / 2);
        for (let i = 0; i < m; i++) {
          const r = c.rngAt(seg * 131 + i);
          const a0 = r.angle(), a1 = a0 + r.range(0.25, 0.7);
          const r0 = R * r.range(0.82, 1.0), r1 = R * r.range(0.9, 1.18);
          const pts = boltPath(r, Math.cos(a0) * r0, Math.sin(a0) * r0, Math.cos(a1) * r1, Math.sin(a1) * r1, 0.28 * p.jitter, 3);
          drawBolt(s, pts, 0.05, col, core, a * r.range(0.6, 1));
          // 部分电弧向环内分叉，制造电场撕裂感
          if (i % 3 === 0 && r.next() > 0.4) {
            const am = a0 + (a1 - a0) * 0.5, rm = R * r.range(0.45, 0.7);
            drawBolt(s, boltPath(r, Math.cos(am) * R, Math.sin(am) * R, Math.cos(am + r.range(-0.3, 0.3)) * rm, Math.sin(am + r.range(-0.3, 0.3)) * rm, 0.3 * p.jitter, 3), 0.03, col, core, a * 0.6);
          }
        }
      }
    }
    // 绕环游走的电离火花：贴在脉冲边上的亮点，逐帧闪烁
    for (const sp of c.sparks) {
      if (a <= 0.01) break;
      const ang = sp.a + sp.spin * t * TAU;
      const rr = R * sp.rr;
      const x = Math.cos(ang) * rr, y = Math.sin(ang) * rr;
      const f = c.rngAt(frame * 131 + sp.i * 617 + 9).next();
      const tw = 0.5 + 0.5 * Math.sin((t + sp.ph) * TAU * 2);
      const al = a * (0.3 + 0.5 * tw) * (0.55 + 0.45 * f);
      s.glow(x, y, sp.size * 2, col, al * 0.9, 2);
      s.glint(x, y, sp.size * 1.6, mix(col, core, 0.5), al, ang);
      // 短电弧尾迹
      s.line(Math.cos(ang - 0.06) * rr, Math.sin(ang - 0.06) * rr, x, y, sp.size * 0.6, core, al * 0.6, true, 0.8);
    }
    // 中心电火花
    const fl = 1 - smoothstep(0, 0.3, t);
    if (fl > 0) {
      s.glow(0, 0, 0.5 * (0.4 + out), core, fl * 1.5, 1.2);
      const r = c.rngAt(frame * 17 + 5);
      for (let i = 0; i < 5; i++) {
        const ang = r.angle(), L = r.range(0.2, 0.5) * (0.4 + out);
        drawBolt(s, boltPath(r, 0, 0, Math.cos(ang) * L, Math.sin(ang) * L, 0.3, 3), 0.05, col, core, fl);
      }
    }
  },
});

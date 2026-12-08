import { defineEffect, clamp, ease, smoothstep, energyRamp, boltPath, drawBolt, spawn } from '../../core/index.js';

// 等离子炮口：蓄能（粒子汇聚 + 收缩的环）后喷出等离子射流并带电弧
export default defineEffect({
  id: 'muzzle.plasma',
  name: '等离子炮口',
  category: 'muzzle',
  desc: '等离子炮口：粒子螺旋汇聚、能量环收缩蓄能，随后喷出射流并带电弧',
  fps: 20,
  frames: 12,
  params: { color: '#3fd0ff', core: '#ffffff', color2: '#c07bff', charge: 0.7, length: 0.95 },
  schema: [
    { key: 'color', label: '等离子色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'color2', label: '电弧色', type: 'color' },
    { key: 'charge', label: '蓄能', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'length', label: '射流长度', type: 'range', min: 0.4, max: 1.3, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.motes = spawn(c.fork('motes'), 12, (r) => ({ a: r.angle(), d: r.range(0.22, 0.42), w: r.range(0.045, 0.06), spin: r.range(1, 2.5) * r.sign() }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), col2 = c.color('color2');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口：画面中心偏左，随方向旋转
    const T0 = 0.4; // 蓄能结束时刻
    if (t < T0) {
      // 蓄能：粒子螺旋汇聚 + 收缩的环
      const ch = t / T0, k = 1 - ease.inQuad(ch);
      for (const m of c.motes) {
        const a = m.a + m.spin * ch, d = (m.d + 0.22) * p.charge * k + 0.03, d2 = d + 0.07 * k + 0.02;
        s.line(ox + Math.cos(a) * d, oy + Math.sin(a) * d, ox + Math.cos(a) * d2, oy + Math.sin(a) * d2, m.w, col, smoothstep(0, 0.2, ch), true, 0.9);
      }
      for (let i = 0; i < 2; i++) {
        const kk = clamp((ch - i * 0.35) / 0.65);
        if (kk <= 0 || kk >= 1) continue;
        s.ring(ox, oy, (0.14 + 0.3 * p.charge) * (1 - ease.inQuad(kk)) + 0.02, 0.035, col, smoothstep(0, 0.15, kk) * (0.6 + 0.4 * kk), 0.7);
      }
      const r = c.rngAt(c.frame * 8 + 5); // 蓄能时的小电弧
      for (let i = 0; i < 2; i++) {
        const a = r.angle(), d = 0.12 + 0.14 * p.charge * k;
        drawBolt(s, boltPath(r, ox, oy, ox + Math.cos(a) * d, oy + Math.sin(a) * d, 0.3, 3), 0.045, col2, core, 0.4 + 0.6 * ch);
      }
      if (ch > 0.04) s.glow(ox, oy, 0.2 + 0.2 * ch, col, 0.5 * ch, 2);
      s.glow(ox, oy, 0.08 + 0.14 * ch, core, 0.3 + 0.7 * ch, 2);
      return;
    }
    // 喷射：等离子射流（头部圆钝的锥形）
    const jet = smoothstep(T0 - 0.06, T0 + 0.02, t) * (1 - smoothstep(0.6, 0.95, t));
    const L = p.length * (0.3 + 0.7 * ease.outCubic(clamp((t - T0 + 0.06) / 0.22)));
    if (jet <= 0.04) return;
    const W = 0.13;
    s.each((x, y, px, py) => {
      const rx = x - ox, ry = y - oy;
      const al = rx * cd + ry * sd, u = al / L;
      if (u <= 0 || u >= 1) return;
      const ac = -rx * sd + ry * cd;
      const n = noise.n2(al * 6 - t * 24, ac * 9 + 5);
      const w = W * (0.4 + 0.6 * Math.sqrt(u)) * Math.sqrt(1 - u * u * u * u);
      const e = Math.abs(ac) / (w * (0.7 + 0.6 * n) + 1e-4);
      if (e >= 1) return;
      const h = Math.pow(1 - e, 1.2) * (0.55 + 0.9 * n) * jet * 1.5;
      if (h > 0.02) s.heatPx(px, py, h);
    });
    s.heatGlow(ox, oy, 0.16, 1.5 * jet, 1);
    s.emit(energyRamp(col, core));
    // 电弧：每帧重新随机
    for (let i = 0; i < 3; i++) {
      const r = c.rngAt(c.frame * 8 + i);
      const a0 = dir + r.range(-0.5, 0.5), d0 = r.range(0.03, 0.2), a1 = dir + r.range(-0.75, 0.75), d1 = r.range(0.3, 1) * L;
      const pts = boltPath(r, ox + Math.cos(a0) * d0, oy + Math.sin(a0) * d0, ox + Math.cos(a1) * d1, oy + Math.sin(a1) * d1, 0.2, 3);
      drawBolt(s, pts, 0.05, col2, core, jet * 0.9);
    }
    s.glow(ox + cd * 0.15, oy + sd * 0.15, 0.5, col, 0.4 * jet, 2);
  },
});

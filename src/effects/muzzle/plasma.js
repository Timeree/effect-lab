import { defineEffect, clamp, ease, smoothstep, energyRamp, boltPath, drawBolt, spawn, eachParticle, mix, scale, pulse } from '../../core/index.js';

// 等离子炮口：蓄能（粒子汇聚 + 收缩的环）后喷出等离子射流并带电弧
export default defineEffect({
  id: 'muzzle.plasma',
  name: '等离子炮口',
  category: 'muzzle',
  desc: '等离子炮口：粒子螺旋汇聚、能量环收缩蓄能，随后喷出射流、冲击节点与电弧',
  fps: 20,
  frames: 12,
  params: { color: '#3fd0ff', core: '#ffffff', color2: '#c07bff', charge: 0.7, length: 0.95, arcs: 4 },
  schema: [
    { key: 'color', label: '等离子色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'color2', label: '电弧色', type: 'color' },
    { key: 'charge', label: '蓄能', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'length', label: '射流长度', type: 'range', min: 0.4, max: 1.3, step: 0.01 },
    { key: 'arcs', label: '电弧数', type: 'int', min: 0, max: 8, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.motes = spawn(c.fork('motes'), 16, (r) => ({
      a: r.angle(), d: r.range(0.2, 0.42), w: r.range(0.04, 0.06), spin: r.range(1, 2.6) * r.sign(), ph: r.range(0, 6),
    }));
    // 射流中随流前冲的等离子微粒，带短拖尾
    c.jets = spawn(c.fork('jets'), 18, (r) => {
      const a = -Math.PI / 2 + r.range(-0.4, 0.4), v = r.range(1.3, 2.6);
      return {
        delay: r.range(0.4, 0.56), life: r.range(0.28, 0.5), x: 0, y: 0.45,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 0.6, tw: r.range(9, 18), ph: r.range(0, Math.PI * 2),
      };
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), col2 = c.color('color2');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口：画面中心偏左，随方向旋转
    const T0 = 0.4; // 蓄能结束时刻
    const fr = c.rngAt(c.frame);
    if (t < T0) {
      // 蓄能：粒子螺旋汇聚 + 收缩的环
      const ch = t / T0, k = 1 - ease.inQuad(ch);
      for (const m of c.motes) {
        const a = m.a + m.spin * ch, d = (m.d + 0.22) * p.charge * k + 0.03, d2 = d + 0.07 * k + 0.02;
        const x = ox + Math.cos(a) * d, y = oy + Math.sin(a) * d;
        s.line(x, y, ox + Math.cos(a) * d2, oy + Math.sin(a) * d2, m.w, col, smoothstep(0, 0.2, ch), true, 0.9);
        // 汇聚粒子的亮头，接近炮口时更亮
        const head = smoothstep(0, 0.25, ch) * (0.35 + 0.65 * ch);
        s.glow(x, y, m.w * 1.6, mix(col, core, 0.5), head * (0.5 + 0.3 * Math.sin(t * 30 + m.ph)), 2);
      }
      for (let i = 0; i < 3; i++) {
        const kk = clamp((ch - i * 0.24) / 0.62);
        if (kk <= 0 || kk >= 1) continue;
        s.ring(ox, oy, (0.14 + 0.3 * p.charge) * (1 - ease.inQuad(kk)) + 0.02, 0.035, col, smoothstep(0, 0.15, kk) * (0.55 + 0.4 * kk), 0.7);
      }
      const r = c.rngAt(c.frame * 8 + 5); // 蓄能时的小电弧
      for (let i = 0; i < 2; i++) {
        const a = r.angle(), d = 0.12 + 0.14 * p.charge * k;
        drawBolt(s, boltPath(r, ox, oy, ox + Math.cos(a) * d, oy + Math.sin(a) * d, 0.3, 3), 0.045, col2, core, 0.4 + 0.6 * ch);
      }
      // 炮口处正在成形的亮核，随帧颤动
      const puls = 0.85 + 0.15 * Math.sin(t * 46 + fr.next() * 6);
      if (ch > 0.04) s.glow(ox, oy, 0.2 + 0.2 * ch, col, 0.5 * ch, 2);
      s.glow(ox, oy, 0.08 + 0.14 * ch, core, (0.3 + 0.7 * ch) * puls, 2);
      s.glint(ox, oy, 0.18 * ch, core, ch * puls * 0.8, fr.next() * Math.PI);
      return;
    }
    // 喷射：等离子射流（头部圆钝的锥形）
    const jet = smoothstep(T0 - 0.06, T0 + 0.02, t) * (1 - smoothstep(0.6, 0.95, t));
    const L = p.length * (0.3 + 0.7 * ease.outCubic(clamp((t - T0 + 0.06) / 0.22)));
    if (jet <= 0.04) return;
    const W = 0.145;
    s.each((x, y, px, py) => {
      const rx = x - ox, ry = y - oy;
      const al = rx * cd + ry * sd, u = al / L;
      if (u <= 0 || u >= 1) return;
      const ac = -rx * sd + ry * cd;
      const n = noise.n2(al * 6 - t * 24, ac * 9 + 5);
      const w = W * (0.4 + 0.6 * Math.sqrt(u)) * Math.sqrt(1 - u * u * u * u);
      const e = Math.abs(ac) / (w * (0.7 + 0.6 * n) + 1e-4);
      if (e >= 1) return;
      const h = Math.pow(1 - e, 1.2) * (0.55 + 0.9 * n) * jet * 1.45;
      // 轴心高温丝带
      const hot = Math.max(0, 1 - e * 2.6) * (1 - u) * jet * 0.55;
      if (h + hot > 0.02) s.heatPx(px, py, h + hot);
    });
    s.heatGlow(ox, oy, 0.16, 1.5 * jet, 1);
    s.emit(energyRamp(col, core), false, 0.95);
    // 沿射流分布的激波节点：几个明亮的环
    for (let i = 1; i <= 3; i++) {
      const u = i / 4, d = L * u, rr = W * (0.5 + 0.5 * u);
      const a = jet * (0.35 - 0.08 * i) * (0.75 + 0.25 * fr.next());
      if (a > 0.02) {
        s.ring(ox + cd * d, oy + sd * d, rr * 0.6, 0.022, mix(col, core, 0.5), a, 0.7);
        s.glow(ox + cd * d, oy + sd * d, rr * 0.45, core, a * 0.7, 2);
      }
    }
    // 电弧：从炮口与射流侧缘窜出，每帧重新随机
    const na = Math.max(0, Math.round(p.arcs));
    for (let i = 0; i < na; i++) {
      const r = c.rngAt(c.frame * 8 + i);
      const ax = ox + cd * L * r.range(0, 0.35), ay = oy + sd * L * r.range(0, 0.35);
      const a0 = dir + r.range(-0.6, 0.6), d0 = r.range(0.03, 0.18);
      const a1 = dir + r.range(-0.8, 0.8), d1 = r.range(0.3, 1) * L;
      const pts = boltPath(r, ax + Math.cos(a0) * d0, ay + Math.sin(a0) * d0, ox + Math.cos(a1) * d1, oy + Math.sin(a1) * d1, 0.2, 3);
      drawBolt(s, pts, 0.045, col2, core, jet * 0.85);
    }
    // 射流粒子：前冲的微光与火星
    eachParticle(c.jets, t, (sp, st) => {
      const tw = 0.45 + 0.55 * Math.sin(st.age * sp.tw + sp.ph);
      const a = (1 - st.age) * tw * jet;
      if (a <= 0.01) return;
      s.line(st.x, st.y, st.x - sp.vx * 0.03, st.y - sp.vy * 0.03, 0.022, mix(col, core, 0.5), a, true, 0.85);
      if (tw > 0.68) s.glint(st.x, st.y, 0.03, core, a * 0.8, st.age * 6);
    });
    // 炮口释放环
    if (t > T0 - 0.02 && t < 0.8) {
      const u = clamp((t - T0 + 0.02) / 0.4);
      s.ring(ox, oy, 0.06 + 0.42 * ease.outCubic(u), 0.028 + 0.03 * u, col2, (1 - u) * 0.55 * jet, 0.65);
      s.ring(ox, oy, 0.04 + 0.3 * ease.outCubic(u), 0.02, core, (1 - u) * 0.4 * jet, 0.65);
    }
    s.glow(ox + cd * 0.15, oy + sd * 0.15, 0.5, col, 0.4 * jet, 2);
    // 余辉电离雾：射流末端缓缓散开
    const haze = pulse(t, 0.55, 0.7, 0.8, 1);
    if (haze > 0.01) {
      for (let i = 0; i < 3; i++) {
        const a = dir + (i - 1) * 0.4;
        s.puff(ox + cd * L * 0.75 + Math.cos(a) * 0.08, oy + sd * L * 0.75 + Math.sin(a) * 0.08, 0.09 + 0.05 * haze, scale(col2, 0.8), haze * 0.12, 0.5, i * 3.1 + t * 2, 0.4, true);
      }
    }
  },
});

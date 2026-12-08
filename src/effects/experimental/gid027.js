import { defineEffect, TAU, smoothstep, spawn, energyRamp, mix, boltPath, drawBolt } from '../../core/index.js';

// GID-027 等离子涡流：双段螺旋臂差速旋转 + 内缘亮环 + 微电弧 + 环绕炽粒
// 螺旋臂 = 刚体整圈旋转（cos 相位整周期）→ 循环无缝。

export default defineEffect({
  id: 'exp.027',
  name: 'GID-027 等离子涡流',
  category: 'experimental',
  desc: '等离子涡流：双段螺旋臂差速旋转、内缘亮环、微电弧与环绕炽粒，可循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#4db8ff', hot: '#eaf6ff', embers: 14, arcs: 3, coreGlow: 1 },
  schema: [
    { key: 'color', label: '等离子色', type: 'color' },
    { key: 'hot', label: '炽热亮色', type: 'color' },
    { key: 'embers', label: '环绕炽粒数', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'arcs', label: '微电弧数', type: 'int', min: 0, max: 6, step: 1 },
    { key: 'coreGlow', label: '核心亮度', type: 'range', min: 0.2, max: 2, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.28 },
  init(c) {
    c.ember = spawn(c.fork('embers'), Math.max(0, Math.round(c.p.embers)), (r) => ({
      r: r.range(0.18, 0.78), a: r.angle(), w: r.range(0.5, 1) < 0.5 ? 1 : 2,
      size: r.range(0.01, 0.024), b: r.range(0.4, 1), f: r.int(2, 4), ph: r.range(0, 1),
    }));
    c.arcPts = spawn(c.fork('arcs'), 4, (r) => ({ a1: r.angle(), a2: r.angle(), ph: r.range(0, 1) }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), hot = c.color('hot');
    const rampP = energyRamp(col, hot);

    // 等离子体场：内外两套螺旋臂 + 内缘亮环 + 高频微闪
    s.each((x, y, px, py) => {
      const r = Math.hypot(x, y);
      if (r < 0.02 || r > 0.95) return;
      const a = Math.atan2(y, x);
      const lr = Math.log(r + 0.06);
      const arm1 = Math.pow(0.5 + 0.5 * Math.cos(3 * a - 10 * lr - TAU * 2 * t), 2.5);
      const arm2 = Math.pow(0.5 + 0.5 * Math.cos(5 * a + 15 * lr - TAU * 3 * t + 1.7), 3);
      const env = smoothstep(0.05, 0.22, r) * (1 - smoothstep(0.68, 0.95, r));
      const flick = 0.75 + 0.25 * Math.sin(TAU * 3 * t + r * 16 - a * 2);
      const rim = Math.exp(-Math.pow((r - 0.11) / 0.045, 2));
      const v = (env * (0.45 * arm1 + 0.65 * arm2) * flick + rim * env * 0.9) * 1.1;
      if (v > 0.01) s.heatPx(px, py, v);
    });
    s.emit(rampP, true, 1.15);

    // 眼部核心
    const cg = p.coreGlow;
    s.glow(0, 0, 0.11, hot, (0.9 + 0.25 * Math.sin(TAU * 4 * t)) * cg, 2.4);
    s.ring(0, 0, 0.09, 0.018, col, 0.55, 0.6);
    s.glint(0, 0, 0.07, hot, 0.7 * cg, t * TAU);

    // 眼壁微电弧（每 2 帧换形状）
    const nArc = Math.round(p.arcs);
    if (nArc > 0) {
      const rng = c.rngAt(c.frame % 2);
      for (let i = 0; i < nArc; i++) {
        const cfg = c.arcPts[i % c.arcPts.length];
        const a1 = cfg.a1 + Math.sin(TAU * (2 * t + cfg.ph)) * 0.4;
        const a2 = cfg.a2 + Math.sin(TAU * (2 * t + cfg.ph + 0.3)) * 0.4;
        const r1 = 0.16 + 0.1 * Math.sin(TAU * t + cfg.ph);
        const r2 = 0.3 + 0.12 * Math.cos(TAU * t + cfg.ph);
        const pts = boltPath(rng, Math.cos(a1) * r1, Math.sin(a1) * r1, Math.cos(a2) * r2, Math.sin(a2) * r2, 0.2, 3);
        drawBolt(s, pts, 0.02, col, hot, 0.7 * (0.5 + 0.5 * Math.sin(TAU * (4 * t + cfg.ph))));
      }
    }

    // 环绕炽粒：整圈数轨道 + 拖尾
    for (const e of c.ember) {
      const a = e.a + t * TAU * e.w;
      const x = Math.cos(a) * e.r, y = Math.sin(a) * e.r;
      const tw = 0.6 + 0.4 * Math.sin(TAU * (e.f * t + e.ph));
      const c2 = mix(col, hot, e.r < 0.35 ? 0.6 : 0.25);
      s.line(x, y, Math.cos(a - 0.1 * e.w) * e.r, Math.sin(a - 0.1 * e.w) * e.r, e.size, c2, e.b * tw * 0.8, true, 0.5);
    }
  },
});

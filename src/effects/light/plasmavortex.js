import { defineEffect, TAU, smoothstep, spawn, energyRamp, mix, boltPath, drawBolt, clamp } from '../../core/index.js';

// GID-027 等离子涡流：双段螺旋臂差速旋转 + 反向内层 + 域扭曲蠕动 + 每帧跳动 + 环绕炽粒/火花
// 螺旋臂角度仍是整周期旋转（t*TAU*k）→ 循环无缝；噪声时间位移取整数周期 tP。

const tP = 2; // 噪声随时间流动的位移量（整数周期 → 首尾重合）

export default defineEffect({
  id: 'light.plasmavortex',
  name: '等离子涡流',
  category: 'light',
  desc: '等离子涡流：被湍流扭曲的螺旋臂、反向内层、每帧跳动的微电弧与喷溅火花，可循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#4db8ff', hot: '#eaf6ff', embers: 16, arcs: 3, coreGlow: 1, sparks: 10, turb: 0.7 },
  schema: [
    { key: 'color', label: '等离子色', type: 'color' },
    { key: 'hot', label: '炽热亮色', type: 'color' },
    { key: 'embers', label: '环绕炽粒数', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'arcs', label: '微电弧数', type: 'int', min: 0, max: 6, step: 1 },
    { key: 'coreGlow', label: '核心亮度', type: 'range', min: 0.2, max: 2, step: 0.01 },
    { key: 'sparks', label: '喷溅火花数', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'turb', label: '湍流强度', type: 'range', min: 0, max: 1.2, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.28 },
  init(c) {
    c.ember = spawn(c.fork('embers'), Math.max(0, Math.round(c.p.embers)), (r) => ({
      r: r.range(0.18, 0.82), a: r.angle(), w: r.int(1, 2),
      size: r.range(0.01, 0.024), b: r.range(0.4, 1), f: r.int(2, 5), ph: r.range(0, 1),
    }));
    c.arcPts = spawn(c.fork('arcs'), 6, (r) => ({ a1: r.angle(), a2: r.angle(), ph: r.range(0, 1) }));
    c.spark = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => ({
      r: r.range(0.12, 0.52), a: r.angle(), w: r.int(2, 4), f: r.int(3, 6),
      size: r.range(0.008, 0.02), b: r.range(0.5, 1), ph: r.range(0, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), hot = c.color('hot');
    const rampP = energyRamp(col, hot);
    const fr = c.rngAt(c.frame); // 每帧独立：亮度/热点逐帧跳动
    const flick = 0.72 + 0.5 * fr.next();
    const hotA = fr.angle();
    const turb = clamp(p.turb, 0, 1.2);
    const breath = 1 + 0.035 * Math.sin(TAU * 2 * t); // 轻微呼吸缩放

    // 等离子体场：域扭曲后的双螺旋臂 + 快速反向内层 + 内缘亮环 + 每帧扫过的热点
    s.each((x, y, px, py) => {
      const w1 = noise.pfbm2(x * 2.1 + 4.3, y * 2.1 + 1.7 - t * tP, tP, 3) - 0.5;
      const w2 = noise.pfbm2(x * 2.1 + 9.1, y * 2.1 + 7.3 + t * tP, tP, 3) - 0.5;
      const xx = (x + w1 * 0.24 * turb) / breath;
      const yy = (y + w2 * 0.24 * turb) / breath;
      const r = Math.hypot(xx, yy);
      if (r < 0.02 || r > 0.95) return;
      const a = Math.atan2(yy, xx);
      const lr = Math.log(r + 0.06);
      const arm1 = Math.pow(0.5 + 0.5 * Math.cos(3 * a - 10 * lr - TAU * 2 * t), 2.5);
      const arm2 = Math.pow(0.5 + 0.5 * Math.cos(5 * a + 15 * lr - TAU * 3 * t + 1.7), 3);
      const arm3 = Math.pow(0.5 + 0.5 * Math.cos(7 * a + 19 * lr + TAU * 4 * t + 0.9), 4); // 内层快反向
      const env = smoothstep(0.05, 0.22, r) * (1 - smoothstep(0.66, 0.95, r));
      const flick2 = 0.72 + 0.28 * Math.sin(TAU * 3 * t + r * 16 - a * 2);
      const rim = Math.exp(-Math.pow((r - 0.11) / 0.045, 2));
      const hs = Math.pow(0.5 + 0.5 * Math.cos(a - hotA), 6) * smoothstep(0.24, 0.6, r) * smoothstep(0.9, 0.55, r);
      const v = (env * (0.4 * arm1 + 0.6 * arm2 + 0.28 * arm3) * flick2 + rim * env * 0.85 + hs * 0.25) * flick;
      if (v > 0.01) s.heatPx(px, py, v);
    });
    s.emit(rampP, true, 1.05);

    // 噪声抖动 + 逐帧闪动的核心
    const jx = (noise.n3(Math.cos(t * TAU) * 2.6 + 5.1, Math.sin(t * TAU) * 2.6 + 5.1, 1.3) - 0.5) * 0.025;
    const jy = (noise.n3(Math.cos(t * TAU) * 2.6 + 1.7, Math.sin(t * TAU) * 2.6 + 9.3, 4.7) - 0.5) * 0.025;
    const cg = clamp(p.coreGlow, 0.2, 2);
    s.glow(jx, jy, 0.11, hot, (0.85 + 0.3 * Math.sin(TAU * 4 * t)) * cg * flick, 2.4);
    s.ring(jx, jy, 0.09 * (1 + 0.04 * Math.sin(TAU * 4 * t)), 0.018, col, 0.5 * flick, 0.6);
    s.glint(jx, jy, 0.07, hot, (0.6 + 0.35 * fr.next()) * cg, fr.angle());

    // 眼壁微电弧：每帧重新折线（离散换形）
    const nArc = Math.max(0, Math.min(6, Math.round(p.arcs)));
    if (nArc > 0) {
      const rng = c.rngAt(c.frame);
      for (let i = 0; i < nArc; i++) {
        const cfg = c.arcPts[i % c.arcPts.length];
        const a1 = cfg.a1 + Math.sin(TAU * (2 * t + cfg.ph)) * 0.4 + (rng.next() - 0.5) * 0.25;
        const a2 = cfg.a2 + Math.sin(TAU * (2 * t + cfg.ph + 0.3)) * 0.4 + (rng.next() - 0.5) * 0.25;
        const r1 = 0.16 + 0.1 * Math.sin(TAU * t + cfg.ph) + rng.range(-0.02, 0.02);
        const r2 = 0.3 + 0.12 * Math.cos(TAU * t + cfg.ph) + rng.range(-0.03, 0.03);
        const pts = boltPath(rng, Math.cos(a1) * r1, Math.sin(a1) * r1, Math.cos(a2) * r2, Math.sin(a2) * r2, 0.24, 3);
        const al = 0.65 * flick * (0.45 + 0.55 * Math.sin(TAU * (4 * t + cfg.ph)));
        drawBolt(s, pts, 0.018, col, hot, al);
      }
    }

    // 环绕炽粒：整数圈轨道 + 每帧明灭 + 短拖尾
    for (const e of c.ember) {
      const a = e.a + t * TAU * e.w;
      const rr = e.r * (1 + 0.04 * Math.sin(TAU * (2 * t + e.ph)));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const tw = 0.55 + 0.45 * Math.sin(TAU * (e.f * t + e.ph));
      const fl = 0.35 + 0.9 * fr.next();
      const c2 = mix(col, hot, e.r < 0.35 ? 0.6 : 0.25);
      s.line(x, y, Math.cos(a - 0.12 * e.w) * rr, Math.sin(a - 0.12 * e.w) * rr, e.size, c2, clamp(e.b * tw * fl * 0.8, 0, 1), true, 0.5);
      if (fl > 1.02) s.glint(x, y, e.size * 2.4, hot, (fl - 1) * 0.7, a);
    }

    // 内圈喷溅火花：更快、更短、逐帧随机闪烁
    for (const sp of c.spark) {
      const a = sp.a + t * TAU * sp.w;
      const rr = sp.r * (1 + 0.09 * Math.sin(TAU * (sp.f * t + sp.ph)));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const fl = 0.25 + 1.1 * fr.next();
      const c2 = mix(col, hot, 0.7);
      s.line(x, y, Math.cos(a - 0.16 * sp.w) * rr, Math.sin(a - 0.16 * sp.w) * rr, sp.size, c2, clamp(sp.b * fl, 0, 1), true, 0.6);
      if (fl > 1.0) s.glow(x, y, 0.026, hot, 0.4 * sp.b, 2);
    }
  },
});

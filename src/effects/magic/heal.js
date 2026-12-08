import { defineEffect, TAU, fract, spawn } from '../../core/index.js';

// 治疗光环：柔和的地面光环 + 摇摆上升的十字形粒子
// 增强：双层脉动环、旋转虚线刻度、上升治疗微粒与十字拖尾/闪光。
export default defineEffect({
  id: 'magic.heal',
  name: '治疗光环',
  category: 'magic',
  desc: '柔和的地面光环，带摇摆上升的十字形治疗粒子',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#5cf2a0', core: '#ffffff', count: 8, radius: 0.62, motes: 16 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'count', label: '十字数', type: 'int', min: 1, max: 20, step: 1 },
    { key: 'radius', label: '光环半径', type: 'range', min: 0.3, max: 0.85, step: 0.01 },
    { key: 'motes', label: '治疗微粒', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.3 },
  init(c) {
    c.cross = spawn(c.fork('cross'), Math.round(c.p.count), (r) => ({
      x: r.range(-0.62, 0.62), ph: r.next(), amp: r.range(0.05, 0.11), sw: r.int(1, 2), size: r.range(0.16, 0.22),
    }));
    // 细小的上升光点：补充十字之间的空隙
    c.motes = spawn(c.fork('motes'), Math.max(0, Math.round(c.p.motes)), (r) => ({
      x: r.range(-0.7, 0.7), ph: r.next(), size: r.range(0.025, 0.055), sway: r.range(0.02, 0.07),
      sw: r.int(1, 3), b: r.range(0.5, 1), tw: r.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, P = 4;
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    const beat2 = 0.5 + 0.5 * Math.sin(t * TAU + 1.4);
    const fr = c.rngAt(c.frame * 53 + 11);
    // 地面光环：柔边环带 + 内部淡光，环上噪声缓慢流动
    s.eachIn(0, 0, R + 0.2, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      const band = Math.max(0, 1 - Math.abs(d - R) / 0.11);
      const inner = Math.max(0, 1 - d / R);
      const a = Math.atan2(y, x);
      const n = noise.pfbm2(Math.cos(a) * 2 + 5, Math.sin(a) * 2 + 5 - t * P, P, 2);
      const v = band * band * (0.45 + 0.6 * n) * (0.7 + 0.3 * beat) + inner * inner * 0.3 * (0.6 + 0.4 * beat);
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      const k = band * band * band * (0.5 + 0.5 * n) * 0.8;
      if (k > 0.02) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, k));
    });
    // 第二道内环：与主环反相呼吸
    s.ring(0, 0, R * 0.66, 0.035, col, 0.25 + 0.35 * beat2, 0.6);
    s.ring(0, 0, R * 0.66, 0.014, core, 0.15 + 0.25 * beat2, 0.6);
    // 向外扩散的呼吸波纹：fract 保证首尾无缝
    for (let k = 0; k < 2; k++) {
      const u = fract(t + k * 0.5);
      const rr = R * (0.28 + 0.78 * u);
      const al = Math.sin(u * Math.PI) * 0.26 * (0.6 + 0.4 * beat);
      s.ring(0, 0, rr, 0.026 * (1 - 0.5 * u), core, al, 0.65);
    }
    // 环上旋转刻度：逐帧明灭
    for (let i = 0; i < 12; i++) {
      const a = t * TAU + (i / 12) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const fl = 0.3 + 0.75 * fr.next();
      s.line(ca * (R - 0.04), sa * (R - 0.04), ca * (R + 0.045), sa * (R + 0.045), 0.02, i % 3 === 0 ? core : col, 0.55 * fl, true);
    }
    // 中心微光：柔和的竖向光晕
    s.glow(0, 0, R * 0.52, col, 0.1 + 0.07 * beat, 2);
    // 十字粒子：每个循环上升一次，摇摆整数个周期 → 无缝
    for (const cr of c.cross) {
      const u = fract(t + cr.ph);
      const al = Math.sin(u * Math.PI);
      const sz = cr.size * (0.7 + 0.3 * al);
      const x = cr.x * (0.55 + 0.45 * al) + Math.sin((u * cr.sw + cr.ph) * TAU) * cr.amp;
      const y = 0.78 - u * 1.56;
      // 上升拖尾
      s.line(x, y + sz * 1.4, x, y + sz * 0.35, sz * 0.16, col, al * 0.3, true, 0.85);
      s.glow(x, y, sz * 0.95, col, al * 0.42, 2);
      s.rect(x, y, sz * 0.34, sz, col, al, true);
      s.rect(x, y, sz, sz * 0.34, col, al, true);
      s.rect(x, y, sz * 0.2, sz * 0.6, core, al, true);
      s.rect(x, y, sz * 0.6, sz * 0.2, core, al, true);
      // 十字中心的星芒：逐帧闪烁
      const gf = 0.55 + 0.65 * c.rngAt(c.frame * 71 + Math.round(cr.ph * 97)).next();
      s.glint(x, y, sz * 0.5, core, al * 0.6 * gf);
    }
    // 上升治疗微粒：小光点，边升边闪
    for (const m of c.motes) {
      const u = fract(t + m.ph);
      const al = Math.sin(u * Math.PI) * m.b;
      if (al <= 0.02) continue;
      const x = m.x * (0.6 + 0.4 * al) + Math.sin((u * m.sw + m.ph) * TAU) * m.sway;
      const y = 0.72 - u * 1.5;
      const tw = 0.5 + 0.5 * Math.sin(TAU * (t * m.sw + m.ph));
      s.glow(x, y, m.size * 1.6, col, al * 0.5 * (0.6 + 0.4 * tw), 2);
      s.glint(x, y, m.size, core, al * m.tw * (0.45 + 0.35 * tw));
    }
  },
});

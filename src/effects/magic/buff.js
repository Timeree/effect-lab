import { defineEffect, TAU, fract, spawn } from '../../core/index.js';

// 增益光环：向上升腾的 V 形箭头 + 脉动的地面光环
// 增强：上升火星、外圈符文刻度、反向虚线内环、扩散脉冲环与箭头星芒。
export default defineEffect({
  id: 'magic.buff',
  name: '增益光环',
  category: 'magic',
  desc: '向上升腾的 V 形箭头，脚下是脉动的地面光环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#ffb84d', core: '#ffffff', count: 4, radius: 0.6, sparks: 18 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'count', label: '箭头数', type: 'int', min: 1, max: 8, step: 1 },
    { key: 'radius', label: '光环半径', type: 'range', min: 0.3, max: 0.75, step: 0.01 },
    { key: 'sparks', label: '上升火星', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => ({
      x: r.range(-0.72, 0.72), ph: r.range(0, 1), amp: r.range(0.02, 0.07), sw: r.int(1, 3),
      size: r.range(0.025, 0.06), b: r.range(0.4, 1), tw: r.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, n = Math.max(1, Math.round(p.count));
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    const fr = c.rngAt(c.frame * 47 + 13);
    // 地面光环：脉动 + 柔和光池
    s.glow(0, 0, R * 1.15, col, 0.26 + 0.2 * beat, 1.6);
    s.glow(0, 0, R * 0.72, core, 0.08 + 0.06 * beat, 2);
    s.ring(0, 0, R, 0.07, col, 0.5 + 0.5 * beat, 0.6);
    s.ring(0, 0, R, 0.03, core, 0.35 + 0.5 * beat, 0.6);
    s.ring(0, 0, R * 0.66, 0.045, col, 0.25 + 0.35 * beat, 0.6);
    // 外圈符文刻度：缓慢旋转、逐帧明灭（整数圈 → 无缝）
    for (let i = 0; i < 16; i++) {
      const a = t * TAU + (i / 16) * TAU;
      const ca = Math.cos(a), sa = Math.sin(a);
      const flk = 0.3 + 0.75 * fr.next();
      const r0 = R + 0.045, r1 = R + 0.095;
      s.line(ca * r0, sa * r0, ca * r1, sa * r1, 0.022, i % 4 === 0 ? core : col, (0.3 + 0.45 * beat) * flk, true);
    }
    // 反向旋转的内层虚线弧
    for (let i = 0; i < 8; i++) {
      const a0 = -t * TAU + (i / 8) * TAU;
      s.arc(0, 0, R * 0.82, 0.018, a0, a0 + 0.5, col, 0.24 * (0.4 + 0.6 * fr.next()), 0.5);
    }
    // 向外扩散的脉冲环：fract 保证首尾无缝
    for (let k = 0; k < 2; k++) {
      const u = fract(t + k * 0.5);
      const rr = R * (0.42 + 0.68 * u);
      const al = Math.sin(u * Math.PI) * 0.28 * (0.6 + 0.4 * beat);
      s.ring(0, 0, rr, 0.028 * (1 - 0.45 * u), core, al, 0.65);
    }
    // V 形箭头：每个循环上升一次，相位依次错开 → 无缝
    for (let i = 0; i < n; i++) {
      const u = fract(t + i / n);
      const al = Math.sin(u * Math.PI);
      if (al <= 0.03) continue;
      const y = 0.42 - u * 1.12, w = 0.23 * (0.75 + 0.25 * al);
      // 上升拖尾
      s.line(0, y + 0.34, 0, y + 0.1, 0.028, core, al * 0.28, true, 0.9);
      s.glow(0, y - 0.06, w * 0.7, col, al * 0.35, 2);
      s.line(-w, y + 0.07, 0, y - 0.11, 0.085, col, al, true);
      s.line(w, y + 0.07, 0, y - 0.11, 0.085, col, al, true);
      s.line(-w, y + 0.07, 0, y - 0.11, 0.032, core, al * 0.75, true);
      s.line(w, y + 0.07, 0, y - 0.11, 0.032, core, al * 0.75, true);
      // 箭头尖端的星芒：逐帧闪烁
      const gf = 0.4 + 0.7 * fr.next();
      s.glint(0, y - 0.11, 0.08 + 0.03 * al, core, al * 0.65 * gf);
      // 两侧细小火星
      s.glow(-w, y + 0.07, 0.05, col, al * 0.35, 2);
      s.glow(w, y + 0.07, 0.05, col, al * 0.35, 2);
    }
    // 上升火星：随箭头向上升腾
    for (const sp of c.sparks) {
      const u = fract(t + sp.ph);
      const al = Math.sin(u * Math.PI) * sp.b;
      if (al <= 0.02) continue;
      const x = sp.x * (0.6 + 0.4 * al) + Math.sin((u * sp.sw + sp.ph) * TAU) * sp.amp;
      const y = 0.46 - u * 1.28;
      const tw = 0.5 + 0.5 * Math.sin(TAU * (t * sp.sw + sp.ph));
      s.line(x, y + 0.1, x, y, sp.size * 0.4, col, al * 0.4, true, 0.8);
      s.glow(x, y, sp.size, col, al * 0.55, 2);
      if (sp.size > 0.045) s.glint(x, y, sp.size * 0.8, core, al * sp.tw * (0.5 + 0.4 * tw), u * 3);
    }
  },
});

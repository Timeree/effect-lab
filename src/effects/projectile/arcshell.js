import { defineEffect, TAU, spawn, mix, clamp, boltPath, drawBolt } from '../../core/index.js';

// 电弧炮弹：弹头朝上，电浆弹体被高频电弧包裹，尾部向下甩出电离束
export default defineEffect({
  id: 'projectile.arcshell',
  name: '电弧炮弹',
  category: 'projectile',
  desc: '弹头朝上、被高频电弧包裹的电浆炮弹，尾部向下甩出噼啪电离束',
  loop: true,
  fps: 16,
  frames: 12,
  params: { color: '#4da3ff', core: '#ffffff', accent: '#7cf0ff', bulk: 0.15, trail: 0.75, arcs: 6, sparks: 18 },
  schema: [
    { key: 'color', label: '电浆色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '电弧色', type: 'color' },
    { key: 'bulk', label: '弹体大小', type: 'range', min: 0.08, max: 0.24, step: 0.01 },
    { key: 'trail', label: '拖尾长度', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'arcs', label: '电弧数', type: 'int', min: 0, max: 10, step: 1 },
    { key: 'sparks', label: '火花数', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 26, (r) => ({
      ph: r.range(0, 1), x: r.range(-0.34, 0.34), sz: r.range(0.01, 0.026), b: r.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const R = clamp(p.bulk, 0.06, 0.28);
    const T = clamp(p.trail, 0.15, 1.2) * 0.72;
    const cx = 0, tailY = R * 0.5, tipY = tailY - R * 2.9;
    const cy = (tipY + tailY) * 0.55;
    const fr = c.rngAt(c.frame * 61 + 7);
    const flick = 0.55 + 0.45 * fr.next();
    // 电离拖尾：向下的能量带
    for (let i = 0; i < 20; i++) {
      const u = i / 19;
      const y = tailY + u * T;
      const x = cx + Math.sin(u * 9 - t * TAU * 3) * R * 0.22 * u;
      const rr = R * (0.85 - u * 0.7);
      s.glow(x, y, rr, mix(col, acc, 0.5), Math.pow(1 - u, 1.8) * 0.45 * flick, 2);
    }
    // 弹体
    for (let i = 0; i < 10; i++) {
      const u = i / 9;
      const y = tailY - u * (tailY - tipY);
      s.glow(cx, y, R * (0.8 - 0.5 * u * u), mix(col, core, 0.3 + 0.4 * u), 0.4 + 0.3 * u, 2);
    }
    s.glow(cx, cy, R * 1.5, core, 0.4 * flick, 2.2);
    s.glint(cx, tipY - R * 0.1, R * 0.85, core, 0.8 * flick, 0);
    // 包裹电弧：每帧重新生成
    const na = Math.round(clamp(p.arcs, 0, 10));
    for (let i = 0; i < na; i++) {
      const r = c.rngAt(c.frame * 131 + i * 17);
      const a0 = r.range(0, TAU);
      const a1 = a0 + r.range(-1.4, 1.4);
      const d0 = R * 1.0, d1 = R * r.range(1.8, 3.0);
      const pts = boltPath(r, cx + Math.cos(a0) * d0, cy + Math.sin(a0) * d0, cx + Math.cos(a1) * d1, cy + Math.sin(a1) * d1, 0.16, 3);
      drawBolt(s, pts, 0.04, col, core, 0.6 + 0.4 * r.next());
    }
    // 向下拖出的电弧
    for (let i = 0; i < 3; i++) {
      const r = c.rngAt(c.frame * 211 + i * 29);
      const x0 = cx + r.range(-R * 0.6, R * 0.6), x1 = x0 + r.range(-0.25, 0.25);
      const pts = boltPath(r, x0, tailY, x1, tailY + T * r.range(0.6, 1.0), 0.18, 3);
      drawBolt(s, pts, 0.026, acc, core, 0.45 + 0.3 * r.next());
    }
    // 火花：向下飘散
    const n = Math.round(clamp(p.sparks, 0, 30));
    for (let i = 0; i < n; i++) {
      const e = c.sparks[i];
      const u = (t + e.ph) % 1;
      const y = tailY + u * (T + R);
      const x = cx + e.x * (1 - u * 0.4);
      const al = Math.sin(u * Math.PI) * e.b * (0.5 + 0.5 * fr.next());
      if (al <= 0.02) continue;
      s.line(x, y - 0.05, x, y, e.sz * 0.75, col, al * 0.6, true, 0.8);
      s.glow(x, y, e.sz * 1.5, acc, al * 0.5, 2);
    }
  },
});

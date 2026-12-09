import { defineEffect, TAU, spawn, mix, clamp } from '../../core/index.js';

// 追踪炮弹：弹头朝上，推进器向下喷火，前方锁定准星旋转，弹道轻微蛇形
export default defineEffect({
  id: 'projectile.homingshell',
  name: '追踪炮弹',
  category: 'projectile',
  desc: '弹头朝上的追踪炮弹：推进器向下喷火，前方锁定准星旋转，弹道轻微蛇形',
  loop: true,
  fps: 14,
  frames: 12,
  params: { color: '#ff9d4d', core: '#fff4c8', accent: '#5cf2ff', bulk: 0.15, trail: 0.8, sparks: 18, lock: 1 },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '准星色', type: 'color' },
    { key: 'bulk', label: '弹体大小', type: 'range', min: 0.08, max: 0.24, step: 0.01 },
    { key: 'trail', label: '尾焰长度', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'lock', label: '锁定准星', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.32 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 26, (r) => ({
      ph: r.range(0, 1), x: r.range(-0.28, 0.28), sz: r.range(0.01, 0.026), b: r.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const R = clamp(p.bulk, 0.06, 0.28);
    const T = clamp(p.trail, 0.15, 1.2) * 0.72;
    const lock = clamp(p.lock);
    const cx = 0, tailY = R * 0.55, tipY = tailY - R * 2.8;
    const sway = Math.sin(t * TAU * 2) * 0.05;
    const fr = c.rngAt(c.frame * 37 + 13);
    const flick = 0.55 + 0.45 * fr.next();
    // 尾焰：向下的火舌
    for (let i = 0; i < 22; i++) {
      const u = i / 21;
      const y = tailY + u * T;
      const rr = R * (0.85 - u * 0.72) * (0.85 + 0.3 * fr.next());
      const al = Math.pow(1 - u, 1.6) * flick * 0.6;
      s.glow(cx + sway * u, y, rr, mix(col, core, u * 0.15), al, 2);
      if (i % 4 === 0) s.glow(cx + sway * u, y, rr * 0.5, core, al * 0.7, 2.2);
    }
    // 弹体（竖向胶囊）
    s.line(cx, tailY + R * 0.5, cx, tipY, R * 0.7, mix(col, core, 0.35), 0.85, true, 0.25);
    s.line(cx, tailY + R * 0.3, cx, tipY - R * 0.1, R * 0.32, core, 0.7, true, 0.3);
    s.disc(cx, tipY, R * 0.3, core, 0.9, 0.5, true);
    // 左右尾翼（向斜下展开）
    s.line(cx - R * 0.3, tailY - R * 0.3, cx - R * 0.85, tailY + R * 0.55, R * 0.16, mix(col, core, 0.25), 0.75, true, 0.7);
    s.line(cx + R * 0.3, tailY - R * 0.3, cx + R * 0.85, tailY + R * 0.55, R * 0.16, mix(col, core, 0.25), 0.75, true, 0.7);
    // 锁定准星：弹头前方旋转虚线环 + 括号
    if (lock > 0.01) {
      const lx = cx + sway, ly = tipY - R * 0.55;
      const rr = R * 1.1 * (0.85 + 0.15 * Math.sin(t * TAU));
      const seg = 4;
      for (let i = 0; i < seg; i++) {
        const a0 = t * TAU + (i / seg) * TAU;
        s.arc(lx, ly, rr, 0.018, a0, a0 + (TAU / seg) * 0.5, acc, 0.7 * lock, 0.6);
      }
      s.glint(lx, ly, R * 0.6, acc, 0.7 * lock * (0.6 + 0.5 * fr.next()), 0);
      s.line(lx, ly - rr * 1.2, lx, ly - rr * 1.55, 0.014, acc, 0.6 * lock, true);
      s.line(lx, ly + rr * 1.2, lx, ly + rr * 1.55, 0.014, acc, 0.6 * lock, true);
    }
    // 火星：向下飘散
    const n = Math.round(clamp(p.sparks, 0, 30));
    for (let i = 0; i < n; i++) {
      const e = c.sparks[i];
      const u = (t + e.ph) % 1;
      const y = tailY + u * (T + R);
      const x = cx + sway * u + e.x * (1 - u * 0.4);
      const al = Math.sin(u * Math.PI) * e.b * (0.5 + 0.5 * fr.next());
      if (al <= 0.02) continue;
      s.line(x, y - 0.05, x, y, e.sz * 0.7, col, al * 0.6, true, 0.8);
      s.glow(x, y, e.sz * 1.4, mix(col, core, 0.3), al * 0.45, 2);
    }
  },
});

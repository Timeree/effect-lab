import { defineEffect, TAU, ease, spawn } from '../../core/index.js';

// 拾取闪光：拾取物品时的小环 + 上升的星屑 + 十字闪光
export default defineEffect({
  id: 'misc.pickup',
  name: '拾取闪光',
  category: 'misc',
  desc: '拾取物品时的小环、上升的星屑与十字闪光',
  fps: 18,
  frames: 14,
  params: { color: '#ffe066', core: '#ffffff', sparkles: 8 },
  schema: [
    { key: 'color', label: '闪光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'sparkles', label: '星屑数', type: 'range', min: 0, max: 20, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.sp = spawn(c.fork('sparkles'), Math.round(c.p.sparkles), (r) => {
      const delay = r.range(0, 0.25);
      return {
        delay, life: r.range(0.45, 1 - delay), x: r.range(-0.5, 0.5), y: r.range(0, 0.4),
        rise: r.range(0.45, 0.8), size: r.range(0.11, 0.19), rot: r.pick([0, Math.PI / 4]),
        tw: r.int(1, 3), ph: r.next(),
      };
    });
  },
  render(c) {
    const { s, t } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame * 23 + 7); // 逐帧闪烁抖动
    const fade = Math.pow(1 - t, 1.3);
    const grow = 0.4 + 0.6 * ease.outCubic(Math.min(1, t / 0.18));
    s.disc(0, 0, 0.42 * (1 - 0.4 * t), col, fade * 0.8, 1, true);
    const R = 0.1 + 0.4 * ease.outCubic(t); // 小环
    const R2 = 0.06 + 0.52 * ease.outCubic(Math.max(0, (t - 0.12) / 0.88)); // 稍晚扩散的第二环
    s.ring(0, 0, R, 0.055, col, fade, 0.5);
    s.ring(0, 0, R, 0.022, core, fade * 0.8, 0.5);
    s.ring(0, 0, R2, 0.028, col, Math.max(0, fade * 0.45 - 0.05), 0.6);
    // 旋转的细光芒（转动半圈，单次特效无需闭合）
    const rot = -t * Math.PI;
    for (let k = 0; k < 4; k++) {
      const a = rot + (k / 4) * TAU;
      const r0 = 0.14 + 0.16 * grow, r1 = r0 + 0.12 * (1 - 0.5 * t);
      s.line(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1, 0.018, col, fade * 0.4, true, 0.8);
    }
    const L = 0.62 * grow * (1 - 0.75 * t); // 十字闪光
    const gf = Math.pow(1 - t, 1.8);
    s.glint(0, 0, L * (0.9 + 0.2 * fr.next()), col, gf, 0, 0.1);
    s.glint(0, 0, L * 0.55, core, gf * (0.9 + 0.2 * fr.next()), 0, 0.22);
    for (const sp of c.sp) {
      const age = (t - sp.delay) / sp.life;
      if (!(age >= 0 && age < 1)) continue;
      const tw = 0.5 + 0.5 * Math.sin(age * TAU * sp.tw + sp.ph * TAU);
      const a = Math.min(1, age / 0.15) * Math.pow(1 - age, 0.6) * (0.5 + 0.5 * tw) * (0.8 + 0.35 * fr.next());
      const x = sp.x * (1 - 0.3 * age), y = sp.y - sp.rise * ease.outQuad(age);
      const sz = sp.size * (0.5 + 0.5 * tw);
      // 星屑下方拖一小段渐隐的尾迹
      s.line(x, y, x, y + sz * 1.6, sz * 0.4, col, a * 0.45, true, 0.9);
      s.glint(x, y, sz, col, a, sp.rot, 0.14);
      s.glint(x, y, sz * 0.5, core, a, sp.rot, 0.3);
    }
  },
});

import { defineEffect, TAU, clamp, fract, spawn } from '../../core/index.js';

// GID-045 斜雨：斜向雨丝横贯画面，落到下缘时迸出细碎水花，整循环无缝
export default defineEffect({
  id: 'exp.045',
  name: 'GID-045 斜雨',
  category: 'experimental',
  desc: '斜向雨丝横扫画面，落点溅起一圈细碎水花，可满屏平铺循环',
  loop: true,
  bleed: true,
  fps: 16,
  frames: 20,
  params: {
    color: '#a8dcff', splash: '#d8f4ff',
    count: 48, slant: 0.38, length: 0.34, glow: 0.5,
  },
  schema: [
    { key: 'color', label: '雨丝色', type: 'color' },
    { key: 'splash', label: '水花色', type: 'color' },
    { key: 'count', label: '雨量', type: 'int', min: 8, max: 90, step: 1 },
    { key: 'slant', label: '倾斜', type: 'range', min: -0.8, max: 0.8, step: 0.01 },
    { key: 'length', label: '雨丝长度', type: 'range', min: 0.08, max: 0.7, step: 0.01 },
    { key: 'glow', label: '辉光', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.16 },
  init(c) {
    const n = clamp(Math.round(c.p.count), 0, 90);
    c.drops = spawn(c.fork('rain'), n, (r) => ({
      x: r.range(-1.2, 1.2),
      ph: r.next(),
      turns: r.int(1, 2),
      len: r.range(0.6, 1.5),
      w: r.range(0.014, 0.03),
      a: r.range(0.28, 0.62),
      fat: r.range(0, 1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), sp = c.color('splash');
    const slant = clamp(p.slant, -0.8, 0.8);
    const lenBase = clamp(p.length, 0.08, 0.7);
    const glow = clamp(p.glow, 0, 1);
    const dirLen = Math.hypot(slant, 1);
    const nx = slant / dirLen, ny = 1 / dirLen;
    const travel = 2.45; // 从画面外上方落到下方
    const hitY = 0.94; // 落地线
    const hitU = (hitY + 1.2) / (travel + 0.1); // 到达落地线时的相位
    for (const d of c.drops) {
      const u = fract(t * d.turns + d.ph);
      const y = -1.2 + u * (travel + 0.1);
      const x = d.x + slant * (y + 1.2) * 0.72;
      const len = lenBase * d.len;
      const tx = x - nx * len, ty = y - ny * len;
      const fl = 0.72 + 0.28 * Math.sin((u * 3 + d.ph) * TAU);
      const a = d.a * fl;
      if (y > -1.25 && y < 1.3) {
        if (glow > 0) s.line(tx, ty, x, y, d.w * 3.2, col, a * glow * 0.28, true, 0.9, 0.6);
        s.line(tx, ty, x, y, d.w, col, a, true, 0.85, 0.5);
        if (glow > 0.05) s.glow(x, y, d.w * 6 + 0.02, col, a * glow * 0.3, 1.8);
      }
      // 落点水花：相位越过 hitU 后短暂出现，循环边界处自然消隐
      const sa = fract(u - hitU);
      if (sa < 0.24 && d.fat > 0.25) {
        const gx = d.x + slant * (hitY + 1.2) * 0.72;
        const k = 1 - sa / 0.24;
        const aa = d.a * k * k * 1.1;
        const rr = 0.02 + 0.13 * Math.sqrt(sa);
        s.ring(gx, hitY, rr, 0.022, sp, aa * 0.55, 0.7);
        s.line(gx - 0.015, hitY, gx - (0.04 + 0.08 * sa), hitY - 0.07 * sa, 0.018, sp, aa * 0.7, true, 0.8, 0.5);
        s.line(gx + 0.015, hitY, gx + (0.04 + 0.08 * sa), hitY - 0.07 * sa, 0.018, sp, aa * 0.7, true, 0.8, 0.5);
        s.glow(gx, hitY, 0.05 + 0.04 * sa, sp, aa * 0.35, 1.8);
      }
    }
  },
});

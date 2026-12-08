import { defineEffect, TAU, clamp, ease, mod, mix } from '../../core/index.js';

// GID-083 震屏闪白：整屏网格被冲击位移，白闪叠着冲击环反复洗屏
export default defineEffect({
  id: 'exp.083',
  name: 'GID-083 震屏闪白',
  category: 'experimental',
  desc: '冲击波命中时整屏网格错位抖动，白闪与扩散冲击环反复洗屏',
  loop: true,
  frames: 18,
  fps: 20,
  bleed: true,
  params: {
    color: '#5fd0ff', hot: '#ffffff', accent: '#ffd166',
    shake: 0.09, flash: 0.85, grid: 0.5, hits: 2,
  },
  schema: [
    { key: 'color', label: '网格色', type: 'color' },
    { key: 'hot', label: '闪白色', type: 'color' },
    { key: 'accent', label: '冲击色', type: 'color' },
    { key: 'shake', label: '震屏幅度', type: 'range', min: 0, max: 0.2, step: 0.005 },
    { key: 'flash', label: '闪白强度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'grid', label: '网格亮度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'hits', label: '闪烁次数', type: 'int', min: 1, max: 3, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.25 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), hot = c.color('hot'), accent = c.color('accent');
    const shakeK = clamp(Number(p.shake), 0, 0.2);
    const flashK = clamp(Number(p.flash), 0, 1);
    const gridK = clamp(Number(p.grid), 0, 1);
    const hits = clamp(Math.round(p.hits), 1, 3);
    const seedPh = c.rngAt(909).next() * TAU; // 换种子改变抖动相位

    const imp = Math.pow(Math.max(0, Math.sin(t * TAU * hits)), 2); // 首尾为 0
    const sh = shakeK * Math.pow(imp, 0.55);
    const sx = sh * (Math.sin(t * TAU * 13 + 1.1 + seedPh) * 0.7 + Math.sin(t * TAU * 29 + seedPh) * 0.3);
    const sy = sh * (Math.cos(t * TAU * 17 + 0.4 + seedPh) * 0.65 + Math.cos(t * TAU * 23 - seedPh) * 0.35);
    const fl = imp * flashK;
    const tint = clamp(fl * 1.2, 0, 1);

    const r0 = col[0] + (hot[0] - col[0]) * tint;
    const g0 = col[1] + (hot[1] - col[1]) * tint;
    const b0 = col[2] + (hot[2] - col[2]) * tint;

    s.each((x, y, px, py) => {
      const u = x + sx, v = y + sy;
      // 周期性网格线（被震屏偏移）
      const lx = Math.abs(mod(u * 3 + seedPh * 0.5, 1) - 0.5) * 2;
      const ly = Math.abs(mod(v * 3 - seedPh * 0.35, 1) - 0.5) * 2;
      const gx = Math.pow(lx, 6), gy = Math.pow(ly, 6);
      const line = Math.max(gx, gy);
      const node = gx * gy;
      let a = 0.05 + gridK * (0.3 * line + 1.2 * node);
      // 中心地平辉光 + 闪白整体提亮
      a += 0.1 * Math.exp(-(u * u + v * v) * 2.2);
      a += fl * (0.14 + 0.2 * line);
      a = clamp(a, 0, 0.95);
      const rr = r0 + accent[0] * node * 0.25;
      const gg = g0 + accent[1] * node * 0.25;
      const bb = b0 + accent[2] * node * 0.25;
      s.addPx(px, py, rr, gg, bb, a);
    });

    // 全屏白闪（真正的屏幕级闪白）
    if (fl > 0.004) {
      s.rect(0, 0, 2.2, 2.2, hot, fl * 0.95, true);
      // 从中心炸开的冲击环
      const ph = mod(t * hits, 1);
      const rr = 0.12 + 1.45 * ease.outCubic(ph);
      s.ring(0, 0, rr, 0.05 * (1 - 0.4 * ph) + 0.01, mix(col, hot, 0.6), imp * 0.55, 1);
      s.ring(0, 0, rr * 0.9, 0.014, accent, imp * 0.35, 0.9);
      s.glow(0, 0, 0.5 + 0.7 * imp, hot, imp * 0.5, 1.8);
      // 横向冲击残影
      for (let k = 0; k < 2; k++) {
        const oy = (k ? 0.18 : -0.18) * (0.4 + imp);
        s.rect(0, oy, 2.2, 0.012 + 0.02 * imp, mix(hot, accent, 0.3), imp * 0.3, true);
      }
    }
  },
});

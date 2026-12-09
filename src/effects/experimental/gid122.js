import { defineEffect, TAU, clamp, mix, smoothstep } from '../../core/index.js';
import { makeStars, drawStars, dustMotes, eachDust } from '../_tools/index.js';

// GID-122 极光帘幕：夜空中飘动的极光帘、闪烁星场与冰晶浮尘，可无缝循环
export default defineEffect({
  id: 'exp.122',
  name: 'GID-122 极光帘幕',
  category: 'experimental',
  desc: '夜空中飘动的极光帘、闪烁星场与冰晶浮尘，可无缝循环',
  loop: true,
  fps: 12,
  frames: 16,
  params: { color: '#5cf2c8', core: '#eafff8', accent: '#7c8bff', curtains: 5, height: 0.85, sway: 0.6, stars: 30 },
  schema: [
    { key: 'color', label: '极光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '帘幕副色', type: 'color' },
    { key: 'curtains', label: '帘幕数', type: 'int', min: 2, max: 9, step: 1 },
    { key: 'height', label: '帘幕高度', type: 'range', min: 0.4, max: 1, step: 0.01 },
    { key: 'sway', label: '飘动幅度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'stars', label: '星数', type: 'int', min: 0, max: 60, step: 1 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.32 },
  init(c) {
    const r = c.fork('curtain');
    c.curtains = Array.from({ length: 9 }, (i) => ({
      x: r.range(-0.85, 0.85), ph: r.range(0, TAU), w: r.range(0.05, 0.1),
      f: r.int(1, 2), drift: r.range(0.04, 0.12),
    }));
    c.stars = makeStars(c.fork('stars'), Math.max(0, Math.round(c.p.stars)), { rMin: 0.25, rMax: 0.95 });
    c.ice = dustMotes(c.fork('ice'), 14, { xMin: -0.9, xMax: 0.9, yMin: -0.4, yMax: 0.9, sizeMin: 0.005, sizeMax: 0.013 });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 23 + 3);
    const H = clamp(p.height, 0.4, 1);
    const sway = clamp(p.sway, 0, 1);
    // 星场
    drawStars(s, c.stars, t, mix(col, core, 0.4), core, 0.7, 0.9);
    // 极光帘：每条帘是沿 y 采样的光带，随周期噪声横向飘动
    const nc = Math.round(clamp(p.curtains, 2, 9));
    for (let i = 0; i < nc; i++) {
      const q = c.curtains[i];
      const steps = 22;
      for (let j = 0; j <= steps; j++) {
        const v = j / steps; // 0 顶 → 1 底
        const y = -0.92 + v * H;
        // 帘幕横向位置：周期噪声（时间整周期）+ 整数频率摆动
        const w1 = noise.pfbm2(v * 3 + i * 7.3, t * 2, 2, 2) - 0.5;
        const x = q.x + w1 * 0.5 * sway + 0.05 * Math.sin(TAU * (q.f * t) + q.ph + v * 3);
        // 帘幕纵向明暗：两端淡出、底部略亮（地平线辉光）
        const env = smoothstep(0, 0.18, v) * (1 - smoothstep(0.75, 1, v));
        const bright = 0.5 + 0.5 * noise.pfbm2(v * 5 + i * 3.1, t * 2 + 1, 2, 2);
        const a = env * bright * (0.1 + 0.06 * fr.next());
        if (a <= 0.01) continue;
        // 颜色沿高度从主色过渡到副色
        const cc = mix(col, acc, v * 0.8);
        s.glow(x, y, q.w * (0.75 + 0.5 * bright), cc, a, 2);
        if (bright > 0.72) s.glow(x, y, q.w * 0.4, core, a * 0.5, 2);
      }
    }
    // 地平线附近的淡淡辉光
    s.glow(0, 0.9, 0.5, mix(col, acc, 0.4), 0.08, 2);
    // 冰晶浮尘
    eachDust(c.ice, t, (d, x, y, tw) => {
      const a = d.b * tw * 0.6;
      if (a <= 0.02) return;
      s.glow(x, y, d.size * 2, col, a * 0.4, 2);
      s.glint(x, y, d.size * 2.2, core, a * 0.5, d.phx * TAU);
    });
  },
});

import { defineEffect, TAU, mix, clamp } from '../../core/index.js';
import { polyPath, forkFrom, drawArc, glowAlong } from '../_tools/index.js';

// GID-117 雷暴云：翻涌的雷暴云层，云底闪电劈落、雨丝斜织、云内闪光，可无缝循环
export default defineEffect({
  id: 'exp.117',
  name: 'GID-117 雷暴云',
  category: 'experimental',
  desc: '翻涌的雷暴云层：云底闪电劈落、雨丝斜织、云内闪光，可无缝循环',
  loop: true,
  fps: 18,
  frames: 14,
  params: { color: '#9fd8ff', core: '#ffffff', accent: '#4d6bff', cloud: '#2a3140', bolts: 2, rain: 18, flash: 0.6 },
  schema: [
    { key: 'color', label: '电光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '深层云色', type: 'color' },
    { key: 'cloud', label: '云色', type: 'color' },
    { key: 'bolts', label: '闪电数', type: 'int', min: 0, max: 5, step: 1 },
    { key: 'rain', label: '雨丝数', type: 'int', min: 0, max: 40, step: 1 },
    { key: 'flash', label: '云内闪光', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const r = c.fork('clouds');
    c.clouds = Array.from({ length: 12 }, () => ({
      x: r.range(-0.85, 0.85), y: r.range(-0.72, -0.25),
      size: r.range(0.16, 0.34), seed: r.range(0, 40),
      wx: r.int(1, 2), ph: r.range(0, TAU), b: r.range(0.5, 1),
    }));
    c.rain = Array.from({ length: 40 }, () => ({
      x: r.range(-0.9, 0.9), ph: r.next(), sp: r.pick([2, 2, 3]),
      len: r.range(0.05, 0.11), slant: r.range(-0.14, -0.05), b: r.range(0.3, 0.8),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), cloud = c.color('cloud'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 31 + 7);
    // 云内闪光：逐帧随机明暗
    const fl = p.flash * (0.4 + 0.6 * fr.next()) * (fr.next() > 0.6 ? 1 : 0.25);
    // 云层：多层烟团缓慢翻涌，云底被闪电照亮
    for (const q of c.clouds) {
      const wx = q.x + 0.03 * Math.sin(t * TAU * q.wx + q.ph);
      const wy = q.y + 0.02 * Math.sin(t * TAU * q.wx * 2 + q.ph * 2);
      s.puff(wx, wy, q.size, cloud, 0.5 + 0.2 * q.b, 0.4, q.seed, 0.4);
      s.puff(wx, wy + q.size * 0.3, q.size * 0.7, acc, 0.05 + 0.18 * fl * q.b, 0.4, q.seed + 3, 0.5);
    }
    // 雨：斜落雨丝，整数圈循环（u 周期性回绕 → 首尾重合）
    const nr = Math.max(0, Math.round(p.rain));
    for (let i = 0; i < nr; i++) {
      const q = c.rain[i];
      const u = (t * q.sp + q.ph) % 1;
      const y = -0.18 + u * 1.05;
      const x = q.x + q.slant * u * 1.2;
      s.line(x, y, x + q.slant * q.len * 2, y + q.len, 0.012, mix(col, core, 0.4), q.b * 0.4, true, 0.5, 0.6);
    }
    // 闪电：每帧重新随机（隔帧换形），主干 + 分叉 + 沿路辉光 + 落点亮斑
    const nb = Math.max(0, Math.round(clamp(p.bolts, 0, 5)));
    if (nb > 0) {
      const rng = c.rngAt(c.frame * 149 + 3);
      for (let i = 0; i < nb; i++) {
        const x0 = rng.range(-0.5, 0.5);
        const pts = polyPath(rng, x0, -0.32, x0 + rng.range(-0.25, 0.25), 0.62, 12, 0.22, 0);
        drawArc(s, pts, 0.028, col, core, 0.75);
        for (const br of forkFrom(rng, pts, 2, { lenMin: 0.1, lenMax: 0.26 })) {
          drawArc(s, br, 0.016, mix(col, acc, 0.4), core, 0.5);
        }
        glowAlong(s, pts, 3, 0.05, col, 0.3 * (0.5 + fr.next()), core);
        const tip = pts[pts.length - 1];
        s.glow(tip[0], tip[1], 0.12, col, 0.4, 2);
        s.glow(tip[0], tip[1], 0.05, core, 0.5, 2);
      }
    }
    // 云底整体辉光（被闪电照亮）
    s.glow(0, -0.3, 0.8, col, 0.05 + 0.12 * fl, 2);
  },
});

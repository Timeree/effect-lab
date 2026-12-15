import { defineEffect, TAU, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'shockwave.echo', name: '回声声场', category: 'shockwave',
  desc: '定向声波依次传播，波面分叉并在远处淡去，适合声呐与音波技能',
  loop: true, frames: 24, fps: 16,
  params: { color: '#66f0d2', angle: -90, spread: 1.7, waves: 4, radius: 0.9 },
  schema: [
    { key: 'color', label: '声波色', type: 'color' },
    { key: 'angle', label: '传播方向', type: 'range', min: -180, max: 180, step: 1 },
    { key: 'spread', label: '波面张角', type: 'range', min: 0.5, max: 3, step: 0.1 },
    { key: 'waves', label: '声波数量', type: 'int', min: 2, max: 6, step: 1 },
    { key: 'radius', label: '传播距离', type: 'range', min: 0.4, max: 1, step: 0.05 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.16 },
  init(c) { c.phase = c.fork('echo').next(); },
  render(c) {
    const { s, t, p } = c, col = c.color('color');
    const n = clamp(Math.round(p.waves), 2, 6), angle = c.angle();
    for (let i = 0; i < n; i++) {
      const u = (t + i / n + c.phase) % 1, a = Math.sin(Math.PI * u) ** 2;
      const r = 0.08 + u * p.radius;
      s.arc(0, 0, r, 0.028 + 0.02 * (1 - u), angle - p.spread / 2, angle + p.spread / 2, col, a * 0.8, 0.8);
      for (const side of [-1, 1]) {
        const v = angle + side * p.spread / 2;
        s.glow(Math.cos(v) * r, Math.sin(v) * r, 0.045, col, a * 0.5, 2);
      }
    }
    s.glow(0, 0, 0.12, col, 0.35 + 0.15 * Math.sin(TAU * t), 2);
  },
});

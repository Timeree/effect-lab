import { defineEffect, TAU, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'misc.meteortrail', name: '流星雨', category: 'misc',
  desc: '多道流星沿斜线穿过画面，亮核带着逐渐熄灭的像素尾迹循环出现',
  loop: true, frames: 24, fps: 15, bleed: true,
  aspect: [1.3, 1],
  params: { color: '#70c9ff', core: '#fff4cf', meteors: 5, angle: -0.72, length: 0.48 },
  schema: [
    { key: 'color', label: '尾迹色', type: 'color' },
    { key: 'core', label: '星核色', type: 'color' },
    { key: 'meteors', label: '流星数量', type: 'int', min: 2, max: 8, step: 1 },
    { key: 'angle', label: '下落方向', type: 'range', min: -1.4, max: 1.4, step: 0.05 },
    { key: 'length', label: '尾迹长度', type: 'range', min: 0.2, max: 0.8, step: 0.05 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.18 },
  init(c) {
    const r = c.fork('meteors');
    // Integer cycles per loop make modulo-wrapped travel land on the same
    // position at t=0 and t=1, so the continuous animation closes cleanly.
    c.meteors = Array.from({ length: 8 }, () => ({ x: r.range(-1.3, 1.3), y: r.range(-0.9, 0.9), phase: r.next(), speed: r.int(1, 2), size: r.range(0.65, 1.25) }));
  },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const angle = clamp(p.angle, -1.4, 1.4), dx = Math.cos(angle), dy = Math.sin(angle);
    const n = clamp(Math.round(p.meteors), 2, 8);
    for (let i = 0; i < n; i++) {
      const q = c.meteors[i], u = (t * q.speed + q.phase) % 1;
      const x = q.x - dx * u * 2.6, y = q.y - dy * u * 2.1;
      const tx = x - dx * p.length * q.size, ty = y - dy * p.length * q.size;
      const alpha = Math.sin(Math.PI * u);
      s.line(tx, ty, x, y, 0.026 * q.size, col, 0.78 * alpha, true, 0.9);
      s.line(x - dx * 0.08, y - dy * 0.08, x, y, 0.012, core, 0.92 * alpha, true, 0.7);
      s.glow(x, y, 0.045 * q.size, core, 0.8 * alpha, 2);
    }
  },
});

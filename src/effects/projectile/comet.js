import { defineEffect, TAU, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'projectile.comet', name: '彗星飞弹', category: 'projectile',
  desc: '明亮彗核拖着多股流动尾焰，尾部星尘交替浮现',
  loop: true, frames: 20, fps: 16,
  interactive: { hint: '移动鼠标改变飞行方向' },
  params: { color: '#55bfff', core: '#fff8d4', angle: -45, tail: 0.8, streams: 5 },
  schema: [
    { key: 'color', label: '彗尾色', type: 'color' },
    { key: 'core', label: '彗核色', type: 'color' },
    { key: 'angle', label: '飞行方向', type: 'range', min: -180, max: 180, step: 1 },
    { key: 'tail', label: '彗尾长度', type: 'range', min: 0.35, max: 1.1, step: 0.05 },
    { key: 'streams', label: '尾焰股数', type: 'int', min: 2, max: 7, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.28 },
  init(c) { c.phase = c.fork('comet').angle(); },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const a = c.angle(), co = Math.cos(a), sn = Math.sin(a);
    const point = (x, y) => [x * co - y * sn, x * sn + y * co];
    const n = clamp(Math.round(p.streams), 2, 7);
    for (let i = 0; i < n; i++) {
      const pts = [];
      for (let j = 0; j <= 18; j++) {
        const u = j / 18;
        const y = (i / (n - 1) - 0.5) * 0.18 * u + Math.sin(u * 7 - t * TAU * 2 + c.phase + i) * 0.04 * u;
        pts.push(point(0.23 - u * p.tail, y));
      }
      s.polyline(pts, 0.035, col, 0.5 - i / n * 0.15, true);
    }
    const head = point(0.23, 0);
    s.ellipse(...head, 0.16, 0.085, col, 0.8, 0.7, true, a);
    s.glow(...head, 0.2, col, 0.7, 2);
    s.glint(...head, 0.16, core, 0.9, a);
  },
});

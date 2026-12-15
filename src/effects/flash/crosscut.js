import { defineEffect, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'flash.crosscut', name: '交叉剑痕', category: 'flash',
  desc: '两道错时交叉的弧形剑光，刀尖闪亮，尾端逐渐消散',
  loop: false, frames: 18, fps: 22,
  params: { color: '#94bfff', core: '#ffffff', angle: 40, width: 0.07, length: 0.82 },
  schema: [
    { key: 'color', label: '剑光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'angle', label: '交叉角度', type: 'range', min: 20, max: 70, step: 1 },
    { key: 'width', label: '剑痕宽度', type: 'range', min: 0.03, max: 0.14, step: 0.01 },
    { key: 'length', label: '剑痕长度', type: 'range', min: 0.4, max: 0.9, step: 0.02 },
  ],
  post: { levels: 9, dither: 0.45, bloom: 0.3 },
  init(c) { c.phase = c.fork('cut').range(-0.15, 0.15); },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    for (let k = 0; k < 2; k++) {
      const u = clamp((t - k * 0.16) / 0.84);
      if (u <= 0 || u >= 1) continue;
      const a = (k ? -1 : 1) * p.angle * Math.PI / 180 + c.phase;
      const co = Math.cos(a), sn = Math.sin(a), fade = Math.sin(Math.PI * u) * (1 - u);
      const head = Math.min(1, u * 3), tail = Math.max(0, u * 2 - 0.5), points = [];
      for (let j = 0; j <= 16; j++) {
        const v = tail + (head - tail) * j / 16;
        const x = (v * 2 - 1) * p.length, y = Math.sin(v * Math.PI) * 0.14;
        points.push([x * co - y * sn, x * sn + y * co]);
      }
      s.polyline(points, p.width, col, fade, true);
      s.polyline(points, p.width * 0.4, core, fade * 0.9, true);
      const tip = points[points.length - 1];
      s.glint(...tip, 0.12 * (1 - u), core, fade, a);
    }
  },
});

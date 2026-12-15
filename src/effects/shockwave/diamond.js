import { defineEffect, TAU, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'shockwave.diamond', name: '菱形震荡', category: 'shockwave',
  desc: '棱角分明的多边形冲击层层扩散，四角拖出明亮的短光刺',
  loop: false, frames: 20, fps: 18,
  params: { color: '#92e7ff', core: '#ffffff', sides: 4, layers: 3, radius: 0.86 },
  schema: [
    { key: 'color', label: '冲击色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'sides', label: '多边形边数', type: 'int', min: 3, max: 8, step: 1 },
    { key: 'layers', label: '波纹层数', type: 'int', min: 1, max: 5, step: 1 },
    { key: 'radius', label: '扩散半径', type: 'range', min: 0.4, max: 1, step: 0.05 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.22 },
  init(c) { c.phase = c.fork('diamond').range(-0.2, 0.2); },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const n = clamp(Math.round(p.sides), 3, 8), layers = clamp(Math.round(p.layers), 1, 5);
    for (let k = 0; k < layers; k++) {
      const u = clamp((t - k * 0.09) / (1 - k * 0.09));
      const r = p.radius * Math.sqrt(u), fade = Math.sin(Math.PI * u) * (1 - u);
      const pts = Array.from({ length: n }, (_, i) => {
        const a = i / n * TAU - Math.PI / 2 + c.phase;
        return [Math.cos(a) * r, Math.sin(a) * r];
      });
      s.polyline(pts, 0.06 * (1 - u) + 0.015, col, fade, true, true);
      s.polyline(pts, 0.018, core, fade * 0.7, true, true);
      for (const pt of pts) s.glow(...pt, 0.09, core, fade * 0.5, 2);
    }
  },
});

import { defineEffect, TAU, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'shield.iris', name: '虹膜屏障', category: 'shield',
  desc: '机械虹膜般的多层叶片持续转动，中心能量孔随节律收缩',
  loop: true, frames: 24, fps: 15,
  params: { color: '#70adff', core: '#ddf6ff', blades: 8, radius: 0.76, aperture: 0.38 },
  schema: [
    { key: 'color', label: '叶片色', type: 'color' },
    { key: 'core', label: '边缘色', type: 'color' },
    { key: 'blades', label: '叶片数量', type: 'int', min: 4, max: 12, step: 1 },
    { key: 'radius', label: '屏障半径', type: 'range', min: 0.4, max: 0.85, step: 0.05 },
    { key: 'aperture', label: '核心开度', type: 'range', min: 0.18, max: 0.6, step: 0.02 },
  ],
  post: { levels: 8, dither: 0.45, bloom: 0.18 },
  init(c) { c.phase = c.fork('iris').angle(); },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const n = clamp(Math.round(p.blades), 4, 12), rot = t * TAU / n + c.phase;
    const inner = p.radius * p.aperture * (1 + 0.15 * Math.sin(TAU * t));
    s.ring(0, 0, p.radius, 0.04, col, 0.7, 0.6);
    s.ring(0, 0, inner, 0.024, core, 0.85, 0.5);
    for (let i = 0; i < n; i++) {
      const a = rot + i / n * TAU, b = a + 0.45;
      const pts = [[Math.cos(a) * inner, Math.sin(a) * inner], [Math.cos(b) * p.radius * 0.72, Math.sin(b) * p.radius * 0.72], [Math.cos(a + TAU / n) * p.radius, Math.sin(a + TAU / n) * p.radius]];
      s.polyline(pts, 0.055, col, 0.45, true);
      s.polyline(pts, 0.018, core, 0.65, true);
    }
    s.glow(0, 0, inner * 1.2, col, 0.17, 2);
  },
});

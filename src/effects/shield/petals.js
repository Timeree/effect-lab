import { defineEffect, TAU, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'shield.petals', name: '花瓣护壁', category: 'shield',
  desc: '半透明能量瓣围绕核心开合，外沿光点沿护壁有序巡行',
  loop: true, frames: 24, fps: 16,
  params: { color: '#79efca', core: '#ddfff1', petals: 6, radius: 0.66, breath: 0.14 },
  schema: [
    { key: 'color', label: '护壁色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'petals', label: '护瓣数量', type: 'int', min: 3, max: 10, step: 1 },
    { key: 'radius', label: '护壁半径', type: 'range', min: 0.35, max: 0.8, step: 0.05 },
    { key: 'breath', label: '开合幅度', type: 'range', min: 0, max: 0.22, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.16 },
  init(c) { c.phase = c.fork('petals').angle(); },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const n = clamp(Math.round(p.petals), 3, 10), rot = t * TAU / n + c.phase;
    const r = p.radius * (1 + p.breath * Math.sin(t * TAU));
    s.ring(0, 0, r * 0.72, 0.025, col, 0.45, 0.8);
    for (let i = 0; i < n; i++) {
      const a = rot + i / n * TAU, x = Math.cos(a) * r * 0.67, y = Math.sin(a) * r * 0.67;
      s.ellipse(x, y, r * 0.4, r * 0.18, col, 0.2, 0.5, false, a);
      s.arc(0, 0, r, 0.035, a - Math.PI / n * 0.72, a + Math.PI / n * 0.72, core, 0.65, 0.7);
      s.glow(Math.cos(a) * r, Math.sin(a) * r, 0.07, col, 0.7, 2);
    }
  },
});

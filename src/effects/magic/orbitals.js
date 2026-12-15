import { defineEffect, TAU, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'magic.orbitals', name: '奥能轨道', category: 'magic',
  desc: '交错的椭圆轨道托起发光核心，能量珠与短尾迹沿各自轨道运行',
  loop: true, frames: 24, fps: 16,
  params: { color: '#ab8cff', core: '#eeffff', orbits: 3, radius: 0.7, tilt: 0.4 },
  schema: [
    { key: 'color', label: '轨道色', type: 'color' },
    { key: 'core', label: '能量珠色', type: 'color' },
    { key: 'orbits', label: '轨道数量', type: 'int', min: 2, max: 5, step: 1 },
    { key: 'radius', label: '轨道半径', type: 'range', min: 0.3, max: 0.82, step: 0.02 },
    { key: 'tilt', label: '轨道扁率', type: 'range', min: 0.2, max: 0.7, step: 0.02 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.3 },
  init(c) { c.phase = c.fork('orbits').angle(); },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const n = clamp(Math.round(p.orbits), 2, 5), r = clamp(p.radius, 0.3, 0.82);
    for (let i = 0; i < n; i++) {
      const rot = c.phase + i / n * Math.PI, co = Math.cos(rot), sn = Math.sin(rot);
      const at = (a) => { const x = Math.cos(a) * r, y = Math.sin(a) * r * p.tilt; return [x * co - y * sn, x * sn + y * co]; };
      const pts = Array.from({ length: 48 }, (_, j) => at(j / 48 * TAU));
      s.polyline(pts, 0.018, col, 0.36, true, true);
      const a = t * TAU * (i % 2 ? -1 : 1) + i / n * TAU;
      const trail = Array.from({ length: 9 }, (_, j) => at(a - j / 9 * 0.65));
      s.polyline(trail, 0.035, col, 0.5, true);
      const head = at(a);
      s.glow(...head, 0.1, col, 0.7, 2);
      s.disc(...head, 0.035, core, 0.95, 0.3, true);
    }
    s.glow(0, 0, 0.26, col, 0.6 + 0.12 * Math.sin(t * TAU), 2);
    s.glint(0, 0, 0.12, core, 0.9, c.phase);
  },
});

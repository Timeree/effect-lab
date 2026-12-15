import { defineEffect, TAU, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'light.caustics', name: '水底焦散', category: 'light',
  desc: '交织的水纹光网缓缓游移，适合水底地面与梦境环境叠加',
  loop: true, frames: 20, fps: 14, bleed: true,
  params: { color: '#65dfff', density: 4, strength: 0.65, ripple: 0.3 },
  schema: [
    { key: 'color', label: '水光色', type: 'color' },
    { key: 'density', label: '纹理密度', type: 'int', min: 2, max: 7, step: 1 },
    { key: 'strength', label: '亮度', type: 'range', min: 0.1, max: 1, step: 0.05 },
    { key: 'ripple', label: '波动幅度', type: 'range', min: 0, max: 0.5, step: 0.01 },
  ],
  post: { levels: 10, dither: 0.5, bloom: 0.12 },
  init(c) { c.phase = c.fork('water').angle(); },
  render(c) {
    const { s, t, p } = c, col = c.color('color');
    const density = clamp(Math.round(p.density), 2, 7), time = t * TAU;
    s.each((x, y, px, py) => {
      const warp = Math.sin(x * 3 + time + c.phase) * clamp(p.ripple, 0, 0.5);
      const a = Math.sin(x * density * 3 + Math.sin(y * 3 + time) + c.phase);
      const b = Math.sin(y * density * 3 + warp + Math.cos(x * 2 - time));
      const v = Math.max(0, 1 - Math.abs(a + b) * 7) ** 2;
      const edge = Math.max(0, 1 - Math.max(Math.abs(x), Math.abs(y)) ** 6);
      if (v > 0.01) s.addPx(px, py, ...col, v * edge * clamp(p.strength, 0, 1));
    });
  },
});

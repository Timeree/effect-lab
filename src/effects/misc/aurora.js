import { defineEffect, TAU, clamp, mix } from '../../core/index.js';

export default defineEffect({
  id: 'misc.aurora', name: '极光帘幕', category: 'misc',
  desc: '青紫色光幕像丝带般缓慢摇曳，适合环境特效与场景背景',
  loop: true, frames: 24, fps: 13, bleed: true,
  params: { color: '#62f0c7', core: '#aa82ff', curtains: 5, height: 0.82, sway: 0.38 },
  schema: [
    { key: 'color', label: '主光幕色', type: 'color' },
    { key: 'core', label: '副光幕色', type: 'color' },
    { key: 'curtains', label: '光幕数量', type: 'int', min: 2, max: 8, step: 1 },
    { key: 'height', label: '光幕高度', type: 'range', min: 0.4, max: 1, step: 0.05 },
    { key: 'sway', label: '摆动幅度', type: 'range', min: 0.1, max: 0.6, step: 0.02 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.2 },
  init(c) { c.phase = c.fork('curtains').angle(); },
  render(c) {
    const { s, t, p } = c, a = c.color('color'), b = c.color('core');
    const n = clamp(Math.round(p.curtains), 2, 8), time = t * TAU;
    for (let i = 0; i < n; i++) {
      const center = (i / (n - 1) - 0.5) * 1.65;
      const amp = p.sway * (0.6 + 0.4 * Math.sin(time + i));
      const pts = [];
      for (let j = 0; j <= 48; j++) {
        const u = j / 48, y = (u - 0.5) * p.height * 2;
        const x = center + Math.sin(time + u * TAU * 2 + c.phase + i * 0.9) * amp * 0.36
          + Math.sin(time * 2 - u * TAU + i) * amp * 0.12;
        pts.push([x, y]);
      }
      const col = i % 2 ? b : a;
      s.polyline(pts, 0.1, col, 0.08, true);
      s.polyline(pts, 0.026, col, 0.52, true);
      for (let j = 4; j < pts.length; j += 8) {
        const [x, y] = pts[j];
        const alpha = 0.18 + 0.22 * Math.sin(time + j * 0.18 + i);
        s.glow(x, y, 0.08, mix(col, b, 0.3), alpha, 2);
      }
    }
  },
});

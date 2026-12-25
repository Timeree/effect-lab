import { defineEffect, TAU, fract, polar, spawn, mix, scale } from '../../core/index.js';
import { facet } from '../_tools/index.js';

export default defineEffect({
  id: 'exp.141', name: 'GID-141 霜棱星冕', category: 'experimental',
  desc: '冰棱绕星核交错开合，碎晶沿反向轨道划过冕尖。',
  loop: true, frames: 24, fps: 15,
  params: { color: '#328bff', core: '#b5ffff', dark: '#2e227b', facets: 6, reach: 0.8, shards: 15 },
  schema: [
    { key: 'color', label: '冰棱色', type: 'color' }, { key: 'core', label: '折光色', type: 'color' },
    { key: 'dark', label: '暗面色', type: 'color' },
    { key: 'facets', label: '主棱数', type: 'int', min: 4, max: 9 },
    { key: 'reach', label: '冕尖半径', type: 'range', min: 0.58, max: 0.9, step: 0.01 },
    { key: 'shards', label: '碎晶数', type: 'int', min: 0, max: 30 },
  ],
  post: { levels: 12, dither: 0.32, bloom: 0.26 },
  init(c) {
    c.ice = spawn(c.fork('ice'), c.p.shards, r => ({ a: r.angle(), radius: r.range(0.52, 0.87), size: r.range(0.03, 0.1) }));
  },
  render(c) {
    const { s, p } = c, phase = TAU * fract(c.t), n = p.facets;
    const blue = c.color('color'), ice = c.color('core'), ink = c.color('dark');
    const pulse = (1 - Math.cos(phase)) * 0.5, r = p.reach * (0.88 + 0.12 * pulse);
    s.glow(0, 0, r, blue, 0.65);
    for (const q of c.ice) {
      const a = q.a - phase, d = q.radius + 0.04 * Math.sin(q.a * 3 + phase);
      const k = 0.65 + 0.35 * Math.cos(a * 3);
      facet(s, polar(a, d - q.size), polar(a, d + q.size), q.size * 0.38, blue, ice, k);
      if (k > 0.85) s.glint(...polar(a, d), q.size, ice, (k - 0.85) * 5);
    }
    const gem = [];
    for (let i = 0; i < n; i++) {
      const a = (phase + i * TAU) / n - Math.PI / 2, mid = a + Math.PI / n;
      facet(s, polar(mid, 0.18), polar(mid, (0.77 - 0.21 * pulse) * p.reach), 0.076, ink, blue);
      facet(s, polar(a, 0.12), polar(a, r), 0.106, blue, ice);
      for (const side of [-1, 1]) {
        facet(s, polar(a, r * 0.46), polar(a + side * 0.23, r * 0.81), 0.039, ink, ice);
      }
      s.glow(...polar(a, r), 0.13, blue, 0.65);
      s.glint(...polar(a, r), 0.055 + pulse * 0.07, ice, 0.83);
      gem.push(polar(a, 0.28));
    }
    for (let i = 0; i < n; i++) s.triangle([0, 0], gem[i], gem[(i + 1) % n], mix(ink, blue, 0.28 + 0.25 * Math.sin(phase + (phase + i * TAU) / n)));
    s.polyline(gem, 0.036, ice, 0.88, true, true, 0.25);
    s.disc(0, 0, 0.18, scale(ink, 0.72), 1, 0.1);
    s.glow(0, 0, 0.22, blue, 1.2);
    s.glint(0, 0, 0.29 + pulse * 0.06, ice, 1.6, -phase / 4, 0.16);
  },
});

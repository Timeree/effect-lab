import { defineEffect, TAU, fract, spawn, mix, scale } from '../../core/index.js';
import { facet, ribbon } from '../_tools/index.js';

export default defineEffect({
  id: 'exp.147', name: 'GID-147 冥蝶幻舞', category: 'experimental',
  desc: '荧蝶收放两对透光翅，眼斑在翅脉间明灭，长尾拖出幽蓝星尘。',
  loop: true, frames: 24, fps: 16,
  params: { color: '#994aff', accent: '#ff5bd9', core: '#55fff4', spread: 0.86, tails: 0.75, dust: 26 },
  schema: [
    { key: 'color', label: '蝶翼色', type: 'color' }, { key: 'accent', label: '鳞粉色', type: 'color' },
    { key: 'core', label: '眼斑色', type: 'color' },
    { key: 'spread', label: '展翅宽度', type: 'range', min: 0.57, max: 0.94, step: 0.01 },
    { key: 'tails', label: '尾突长度', type: 'range', min: 0.36, max: 0.88, step: 0.01 },
    { key: 'dust', label: '星尘数', type: 'int', min: 0, max: 48 },
  ],
  post: { levels: 12, dither: 0.34, bloom: 0.27 },
  init(c) {
    c.dust = spawn(c.fork('scales'), c.p.dust, r => ({ x: r.range(-0.8, 0.8), phase: r.next(), size: r.range(0.035, 0.09) }));
  },
  render(c) {
    const { p, s } = c, t = fract(c.t), a = t * TAU, bob = Math.sin(a) * 0.09;
    const violet = c.color('color'), pink = c.color('accent'), blue = c.color('core'), ink = scale(violet, 0.29);
    const open = 0.68 + 0.32 * Math.cos(a * 2), span = p.spread * open;
    s.glow(0, bob, 0.85, violet, 0.55);
    for (const q of c.dust) {
      const u = fract(q.phase + t);
      s.glint(q.x + 0.11 * Math.sin(u * TAU), 1.35 * u - 0.47, q.size, blue, Math.sin(u * Math.PI));
    }
    for (const sign of [-1, 1]) {
      const at = (x, y) => [sign * span * x, bob + y - x * (1 - open) * 0.24];
      const tail = [];
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        tail.push([...at(0.48 + 0.16 * Math.sin(a - u * 5) * u, 0.23 + (p.tails - 0.23) * u), 0.053 * (1 - u)]);
      }
      ribbon(s, tail, blue, 0.92);
      // 深色翅骨围住渐变鳞片，收翅时眼斑和翅脉一起压缩。
      const edge = [[0.64, -0.58], [1, -0.68], [0.91, -0.34], [0.81, -0.12], [0.42, 0.02], [0.76, 0.22], [0.51, 0.49], [0.2, 0.32]];
      for (let i = 1; i < edge.length; i++) {
        const [x0, y0] = edge[i - 1], [x1, y1] = edge[i];
        s.triangle(at(0, 0), at(x0, y0), at(x1, y1), ink, 0.97);
        const x = (x0 + x1) * 0.5, y = (y0 + y1) * 0.5;
        facet(s, at(0.03, 0), at(x * 0.95, y * 0.95), 0.099 * open, violet, i % 3 === 1 ? blue : pink, 1, 0, 0.65);
        s.disc(...at(x, y), 0.032, pink, 0.95, 0.15, true);
      }
      for (const [x, y, r] of [[0.63, -0.32, 0.105], [0.42, 0.24, 0.072]]) {
        s.ellipse(...at(x, y), r * open, r, ink, 1, 0);
        s.ellipse(...at(x, y), r * open * 0.63, r * 0.68, mix(blue, pink, 1 - open), 1, 0.24);
      }
      s.line(...at(0, -0.13), ...at(0.17, -0.39), 0.027, blue, 0.94, true);
      s.glint(...at(0.17, -0.39), 0.085, blue, 0.94);
    }
    facet(s, [0, bob + 0.36], [0, bob - 0.21], 0.064, violet, blue, 1, 0, 0.68);
    s.glint(0, bob - 0.04, 0.17, blue, 1.23);
  },
});

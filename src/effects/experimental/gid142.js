import { defineEffect, TAU, fract, spawn, mix } from '../../core/index.js';
import { facet, ribbon } from '../_tools/index.js';

export default defineEffect({
  id: 'exp.142', name: 'GID-142 烬羽天翔', category: 'experimental',
  desc: '火鸟振翅抬升，金红飞羽逐片展开，三道尾焰随气流摆动。',
  loop: true, frames: 24, fps: 18,
  params: { color: '#ff4622', core: '#ffe886', dark: '#bd1457', feathers: 7, flap: 0.33, embers: 22 },
  schema: [
    { key: 'color', label: '炎羽色', type: 'color' }, { key: 'core', label: '金翎色', type: 'color' },
    { key: 'dark', label: '尾焰色', type: 'color' },
    { key: 'feathers', label: '单翼飞羽', type: 'int', min: 4, max: 10 },
    { key: 'flap', label: '振翅幅度', type: 'range', min: 0.12, max: 0.46, step: 0.01 },
    { key: 'embers', label: '余烬数', type: 'int', min: 0, max: 42 },
  ],
  post: { levels: 11, dither: 0.42, bloom: 0.32 },
  init(c) {
    c.embers = spawn(c.fork('embers'), c.p.embers, r => ({ x: r.range(-0.82, 0.82), shift: r.next(), sway: r.range(-0.12, 0.12) }));
  },
  render(c) {
    const { p, s } = c, t = fract(c.t), a = TAU * t, y = 0.08 * Math.sin(a);
    const flame = c.color('color'), gold = c.color('core'), red = c.color('dark');
    for (const q of c.embers) {
      const u = fract(q.shift + t), x = q.x + q.sway * Math.sin(u * TAU), h = 0.78 - u * 1.62;
      s.line(x, h, x - q.sway * 0.25, h + 0.09, 0.033, gold, Math.sin(u * Math.PI), true, 1);
    }
    s.glow(0, y, 0.74, flame, 0.63);
    for (const side of [-1, 0, 1]) {
      const tail = [];
      for (let i = 0; i <= 14; i++) {
        const u = i / 14;
        tail.push([u * (side * 0.32 + 0.13 * Math.sin(a - 5 * u + side)), y + u * (side ? 0.68 : 0.86), 0.077 * (1 - u * u)]);
      }
      ribbon(s, tail, red);
      ribbon(s, tail.map(([x, h, w]) => [x, h, w * 0.64]), side ? flame : gold);
    }
    for (const side of [-1, 1]) {
      const joint = [side * 0.34, y - 0.2 - 0.09 * Math.cos(a)];
      for (let i = p.feathers - 1; i >= 0; i--) {
        const u = i / (p.feathers - 1), wave = Math.cos(a - u * 0.86);
        const tip = [side * (0.88 - 0.55 * u * u - 0.06 * wave), y - 0.36 + u * 0.84 - p.flap * wave * (1 - 0.56 * u)];
        const root = [side * (0.16 - u * 0.12), y - 0.12 + u * 0.24];
        facet(s, root, tip, 0.095 - 0.027 * u, mix(flame, red, u), mix(gold, flame, u), 0.97, -side * 0.085, 0.56);
        s.glow(...tip, 0.14, flame, 0.54);
        facet(s, [0, y + 0.1], [tip[0] * 0.63, tip[1] * 0.6], 0.052, flame, gold, 1, -side * 0.062);
      }
      facet(s, [0, y], joint, 0.09, flame, gold);
      facet(s, [0, y - 0.21], [side * 0.13, y - 0.45], 0.037, flame, gold);
    }
    facet(s, [0, y + 0.36], [0, y - 0.54], 0.102, flame, gold, 1, 0, 0.58);
    s.glint(0, y - 0.12, 0.22, gold, 1.15, 0, 0.16);
    s.glow(0, y - 0.3, 0.22, gold, 0.74);
  },
});

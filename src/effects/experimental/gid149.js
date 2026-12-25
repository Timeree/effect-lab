import { defineEffect, TAU, fract, spawn, scale, mix, smoothstep } from '../../core/index.js';
import { facet } from '../_tools/index.js';

export default defineEffect({
  id: 'exp.149', name: 'GID-149 雷狱囚笼', category: 'experimental',
  desc: '八个浮空电极组成旋转立方体，交替放电，将雷核锁在笼心。',
  loop: true, frames: 30, fps: 16,
  params: { color: '#14e2ff', core: '#fff783', dark: '#3932ad', radius: 0.47, tilt: 0.52, bolts: 4 },
  schema: [
    { key: 'color', label: '电弧色', type: 'color' }, { key: 'core', label: '电极色', type: 'color' },
    { key: 'dark', label: '暗面色', type: 'color' },
    { key: 'radius', label: '笼体半径', type: 'range', min: 0.31, max: 0.53, step: 0.01 },
    { key: 'tilt', label: '俯视倾角', type: 'range', min: 0.23, max: 0.81, step: 0.01 },
    { key: 'bolts', label: '电弧数', type: 'int', min: 0, max: 8 },
  ],
  post: { levels: 12, dither: 0.36, bloom: 0.31 },
  init(c) {
    c.arcs = spawn(c.fork('arcs'), c.p.bolts, r => spawn(r, 6, () => r.angle()));
  },
  render(c) {
    const { s, p } = c, t = fract(c.t), a = t * TAU, r = p.radius;
    const blue = c.color('color'), gold = c.color('core'), dark = c.color('dark');
    const tilt = p.tilt + Math.sin(a * 2) * 0.11, ca = Math.cos(tilt), sa = Math.sin(tilt);
    const nodes = [];
    for (let i = 0; i < 8; i++) {
      const v = a + Math.PI * (0.25 + i / 2), y = i < 4 ? -r : r, z = Math.sin(v) * r * Math.SQRT2;
      nodes.push([Math.cos(v) * r * Math.SQRT2, y * ca + z * sa, z * ca - y * sa]);
    }
    const edges = front => {
      for (const [i, u] of nodes.entries()) {
        const connect = v => {
          const depth = u[2] + v[2];
          if ((depth > 0) !== front) return;
          const near = smoothstep(-0.65, 0.65, depth), col = mix(dark, blue, 0.32 + 0.68 * near);
          s.line(u[0], u[1], v[0], v[1], 0.027 + 0.012 * near, col, 0.64 + 0.32 * near, true, 0, 0.33);
        };
        connect(nodes[(i & 4) + (i + 1) % 4]);
        if (i < 4) connect(nodes[i + 4]);
      }
    };
    edges(false);
    s.glow(0, 0, 0.73, dark, 0.9);
    for (const [i, phases] of c.arcs.entries()) {
      const [x, y] = nodes[(i * 3) % 8], path = [[0, 0]];
      phases.forEach((phase, j) => {
        const k = (j + 1) / 7, d = Math.sin(phase + a * 4) * 0.15;
        path.push([x * k - y * d, y * k + x * d]);
      });
      path.push([x, y]);
      const power = 0.64 + 0.36 * Math.sin(3 * a + i * 2.5);
      s.polyline(path, 0.079, blue, power * 0.32, true);
      s.polyline(path, 0.033, gold, power, true, false, 0.23);
    }
    const pulse = 0.5 + 0.5 * Math.cos(3 * a);
    s.disc(0, 0, 0.22, scale(dark, 0.46), 1, 0.16);
    s.ring(0, 0, 0.2, 0.041, blue, 0.97);
    s.glow(0, 0, 0.33, blue, 0.75 + pulse * 0.5);
    s.glint(0, 0, 0.32, gold, 1.1, -a, 0.15);
    edges(true);
    for (const [x, y, z] of nodes) {
      const d = 0.083 + 0.024 * z, near = smoothstep(-0.3, 0.3, z);
      s.glow(x, y, 0.166, blue, 0.62);
      facet(s, [x, y - d], [x, y + d], d * 0.83, mix(dark, gold, near), mix(blue, [1, 1, 1], near), 1, 0, 0.5);
    }
  },
});

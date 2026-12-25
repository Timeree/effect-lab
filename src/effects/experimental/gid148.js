import { defineEffect, TAU, pulse, smoothstep, ease, clamp, spawn, scale } from '../../core/index.js';
import { ribbon } from '../_tools/index.js';

export default defineEffect({
  id: 'exp.148', name: 'GID-148 赤月断空', category: 'experimental',
  desc: '赤月升起，两道弧刃错时切过，月轮沿刀口分离成两半。',
  loop: false, frames: 22, fps: 22,
  params: { color: '#ff194b', core: '#ffdfb0', dark: '#451049', angle: -32, width: 0.11, sparks: 30 },
  schema: [
    { key: 'color', label: '血月色', type: 'color' }, { key: 'core', label: '锋芒色', type: 'color' },
    { key: 'dark', label: '月影色', type: 'color' },
    { key: 'angle', label: '刀口角度', type: 'int', min: -90, max: 90 },
    { key: 'width', label: '弧刃宽度', type: 'range', min: 0.05, max: 0.19, step: 0.01 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 56 },
  ],
  post: { levels: 11, dither: 0.39, bloom: 0.27 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), c.p.sparks, r => ({ x: r.range(-0.73, 0.73), y: r.range(0.22, 0.83) * r.sign(), len: r.range(0.03, 0.21) }));
  },
  render(c) {
    const { p, t, s } = c, a = c.angle(), ca = Math.cos(a), sa = Math.sin(a);
    const at = (x, y) => [x * ca - y * sa, x * sa + y * ca];
    const red = c.color('color'), ink = c.color('dark'), white = c.color('core');
    const radius = 0.14 + 0.32 * smoothstep(0, 0.29, t), cut = smoothstep(0.36, 0.93, t), fade = 1 - smoothstep(0.58, 0.97, t);
    s.glow(0, 0, radius * 1.85, red, 0.8 * fade);
    for (const sign of [-1, 1]) {
      const [cx, cy] = at(sign * cut * 0.25, sign * cut * 0.15);
      s.eachIn(cx, cy, radius, (x, y, px, py) => {
        const dx = x - cx, dy = y - cy, r = (dx * dx + dy * dy) / (radius * radius);
        if (r > 1 || sign * (dy * ca - dx * sa) < 0) return;
        const col = r > 0.89 ? white : r > 0.68 ? red : scale(ink, 0.72 + r * 0.64);
        s.putPx(px, py, col, fade, false);
      });
      const start = sign === 1 ? 0.14 : 0.31, u = clamp((t - start) / 0.52);
      if (!u || u >= 1) continue;
      const path = [], head = ease.outCubic(clamp(u * 1.7)), tail = smoothstep(0.35, 1, u);
      for (let i = 0; i <= 30; i++) {
        const v = tail + (head - tail) * i / 30, phi = v * TAU * 0.55 - 1.73;
        const x = sign * Math.sin(phi) * 0.88, y = sign * (0.63 * Math.cos(phi) - 0.29);
        path.push([...at(x, y), Math.sin(i * Math.PI / 30) * p.width * (1 - tail)]);
      }
      ribbon(s, path, red, 0.98);
      ribbon(s, path.map(([x, y, w]) => [x, y, w * 0.39]), white, 0.96, true);
    }
    const flash = pulse(t, 0.26, 0.4, 0.46, 0.77);
    s.line(...at(-0.95, 0), ...at(0.95, 0), 0.053, white, flash, true);
    s.glint(0, 0, 0.51, white, flash, a, 0.13);
    for (const q of c.sparks) {
      const v = smoothstep(0.27, 0.96, t), x = q.x * v, y = q.y * v;
      s.line(...at(x, y), ...at(x - q.len, y), 0.033, red, Math.sin(Math.PI * v), true, 1);
    }
  },
});

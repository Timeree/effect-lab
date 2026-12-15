import { defineEffect, TAU, clamp, mix } from '../../core/index.js';

export default defineEffect({
  id: 'light.prism',
  name: '棱镜折光',
  category: 'light',
  desc: '棱镜核心缓缓翻转，将彩色光束折射成环绕的星芒与流光',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#72dfff', core: '#fff2b0', radius: 0.58, rays: 7, spread: 0.68, spin: 1 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'radius', label: '光环半径', type: 'range', min: 0.25, max: 0.78, step: 0.01 },
    { key: 'rays', label: '折射光束', type: 'int', min: 3, max: 12, step: 1 },
    { key: 'spread', label: '光束张角', type: 'range', min: 0.2, max: 1.1, step: 0.01 },
    { key: 'spin', label: '旋转速度', type: 'int', min: 1, max: 3, step: 1 },
  ],
  post: { levels: 9, dither: 0.45, bloom: 0.35 },
  init(c) { c.phase = c.fork('prism').angle(); },
  render(c) {
    const { s, t, p } = c;
    const color = c.color('color'), core = c.color('core');
    const r = clamp(p.radius, 0.2, 0.8), spin = Math.max(1, Math.round(p.spin));
    const rot = t * TAU * spin + c.phase;
    s.glow(0, 0, r * 1.35, color, 0.22, 1.5);
    s.ellipse(0, 0, r * 0.36, r * 0.12, color, 0.24, 0.8, true, rot);
    s.ellipse(0, 0, r * 0.25, r * 0.09, core, 0.55, 0.9, true, rot + Math.PI / 2);
    s.ring(0, 0, r, 0.018, color, 0.5 + 0.18 * Math.sin(rot), 0.75);
    const n = Math.max(3, Math.round(p.rays));
    for (let i = 0; i < n; i++) {
      const a = rot + (i / n) * TAU;
      const spread = clamp(p.spread, 0.2, 1.1);
      const inner = r * 0.28, outer = r * (0.85 + 0.12 * Math.sin(TAU * (t + i / n)));
      const x0 = Math.cos(a) * inner, y0 = Math.sin(a) * inner;
      const x1 = Math.cos(a) * outer, y1 = Math.sin(a) * outer;
      const side = spread * r * 0.17;
      const nx = -Math.sin(a) * side, ny = Math.cos(a) * side;
      const tint = i % 2 ? mix(color, core, 0.42) : color;
      const flicker = 0.55 + 0.35 * (0.5 + 0.5 * Math.sin(TAU * (t * 2 + i / n)));
      s.line(x0, y0, x1, y1, 0.035, tint, flicker * 0.5, true, 0.8);
      s.line(x1, y1, x1 + nx, y1 + ny, 0.014, core, flicker * 0.8, true);
      s.glow(x1, y1, 0.055, core, flicker * 0.8, 2);
    }
    s.glint(0, 0, 0.16, core, 0.9, rot * 0.5, 0.12);
  },
});

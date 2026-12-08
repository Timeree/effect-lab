import { defineEffect, TAU, ease } from '../../core/index.js';

// 环形闪光：极快的细亮环向外弹出，带一圈放射短线
export default defineEffect({
  id: 'flash.ring',
  name: '环形闪光',
  category: 'flash',
  desc: '极快的细亮环向外弹出，外沿带一圈放射短线',
  fps: 20,
  frames: 10,
  params: { color: '#8fe3ff', core: '#ffffff', radius: 0.82, width: 0.12, ticks: 16, tick: 0.12 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.3, max: 0.95, step: 0.01 },
    { key: 'width', label: '环宽', type: 'range', min: 0.03, max: 0.3, step: 0.005 },
    { key: 'ticks', label: '短线数', type: 'range', min: 0, max: 40, step: 1 },
    { key: 'tick', label: '短线长度', type: 'range', min: 0, max: 0.3, step: 0.005 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const out = ease.outCubic(t);
    const R = 0.06 + p.radius * out;
    const fade = Math.pow(1 - t, 0.8);
    const w = p.width * (1 - 0.65 * t);
    s.ring(0, 0, R, w, col, fade, 1, true);
    s.ring(0, 0, R, w * 0.35, core, fade, 1, true);
    s.glow(0, 0, R * 0.9, col, fade * 0.3 * (1 - t), 2);
    const n = Math.round(p.ticks);
    const rng = c.rngAt(0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng.range(-0.12, 0.12);
      const len = p.tick * (1 - t) * (i % 2 ? 1 : 0.55) * rng.range(0.6, 1);
      const r0 = R + w * 0.5 + 0.02;
      const ca = Math.cos(a), sa = Math.sin(a);
      s.line(ca * r0, sa * r0, ca * (r0 + len), sa * (r0 + len), 0.035, col, fade * 0.9, true, 0.8);
    }
  },
});

import { defineEffect, TAU, ease } from '../../core/index.js';

// 命中闪光：短促的打击火花，中心闪盘 + 飞散的放射短线
export default defineEffect({
  id: 'flash.hit',
  name: '命中闪光',
  category: 'flash',
  desc: '短促的打击火花：中心闪盘加向外飞散的放射短线',
  fps: 20,
  frames: 8,
  params: { color: '#ffd166', core: '#ffffff', radius: 0.42, spikes: 8, length: 0.5, jitter: 0.5 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'radius', label: '闪盘大小', type: 'range', min: 0.15, max: 0.8, step: 0.01 },
    { key: 'spikes', label: '火花数', type: 'range', min: 3, max: 24, step: 1 },
    { key: 'length', label: '火花长度', type: 'range', min: 0.1, max: 1, step: 0.01 },
    { key: 'jitter', label: '随机度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.25 },
  init(c) {
    const n = Math.round(c.p.spikes), j = c.p.jitter;
    c.sp = [];
    for (let i = 0; i < n; i++) {
      c.sp.push({ rot: (c.rng.next() - 0.5) * j * 0.9, len: 1 - c.rng.next() * j * 0.6 });
    }
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const out = ease.outCubic(t);
    const fade = 1 - t;
    const r = p.radius * (0.3 + 0.7 * out) * (1 - 0.55 * t);
    s.glow(0, 0, r, col, fade * 1.3, 1.5);
    s.glow(0, 0, r * 0.55, core, fade * 1.6, 2);
    const n = c.sp.length;
    for (let i = 0; i < n; i++) {
      const sp = c.sp[i];
      const a = (i / n) * TAU + sp.rot;
      const len = p.length * sp.len * (0.35 + 0.65 * out);
      const r0 = r * 0.45 + len * 0.5 * t;
      const r1 = r0 + len * (1 - 0.45 * t);
      const ca = Math.cos(a), sa = Math.sin(a);
      s.line(ca * r1, sa * r1, ca * r0, sa * r0, 0.06, col, fade, true, 0.85);
      s.line(ca * r1, sa * r1, ca * (r0 + (r1 - r0) * 0.5), sa * (r0 + (r1 - r0) * 0.5), 0.028, core, fade, true, 0.6);
    }
  },
});

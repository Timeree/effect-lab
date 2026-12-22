import { defineEffect, TAU, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'explosion.implosion', name: '真空坍缩', category: 'explosion',
  desc: '外围碎光急速向内坍缩，奇点压缩后释放一圈蓝白冲击',
  loop: false, frames: 24, fps: 20,
  params: { color: '#7b8cff', core: '#f0fcff', count: 20, radius: 0.88, compression: 2 },
  schema: [
    { key: 'color', label: '能量色', type: 'color' },
    { key: 'core', label: '闪光色', type: 'color' },
    { key: 'count', label: '碎光数量', type: 'int', min: 8, max: 32, step: 1 },
    { key: 'radius', label: '坍缩半径', type: 'range', min: 0.4, max: 1, step: 0.01 },
    { key: 'compression', label: '压缩曲线', type: 'range', min: 1, max: 4, step: 0.1 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.3 },
  init(c) { c.phase = c.fork('implosion').angle(); },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const pull = clamp(t / 0.64), fade = Math.sin(Math.PI * pull);
    const r = p.radius * (1 - pull) ** clamp(p.compression, 1, 4);
    const n = clamp(Math.round(p.count), 8, 32);
    for (let i = 0; i < n; i++) {
      const a = i / n * TAU + c.phase + pull * 0.8;
      s.line(Math.cos(a) * r, Math.sin(a) * r, Math.cos(a - 0.1) * (r + 0.12), Math.sin(a - 0.1) * (r + 0.12), 0.025, col, fade * 0.8, true, 0.9);
    }
    const release = clamp((t - 0.56) / 0.44), burst = Math.sin(Math.PI * release);
    s.glow(0, 0, 0.12 + 0.25 * burst, core, burst * 1.2, 2);
    s.ring(0, 0, 0.08 + release * p.radius, 0.06 * (1 - release) + 0.01, col, burst, 0.7);
    s.glint(0, 0, 0.7 * burst, core, burst * (1 - release), c.phase);
  },
});

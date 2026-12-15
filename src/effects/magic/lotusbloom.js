import { defineEffect, TAU, clamp, mix } from '../../core/index.js';

export default defineEffect({
  id: 'magic.lotusbloom', name: '莲华绽放', category: 'magic',
  desc: '双层灵莲由内向外展开，花瓣边缘泛光，最后化作细小光尘',
  loop: false, frames: 28, fps: 18,
  params: { color: '#ff8cdb', core: '#fff2c7', petals: 8, radius: 0.72, layers: 2 },
  schema: [
    { key: 'color', label: '莲瓣色', type: 'color' },
    { key: 'core', label: '花心色', type: 'color' },
    { key: 'petals', label: '每层瓣数', type: 'int', min: 5, max: 12, step: 1 },
    { key: 'radius', label: '展开半径', type: 'range', min: 0.35, max: 0.85, step: 0.05 },
    { key: 'layers', label: '花瓣层数', type: 'int', min: 1, max: 3, step: 1 },
  ],
  post: { levels: 10, dither: 0.55, bloom: 0.25 },
  init(c) { c.phase = c.fork('lotus').angle(); },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const n = clamp(Math.round(p.petals), 5, 12), layers = clamp(Math.round(p.layers), 1, 3);
    for (let k = layers - 1; k >= 0; k--) {
      const u = clamp((t - k * 0.07) / (1 - k * 0.07));
      const fade = Math.sin(Math.PI * u) ** 0.8, r = p.radius * (0.45 + k * 0.22) * Math.min(1, u * 3);
      for (let i = 0; i < n; i++) {
        const a = c.phase + (i + k * 0.5) / n * TAU + u * 0.24;
        s.ellipse(Math.cos(a) * r * 0.65, Math.sin(a) * r * 0.65, r * 0.55, r * 0.22, mix(col, core, 0.12 + (layers - k) * 0.12), fade * 0.65, 0.5, true, a);
        const tip = r * 1.13;
        s.glow(Math.cos(a) * tip, Math.sin(a) * tip, 0.05, core, fade * 0.7, 2);
      }
    }
    s.glow(0, 0, 0.2 + t * 0.12, core, Math.sin(Math.PI * t) * 0.6, 2);
  },
});

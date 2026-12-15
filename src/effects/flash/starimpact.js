import { defineEffect, TAU, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'flash.starimpact', name: '星形命中', category: 'flash',
  desc: '锐利星芒瞬间绽开，碎光沿放射方向散去，适合暴击与命中反馈',
  loop: false, frames: 16, fps: 20,
  params: { color: '#ffd877', core: '#ffffff', rays: 8, reach: 0.8, twist: 0.28 },
  schema: [
    { key: 'color', label: '光芒色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'rays', label: '星芒数量', type: 'int', min: 4, max: 12, step: 1 },
    { key: 'reach', label: '扩散距离', type: 'range', min: 0.3, max: 1, step: 0.05 },
    { key: 'twist', label: '旋转弧度', type: 'range', min: 0, max: 0.6, step: 0.02 },
  ],
  post: { levels: 9, dither: 0.4, bloom: 0.3 },
  init(c) { c.phase = c.fork('star').angle(); },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const fade = Math.sin(Math.PI * t) ** 0.7 * (1 - t);
    const r = clamp(p.reach, 0.3, 1) * (0.12 + 0.88 * Math.sqrt(t));
    const n = clamp(Math.round(p.rays), 4, 12);
    for (let i = 0; i < n; i++) {
      const a = c.phase + i / n * TAU + t * p.twist;
      const length = r * (i % 2 ? 0.65 : 1);
      s.line(Math.cos(a) * r * t, Math.sin(a) * r * t, Math.cos(a) * length, Math.sin(a) * length, 0.055 * (1 - t) + 0.015, col, fade, true, 0.65);
      s.glint(Math.cos(a) * length, Math.sin(a) * length, 0.06 * (1 - t), core, fade, a);
    }
    s.glow(0, 0, 0.38 * (1 - t) + 0.08, col, fade * 1.3, 2);
    s.glint(0, 0, 0.55 * (1 - t), core, fade, c.phase + t * p.twist);
  },
});

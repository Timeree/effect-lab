import { defineEffect, clamp, mix } from '../../core/index.js';

export default defineEffect({
  id: 'muzzle.flamefan', name: '扇形焰舌', category: 'muzzle',
  desc: '多股火焰扇形喷出，亮芯随喷射拉长，火星在末端散开',
  loop: false, frames: 18, fps: 22,
  interactive: { hint: '移动鼠标改变喷射方向 · 点击重播' },
  params: { color: '#ff702d', core: '#fff0a6', angle: -90, spread: 0.65, tongues: 7, reach: 0.88 },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'angle', label: '喷射方向', type: 'range', min: -180, max: 180, step: 1 },
    { key: 'spread', label: '扇形张角', type: 'range', min: 0.1, max: 1.2, step: 0.05 },
    { key: 'tongues', label: '焰舌数量', type: 'int', min: 3, max: 11, step: 1 },
    { key: 'reach', label: '喷射距离', type: 'range', min: 0.4, max: 1, step: 0.05 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.28 },
  init(c) {
    const r = c.fork('tongues');
    c.tongues = Array.from({ length: 11 }, () => ({ length: r.range(0.65, 1), bend: r.range(-0.15, 0.15) }));
  },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const n = clamp(Math.round(p.tongues), 3, 11), fade = Math.sin(Math.PI * t) ** 0.7 * (1 - t);
    for (let i = 0; i < n; i++) {
      const q = c.tongues[i], a = c.angle() + (i / (n - 1) - 0.5) * p.spread;
      for (let j = 0; j < 6; j++) {
        const u = (j + 1) / 6, r = p.reach * q.length * Math.min(1, t * 4) * u;
        const ang = a + q.bend * Math.sin(t * 9 + u * 3);
        s.ellipse(Math.cos(ang) * r, Math.sin(ang) * r, 0.13 * (1 - u * 0.5), 0.055 * (1 - u * 0.6), mix(core, col, u), fade * (1 - u * 0.4), 0.85, true, ang);
      }
    }
    s.glow(0, 0, 0.2, core, fade * 0.7, 2);
  },
});

import { defineEffect, TAU, fract } from '../../core/index.js';

// 增益光环：向上升腾的 V 形箭头 + 脉动的地面光环
export default defineEffect({
  id: 'magic.buff',
  name: '增益光环',
  category: 'magic',
  desc: '向上升腾的 V 形箭头，脚下是脉动的地面光环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#ffb84d', core: '#ffffff', count: 4, radius: 0.6 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'count', label: '箭头数', type: 'int', min: 1, max: 8, step: 1 },
    { key: 'radius', label: '光环半径', type: 'range', min: 0.3, max: 0.75, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, n = Math.max(1, Math.round(p.count));
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    // 地面光环：脉动
    s.glow(0, 0, R * 1.15, col, 0.28 + 0.22 * beat, 1.6);
    s.ring(0, 0, R, 0.07, col, 0.5 + 0.5 * beat, 0.6);
    s.ring(0, 0, R, 0.03, core, 0.35 + 0.5 * beat, 0.6);
    s.ring(0, 0, R * 0.66, 0.045, col, 0.25 + 0.35 * beat, 0.6);
    // V 形箭头：每个循环上升一次，相位依次错开 → 无缝
    for (let i = 0; i < n; i++) {
      const u = fract(t + i / n);
      const al = Math.sin(u * Math.PI);
      if (al <= 0.03) continue;
      const y = 0.42 - u * 1.25, w = 0.23 * (0.75 + 0.25 * al);
      s.line(-w, y + 0.07, 0, y - 0.11, 0.085, col, al, true);
      s.line(w, y + 0.07, 0, y - 0.11, 0.085, col, al, true);
      s.line(-w, y + 0.07, 0, y - 0.11, 0.032, core, al * 0.75, true);
      s.line(w, y + 0.07, 0, y - 0.11, 0.032, core, al * 0.75, true);
    }
  },
});

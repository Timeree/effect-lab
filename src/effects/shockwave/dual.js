import { defineEffect, smoothstep, ease, mix } from '../../core/index.js';

// 双重冲击波：两道不同颜色的环先后向外扩散
export default defineEffect({
  id: 'shockwave.dual',
  name: '双重冲击波',
  category: 'shockwave',
  desc: '两道不同颜色的环先后向外扩散，后一道略小',
  fps: 16,
  frames: 14,
  params: { color: '#ffb347', color2: '#6fd3ff', radius: 0.84, gap: 0.28, width: 0.13 },
  schema: [
    { key: 'color', label: '第一道环', type: 'color' },
    { key: 'color2', label: '第二道环', type: 'color' },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.3, max: 0.9, step: 0.01 },
    { key: 'gap', label: '间隔', type: 'range', min: 0, max: 0.6, step: 0.01 },
    { key: 'width', label: '环宽', type: 'range', min: 0.03, max: 0.3, step: 0.005 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), col2 = c.color('color2');
    // 一道环：tt 为它自己的进度（0..1）
    const ringAt = (tt, rc, k) => {
      if (tt <= 0 || tt >= 1) return;
      const fade = 1 - smoothstep(0.4, 1, tt);
      const R = p.radius * k * (0.08 + 0.92 * ease.outCubic(tt));
      const w = p.width * (1 - 0.6 * tt);
      s.ring(0, 0, R, w, rc, fade, 0.75, true);
      s.ring(0, 0, R, w * 0.4, mix(rc, [1, 1, 1], 0.75), fade, 0.75, true);
      s.ring(0, 0, R * 0.8, w * 0.3, rc, fade * 0.35, 1, true); // 内侧余波
    };
    ringAt(t, col, 1);
    ringAt((t - p.gap) / (1 - p.gap), col2, 0.84);
    const fl = 1 - smoothstep(0, 0.3, t);
    if (fl > 0.01) s.glow(0, 0, 0.35, col, fl * 0.9, 1.6);
  },
});

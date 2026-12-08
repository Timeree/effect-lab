import { defineEffect, TAU, fract, smoothstep, sdHex } from '../../core/index.js';

// 能量涟漪：从中心不断向外扩散的同心涟漪（圆形 / 六边形）
export default defineEffect({
  id: 'shockwave.ripple',
  name: '能量涟漪',
  category: 'shockwave',
  desc: '从中心不断向外扩散的同心涟漪，可循环',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#6fe0ff', core: '#ffffff', count: 3, radius: 0.82, style: 'circle' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['circle', '圆形'], ['hex', '六边形']] },
    { key: 'count', label: '涟漪圈数', type: 'range', min: 1, max: 6, step: 1 },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.3, max: 0.9, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const n = Math.max(1, Math.round(p.count));
    const hex = p.style === 'hex';
    s.eachIn(0, 0, p.radius * 1.1 + 0.06, (x, y, px, py) => {
      const d = hex ? sdHex(x, y) : Math.hypot(x, y);
      if (d > p.radius + 0.05) return;
      let v = 0, h = 0;
      for (let i = 0; i < n; i++) {
        const ph = fract(t + i / n); // 整数份相位 → 首尾无缝
        const k = Math.max(0, 1 - Math.abs(d - p.radius * (0.06 + 0.94 * ph)) / (0.05 + 0.07 * (1 - ph)));
        const a = smoothstep(0, 0.12, ph) * Math.pow(1 - ph, 1.1); // 出生与消失都为零
        if (k * a > v) v = k * a;
        if (k * k * k * a > h) h = k * k * k * a;
      }
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], v);
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], h);
    });
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    s.glow(0, 0, 0.2 + 0.06 * beat, col, 0.35 + 0.3 * beat, 2);
  },
});

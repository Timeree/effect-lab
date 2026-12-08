import { defineEffect, TAU, ease } from '../../core/index.js';

// 十字闪光：命中 / 暴击用的星形闪光，瞬间展开后消散
export default defineEffect({
  id: 'flash.burst',
  name: '十字闪光',
  category: 'flash',
  desc: '命中、暴击用的星形闪光：瞬间展开后消散，尖峰数可调',
  fps: 18,
  frames: 8,
  params: { color: '#ffe9a0', core: '#ffffff', points: 4, length: 0.95, body: 0.5, rot: 0 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'points', label: '尖峰数', type: 'range', min: 2, max: 12, step: 1 },
    { key: 'length', label: '长度', type: 'range', min: 0.3, max: 1, step: 0.01 },
    { key: 'body', label: '中心厚度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'rot', label: '旋转', type: 'range', min: -90, max: 90, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const grow = ease.outCubic(Math.min(1, t / 0.3));
    const fade = Math.pow(1 - t, 1.4);
    const L = p.length * (0.35 + 0.65 * grow);
    const n = Math.round(p.points), rot = (p.rot * Math.PI) / 180;
    const rc = 0.34 * (1 - 0.65 * t); // 中心亮核半径
    s.each((x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > 1) return;
      const a = Math.atan2(y, x) + rot;
      const ca = Math.abs(Math.cos(a * n * 0.5));
      const wide = Math.pow(ca, 2), thin = Math.pow(ca, 12);
      // 每根尖峰长短略有不同（种子决定）
      const vary = 0.65 + 0.35 * c.noise.n2(Math.round((a * n) / TAU) * 3.7, 9.1);
      const len = L * vary * (p.body * 0.6 * wide + (1 - p.body * 0.6) * thin + 0.08);
      const f = Math.max(0, 1 - d / len);
      const v = Math.pow(f, 1.5) * fade * 1.6;
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      const fc = Math.max(0, 1 - d / rc);
      const h = fc * fc * fade * 1.2 + f * f * f * thin * fade;
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
  },
});

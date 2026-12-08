import { defineEffect, TAU } from '../../core/index.js';

// 放射光芒：从中心向外的体积光束，长短不一并缓慢旋转
export default defineEffect({
  id: 'light.rays',
  name: '放射光芒',
  category: 'light',
  desc: '从中心射出的体积光束，长短不一，缓慢旋转，可循环',
  loop: true,
  fps: 14,
  params: { color: '#ffd27a', core: '#ffffff', rays: 5, intensity: 1, length: 0.95, twist: 0.5 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'rays', label: '光芒组数', type: 'range', min: 3, max: 7, step: 1 },
    { key: 'intensity', label: '强度', type: 'range', min: 0.2, max: 2, step: 0.01 },
    { key: 'length', label: '长度', type: 'range', min: 0.3, max: 1, step: 0.01 },
    { key: 'twist', label: '扭曲', type: 'range', min: 0, max: 2, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.7, bloom: 0.3 },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const n = Math.min(7, Math.max(3, Math.round(p.rays)));
    const rot = (t * TAU) / n; // 每个循环转过一个对称周期 → 无缝
    const tw = p.twist * 0.35;
    s.each((x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > 1.02 || d < 0.01) return;
      const a = Math.atan2(y, x) + rot + tw * d;
      // 在圆上取噪声 → 角度方向天然周期；乘 n 后以 2π/n 为周期
      const u = Math.cos(a * n) * 1.4 + 7, v = Math.sin(a * n) * 1.4 + 7;
      const ray = Math.pow(noise.n2(u, v), 3) * 3.2;
      const len = p.length * (0.3 + 0.7 * noise.n2(u + 11, v + 5));
      const f = Math.max(0, 1 - d / len);
      const v2 = ray * f * (0.35 + 0.65 * f) * p.intensity * (0.82 + 0.18 * Math.sin(t * TAU * 2 + d * 9));
      if (v2 > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v2));
      const k = f * f * f * Math.min(1, ray) * p.intensity;
      if (k > 0.01) s.addPx(px, py, core[0], core[1], core[2], k * 0.6);
    });
    s.glow(0, 0, 0.22, core, 0.9 * p.intensity, 2);
  },
});

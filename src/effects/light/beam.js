import { defineEffect, TAU, smoothstep } from '../../core/index.js';

// 能量光束：自上而下的光柱，内部有向下流动的条纹，底部带地面光斑
export default defineEffect({
  id: 'light.beam',
  name: '能量光束',
  category: 'light',
  desc: '从天而降的能量光柱，条纹向下流动，底部有地面光斑',
  loop: true,
  fps: 11,
  frames: 8,
  aspect: [1, 2],
  params: { color: '#59c8ff', core: '#ffffff', width: 0.2, flow: 0.9, flicker: 0.3, base: 0.7 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'width', label: '宽度', type: 'range', min: 0.05, max: 0.45, step: 0.01 },
    { key: 'flow', label: '流动强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'flicker', label: '闪烁', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'base', label: '地面光斑', type: 'range', min: 0, max: 1.2, step: 0.01 },
  ],
  post: { levels: 10, dither: 0.6, bloom: 0.35 },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const fl = 1 - p.flicker * (0.5 - 0.5 * Math.sin(t * TAU * 3 + 1.5 * Math.sin(t * TAU * 7)));
    const P = 4; // 整数周期 → 首尾无缝
    s.each((x, y, px, py) => {
      const edge = smoothstep(1, 0.8, Math.abs(y));
      const n = noise.pfbm2(x * 7 + 3, y * 2 - t * P, P, 2);
      const w = p.width * (0.7 + 0.6 * n) * fl;
      const q = (x * x) / (w * w);
      if (q > 9) return;
      const sheath = Math.exp(-q) * (0.5 + 0.5 * p.flow * n) * edge * fl;
      if (sheath > 0.01) s.addPx(px, py, col[0], col[1], col[2], sheath);
      const k = Math.exp(-q / 0.1) * edge * fl * (0.7 + 0.3 * n);
      if (k > 0.01) s.addPx(px, py, core[0], core[1], core[2], k);
    });
    if (p.base > 0) {
      // 地面光斑：压扁的椭圆光晕 + 落点亮芯
      s.eachIn(0, 0.8, 0.5, (x, y, px, py) => {
        const e = Math.hypot(x / 0.46, (y - 0.8) / 0.13);
        const v = Math.max(0, 1 - e);
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], v * v * p.base * fl * 0.8);
        const k = Math.max(0, 1 - e * 2.4);
        if (k > 0.01) s.addPx(px, py, core[0], core[1], core[2], k * k * p.base * fl * 0.8);
      });
    }
  },
});

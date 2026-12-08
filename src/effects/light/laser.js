import { defineEffect, TAU } from '../../core/index.js';

// 激光束：竖贯画面的能量束，可平铺；三种样式（恒定 / 脉冲 / 双螺旋）
export default defineEffect({
  id: 'light.laser',
  name: '激光束',
  category: 'light',
  desc: '竖贯画面的激光束，上下可无缝平铺；支持恒定、脉冲、双螺旋三种样式',
  bleed: true, // 设计上就竖贯画面，不需要自动取景
  loop: true,
  fps: 13,
  frames: 8,
  aspect: [1, 4],
  params: { color: '#ff4d6d', core: '#ffffff', width: 0.11, intensity: 1, style: 'pulse' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['solid', '恒定'], ['pulse', '脉冲'], ['helix', '双螺旋']] },
    { key: 'width', label: '宽度', type: 'range', min: 0.03, max: 0.15, step: 0.005 },
    { key: 'intensity', label: '强度', type: 'range', min: 0.2, max: 1.5, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.35 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const ws = p.width, wc = ws * 0.3;
    const k = p.intensity;
    s.each((x, y, px, py) => {
      let v = 0, h = 0;
      if (p.style === 'helix') {
        // 两股相位相反的正弦束互相缠绕（沿竖直方向延伸）
        const ph = y * TAU - t * TAU * 2;
        const x1 = Math.sin(ph) * ws * 1.1;
        const d1 = (x - x1) / (ws * 0.55), d2 = (x + x1) / (ws * 0.55);
        const front = Math.cos(ph) > 0 ? 1 : 0.55; // 朝前的一股更亮，形成前后层次
        const s1 = Math.exp(-d1 * d1) * front, s2 = Math.exp(-d2 * d2) * (1.55 - front);
        v = Math.max(s1, s2);
        h = Math.max(Math.exp(-(d1 * d1) / 0.15) * front, Math.exp(-(d2 * d2) / 0.15) * (1.55 - front));
        v += Math.exp(-(x * x) / (wc * wc)) * 0.35;
      } else {
        const m = p.style === 'pulse' ? 0.6 + 0.4 * Math.pow(0.5 + 0.5 * Math.sin(y * TAU - t * TAU * 3), 2) : 0.9 + 0.1 * Math.sin(t * TAU * 4);
        const w = ws * (p.style === 'pulse' ? 0.8 + 0.3 * m : 1);
        const q = (x * x) / (w * w);
        if (q > 9) return;
        v = Math.exp(-q) * m;
        h = Math.exp(-(x * x) / (wc * wc)) * (p.style === 'pulse' ? m * m : 1);
      }
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v * k));
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h * k));
    });
  },
});

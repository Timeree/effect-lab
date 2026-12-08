import { defineEffect, TAU } from '../../core/index.js';

// 激光弹：细长的能量弹（亮芯 + 外鞘），弹头朝上居中
export default defineEffect({
  id: 'projectile.bolt',
  name: '激光弹',
  category: 'projectile',
  desc: '弹头朝上、居中悬停的细长能量弹：亮芯加外鞘；光弹、细针、波动三种样式',
  loop: true,
  fps: 10,
  frames: 8,
  params: { color: '#ff4d6d', core: '#ffffff', length: 0.5, width: 0.1, style: 'bolt' },
  schema: [
    { key: 'color', label: '能量色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['bolt', '光弹'], ['needle', '细针'], ['wave', '波动']] },
    { key: 'length', label: '弹体长度', type: 'range', min: 0.2, max: 0.9, step: 0.01 },
    { key: 'width', label: '弹体粗细', type: 'range', min: 0.05, max: 0.22, step: 0.005 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.35 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const needle = p.style === 'needle', wave = p.style === 'wave';
    const L = p.length * (needle ? 2.6 : 2.0), W = p.width * (needle ? 0.8 : 1.5);
    const tipY = -L / 2; // 弹尖朝上，整体居中
    const sd = c.rngAt(3), jitter = sd.range(-0.004, 0.004), gain = sd.range(0.92, 1.08); // 随种子轻微偏移与明暗
    s.each((x, y, px, py) => {
      x += jitter;
      const al = y - tipY; // 距弹尖的距离（向下为正）
      if (al < -W || al > L) return;
      const u = al / L;
      let v, h;
      if (wave) {
        // 正弦波带：越靠后摆幅越大、越淡
        const xc = Math.sin(al * 13 + t * TAU * 3) * W * 1.5 * Math.min(1, u * 3) * (1 - 0.5 * u);
        const q = (x - xc) / (W * 0.5);
        v = Math.exp(-q * q) * Math.pow(1 - u, 0.7);
        h = Math.exp(-q * q * 5) * Math.pow(1 - u, 1.6);
      } else if (needle) {
        // 细针：细长，尾部收尖
        const q = x / (W * 0.5 * (1 - 0.75 * u) + 1e-4);
        v = Math.exp(-q * q) * Math.pow(1 - u, 1.2);
        h = Math.exp(-q * q * 4) * Math.pow(1 - u, 2.5);
      } else {
        // 光弹：胶囊形的亮芯 + 外鞘
        const d = al < 0 ? Math.hypot(al, x) : al > L * 0.8 ? Math.hypot(al - L * 0.8, x) : Math.abs(x);
        const q = d / (W * 0.5);
        v = Math.exp(-q * q * 0.8) * (1 - 0.55 * u);
        h = Math.exp(-q * q * 5) * (1 - 0.75 * u);
      }
      // 沿弹体向上流动的能量亮带
      const pulse = 0.5 + 0.5 * Math.sin(al * 22 - t * TAU * 2);
      v *= 0.7 + 0.5 * pulse;
      h *= 0.65 + 0.65 * pulse;
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v * gain));
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h * gain));
    });
    s.glow(0, tipY + L * 0.3, W * 2.6, col, 0.4, 2);
    s.glint(0, tipY, W * 1.3, core, 0.9, 0);
  },
});

import { defineEffect, TAU, smoothstep, pulse } from '../../core/index.js';

// 闪烁警示：信标 / 警报灯
export default defineEffect({
  id: 'flash.blink',
  name: '闪烁警示',
  category: 'flash',
  desc: '信标、警报灯：常亮闪烁、频闪、旋转警灯三种样式',
  loop: true,
  fps: 16,
  params: { color: '#ff3b4e', core: '#ffffff', count: 2, radius: 0.5, style: 'blink' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['blink', '闪烁'], ['strobe', '频闪'], ['siren', '旋转警灯']] },
    { key: 'count', label: '次数/循环', type: 'range', min: 1, max: 8, step: 1 },
    { key: 'radius', label: '大小', type: 'range', min: 0.2, max: 0.7, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const n = Math.max(1, Math.round(p.count));
    const ph = ((t + c.rngAt(0).next()) * n) % 1; // 种子定起始相位;n = 每循环闪烁次数
    const R = p.radius;
    if (p.style === 'strobe') {
      // 每个周期两次短促的强闪
      const on = Math.max(pulse(ph, 0, 0.04, 0.1, 0.2), pulse(ph, 0.3, 0.34, 0.4, 0.52));
      s.glow(0, 0, R * 1.25, col, on, 1.5);
      s.glow(0, 0, R * 0.5, core, on * 1.3, 2);
      s.glint(0, 0, R * 1.5, core, on, Math.PI / 4, 0.08);
    } else if (p.style === 'siren') {
      const a = t * TAU;
      s.each((x, y, px, py) => {
        const d = Math.hypot(x, y);
        if (d > R * 1.7) return;
        const ca = Math.cos(Math.atan2(y, x) - a);
        const beam = Math.pow(Math.max(0, ca), 5) + Math.pow(Math.max(0, -ca), 5);
        const v = beam * Math.max(0, 1 - d / (R * 1.7)) * (0.5 + 0.5 * (1 - d / (R * 1.7)));
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], v);
      });
      s.glow(0, 0, R * 0.32, core, 1, 2);
    } else {
      const on = smoothstep(0, 0.08, ph) * (1 - smoothstep(0.45, 0.62, ph));
      s.glow(0, 0, R, col, on * 0.9, 2);
      s.glow(0, 0, R * 0.36, core, on, 2);
      s.glint(0, 0, R * 1.35, col, on * 0.85, 0, 0.06);
    }
  },
});

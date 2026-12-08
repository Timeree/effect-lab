import { defineEffect, mix, energyRamp } from '../../core/index.js';

// 火焰燃烧：一片燃烧的火焰（俯视的篝火 / 地面火），用滚动噪声做出跳动的火舌
export default defineEffect({
  id: 'misc.fire',
  name: '火焰燃烧',
  category: 'misc',
  desc: '一片燃烧的火焰：滚动噪声做出跳动的火舌，火焰、蓝火、绿火三种样式',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#ff6a1f', core: '#fff0a8', radius: 0.6, intensity: 1, style: 'flame' },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '焰心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['flame', '火焰'], ['blue', '蓝火'], ['green', '绿火']] },
    { key: 'radius', label: '范围', type: 'range', min: 0.2, max: 0.8, step: 0.01 },
    { key: 'intensity', label: '强度', type: 'range', min: 0.4, max: 2, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.3 },
  render(c) {
    const { s, t, p, noise } = c;
    let col = c.color('color'), core = c.color('core');
    if (p.style === 'blue') { col = mix(col, [0.16, 0.45, 1], 0.9); core = mix(core, [0.88, 0.96, 1], 0.7); }
    else if (p.style === 'green') { col = mix(col, [0.22, 1, 0.32], 0.9); core = mix(core, [0.94, 1, 0.82], 0.7); }
    const R = p.radius, P = 4, oy = 0.32; // 整数周期 → 无缝
    const ramp = energyRamp(col, core, 0.3);
    s.disc(0, oy, R * 1.6, col, 0.2 * p.intensity, 1, true); // 地面辉光
    s.each((x, y, px, py) => {
      const yy = y - oy;
      const d = Math.hypot(x / (R * (yy < 0 ? 0.9 : 1.15)), yy / (R * (yy < 0 ? 1.55 : 0.7))); // 上长下短的火形
      const base = 1.15 - d;
      if (base <= 0) return;
      const n = noise.pfbm2(x * 3.2 + 5, yy * 2.2 + t * P, P, 3); // 整体翻滚
      const st = noise.pfbm2(x * 7 + 11, yy * 1.4 + t * P * 2, P, 2); // 竖向火舌
      const h = base * 0.85 + ((n - 0.5) * 1.5 + (st - 0.5) * 0.9) * Math.min(1, base * 2.2);
      if (h > 0.02) s.heatPx(px, py, h * p.intensity);
    });
    s.emit(ramp, false, 1);
  },
});

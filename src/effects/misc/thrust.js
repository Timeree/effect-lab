import { defineEffect, TAU, energyRamp } from '../../core/index.js';

// 推进器：循环的推进器尾焰（尾焰沿方向喷出，喷口在反方向）
export default defineEffect({
  id: 'misc.thrust',
  name: '推进器',
  category: 'misc',
  desc: '循环的推进器尾焰：火焰、离子、等离子三种样式；移动鼠标改变喷射方向',
  loop: true,
  fps: 12,
  frames: 8,
  interactive: { hint: '移动鼠标改变喷射方向' },
  params: { color: '#ff7a2e', core: '#fff3c4', length: 1.3, width: 0.55, style: 'flame', angle: 180 },
  schema: [
    { key: 'color', label: '尾焰色', type: 'color' },
    { key: 'core', label: '焰心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['flame', '火焰'], ['ion', '离子'], ['plasma', '等离子']] },
    { key: 'length', label: '长度', type: 'range', min: 0.3, max: 1.5, step: 0.01 },
    { key: 'width', label: '宽度', type: 'range', min: 0.1, max: 0.7, step: 0.01 },
    { key: 'angle', label: '方向', type: 'range', min: -180, max: 180, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.3 },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const ion = p.style === 'ion', plasma = p.style === 'plasma';
    const dir = c.angle('angle'), cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -cd * 0.74, oy = -sd * 0.74; // 喷口位置
    const W = p.width, P = 4; // 整数周期 → 无缝
    const L = p.length * (ion ? 0.94 + 0.06 * Math.sin(t * TAU * 2) : 0.85 + 0.15 * Math.sin(t * TAU * 3) * Math.sin(t * TAU * 2 + 1));
    const ramp = energyRamp(col, core, ion ? 0.45 : plasma ? 0.5 : 0.3);
    s.line(ox - cd * 0.16, oy - sd * 0.16, ox, oy, W * 0.75, [0.5, 0.55, 0.65], 1, false); // 喷口
    s.each((x, y, px, py) => {
      const rx = x - ox, ry = y - oy;
      const u = rx * cd + ry * sd; // 沿喷流方向
      if (u <= 0 || u > L * 1.15) return;
      const v = ry * cd - rx * sd; // 垂直方向
      const k = u / L;
      let h;
      if (ion) {
        const w = W * 0.34 * (1 - 0.45 * k);
        const dia = 0.5 + 0.5 * Math.cos(u * 15 - t * TAU * 2); // 激波菱形
        h = Math.pow(Math.max(0, 1 - Math.abs(v) / w), 1.5) * Math.pow(1 - k, 0.45) * (0.55 + 0.75 * dia);
      } else {
        // 噪声沿喷流滚动；等离子用更高频、更强的侵蚀 → 碎成一团团的湍流
        const n = noise.pfbm2(v * (plasma ? 6 : 4) + (plasma ? 9 : 3), u * (plasma ? 5 : 3.5) - t * P * (plasma ? 2 : 1), P, 3);
        const w = W * (plasma ? 0.6 : 0.5) * Math.pow(Math.max(0, 1 - k), plasma ? 0.35 : 0.42) * (plasma ? 1 : 0.8 + 0.25 * Math.sin(u * 7 - t * TAU * 2));
        if (w <= 0.001) return;
        const e = Math.abs(v) / w / (plasma ? 0.35 + 1.3 * n : 0.55 + 0.9 * n);
        if (e >= 1) return;
        const tex = plasma ? (0.1 + 2.4 * n * n) * (0.7 + 0.4 * Math.sin(u * 13 - t * TAU * 3)) : 0.35 + 1.4 * n;
        h = Math.pow(1 - e, plasma ? 0.6 : 0.8) * (1 - 0.6 * k) * tex;
      }
      if (h * 1.7 > 0.02) s.heatPx(px, py, h * 1.7);
    });
    s.emit(ramp, false, 1);
    s.disc(ox, oy, W * 0.7, col, 0.5, 1, true);
    s.disc(ox + cd * 0.06, oy + sd * 0.06, W * 0.28, core, 0.8, 1, true);
  },
});

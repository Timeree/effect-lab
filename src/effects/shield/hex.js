import { defineEffect, TAU, smoothstep, sdHex, hash1 } from '../../core/index.js';

// 六边形网格（平顶）：格子中心 + 到边线的归一化距离（0 = 中心，1 = 边线）
const hexAt = (x, y, size, o) => {
  const q = (2 / 3) * x / size, r = (y / Math.sqrt(3) - x / 3) / size;
  let rx = Math.round(q), rz = Math.round(r);
  const ry = -rx - rz, dx = Math.abs(rx - q), dy = Math.abs(ry + q + rz), dz = Math.abs(rz - r);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy <= dz) rz = -rx - ry;
  o.cx = size * 1.5 * rx;
  o.cy = size * Math.sqrt(3) * (rz + rx / 2);
  o.edge = sdHex(x - o.cx, y - o.cy) / (size * 0.8660254);
  o.id = rx * 73856093 ^ rz * 19349663;
  return o;
};

// 六边形护盾：圆形区域内的六边形网格，格线发光，一道微光带周期性扫过
export default defineEffect({
  id: 'shield.hex',
  name: '六边形护盾',
  category: 'shield',
  desc: '圆形区域内的六边形网格，格线发光，微光带周期性扫过，边缘更亮',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#4de8c2', core: '#eafff8', radius: 0.82, cell: 0.16, sweep: 0.8, fill: 0.12, style: 'dome' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['dome', '穹顶'], ['grid', '仅格线']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.92, step: 0.01 },
    { key: 'cell', label: '格子大小', type: 'range', min: 0.1, max: 0.4, step: 0.01 },
    { key: 'sweep', label: '扫光强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'fill', label: '内部填充', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, dome = p.style === 'dome';
    const bp = -0.3 + 1.6 * t; // 扫光带位置：首尾都在盾外 → 循环无缝
    const hc = {};
    s.eachIn(0, 0, R + 0.04, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R) return;
      hexAt(x, y, p.cell, hc);
      const line = smoothstep(0.8, 0.93, hc.edge); // 格线
      const u = (x * 0.6 + y * 0.8) / (2 * R) + 0.5;
      const band = Math.max(0, 1 - Math.abs(u - bp) / 0.17) * p.sweep;
      const tw = 0.7 + 0.3 * Math.sin((t + hash1(hc.id, 3)) * TAU); // 每格微微闪烁
      let v = line * (0.75 + 0.25 * tw) * (1 + band * 0.9);
      let h = line * (0.3 + band * 0.8);
      if (dome) {
        const fres = Math.pow(d / R, 3); // 菲涅尔：越靠边越亮
        v += p.fill * (0.35 + 0.65 * fres) * (1 + band * 0.8) + fres * 0.28 + smoothstep(R - 0.05, R, d) * 1.1;
        h += smoothstep(R - 0.04, R, d) * 0.7;
      } else {
        v += smoothstep(R - 0.025, R, d) * 0.9; // 外框
        h += smoothstep(R - 0.02, R, d) * 0.4;
      }
      s.addPx(px, py, col[0], col[1], col[2], Math.min(1.4, v));
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
  },
});

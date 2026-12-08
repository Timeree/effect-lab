import { defineEffect, clamp, fract, lerp, smoothstep, ease, pulse, sdHex } from '../../core/index.js';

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
  return o;
};

// 护盾充能：格子逐步点亮（自下而上或由中心向外），伴随向内收拢的环，完成时整体闪亮
export default defineEffect({
  id: 'shield.charge',
  name: '护盾充能',
  category: 'shield',
  desc: '格子逐步点亮，伴随向内收拢的环，完成时整体闪亮',
  fps: 16,
  frames: 18,
  params: { color: '#4de8c2', core: '#ffffff', radius: 0.82, cell: 0.16, style: 'rise' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['rise', '自下而上'], ['radial', '由中心向外']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.92, step: 0.01 },
    { key: 'cell', label: '格子大小', type: 'range', min: 0.1, max: 0.4, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, rise = p.style === 'rise';
    const prog = ease.inOutQuad(clamp(t / 0.8));
    const flash = pulse(t, 0.78, 0.85, 0.87, 0.96); // 充能完成时整体闪亮
    const front = rise ? lerp(R + 0.15, -R - 0.15, prog) : prog * (R + 0.15); // 点亮前沿
    const ringK = 1 - smoothstep(0.78, 0.95, t);
    const hc = {};
    s.eachIn(0, 0, R + 0.04, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R) return;
      hexAt(x, y, p.cell, hc);
      const line = smoothstep(0.8, 0.93, hc.edge);
      const q = rise ? y : d; // 与点亮前沿比较的量
      const lit = smoothstep(front - 0.02, front + 0.1, q);
      const ignite = clamp(1 - Math.abs(q - front) / 0.14); // 刚被点亮的一圈更亮
      let rings = 0; // 向内收拢的环
      for (let i = 0; i < 3; i++) {
        const ph = fract(t * 2.4 + i / 3);
        const k = 1 - Math.abs(d - R * (1 - ph)) / 0.035;
        if (k > 0) rings = Math.max(rings, k * smoothstep(0, 0.15, ph) * (1 - 0.6 * ph));
      }
      const rim = smoothstep(R - 0.05, R, d);
      const v = (line * (0.2 + 0.8 * lit) + 0.05 * lit + Math.pow(d / R, 3) * 0.28 * lit + rim * (0.2 + 0.8 * lit))
        * (1 + ignite * 0.6) + rings * ringK * 0.9;
      s.addPx(px, py, col[0], col[1], col[2], Math.min(1.4, v));
      const h = line * 0.3 * lit + ignite * (0.25 + 0.5 * line) + flash * (0.12 + 0.55 * line) + rings * ringK * 0.5;
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
    if (flash > 0.01) s.glow(0, 0, R, col, flash * 0.35, 1.5);
  },
});

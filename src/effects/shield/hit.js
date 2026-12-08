import { defineEffect, clamp, smoothstep, ease, sdHex } from '../../core/index.js';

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

// 护盾受击：六边形护盾上，从落点向外传播的涟漪环，落点附近的格子先闪白再褪去
export default defineEffect({
  id: 'shield.hit',
  name: '护盾受击',
  category: 'shield',
  desc: '六边形护盾受击：从落点向外传播的涟漪环，附近的格子先闪白再褪去',
  fps: 18,
  frames: 14,
  interactive: { hint: '移动鼠标选择受击落点' },
  params: { color: '#4de8c2', core: '#ffffff', radius: 0.82, cell: 0.16, x: 0.25, y: -0.2, ripple: 0.6 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.92, step: 0.01 },
    { key: 'cell', label: '格子大小', type: 'range', min: 0.1, max: 0.4, step: 0.01 },
    { key: 'x', label: '落点 X', type: 'range', min: -0.7, max: 0.7, step: 0.01 },
    { key: 'y', label: '落点 Y', type: 'range', min: -0.7, max: 0.7, step: 0.01 },
    { key: 'ripple', label: '涟漪范围', type: 'range', min: 0.2, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius;
    let [ix, iy] = c.point('x', 'y');
    const il = Math.hypot(ix, iy);
    if (il > R * 0.75) { ix *= (R * 0.75) / il; iy *= (R * 0.75) / il; } // 落点收在盾内
    const base = 1 - smoothstep(0.55, 1, t); // 末尾护盾整体淡出
    const front = p.ripple * ease.outCubic(t); // 涟漪前沿到落点的距离
    const hc = {};
    s.eachIn(0, 0, R + 0.04, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R) return;
      hexAt(x, y, p.cell, hc);
      const line = smoothstep(0.8, 0.93, hc.edge);
      const cd = Math.hypot(hc.cx - ix, hc.cy - iy); // 格子中心到落点的距离
      const crest = clamp(1 - Math.abs(cd - front) / 0.16); // 波峰：前沿扫过时最亮
      const wake = cd < front ? Math.pow(1 - (front - cd) / (p.ripple * 0.9), 2) : 0; // 波后余辉
      const flash = Math.max(crest, wake * 0.6) * (1 - t);
      const rim = smoothstep(R - 0.05, R, d);
      const v = line * (0.7 + flash * 1.6) + flash * 0.35 + rim * 0.9 + 0.04;
      s.addPx(px, py, col[0], col[1], col[2], Math.min(1.4, v * base));
      const h = (line * 0.25 + flash * (0.3 + 0.7 * line) + rim * 0.5) * base;
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
    // 落点闪光
    const fl = 1 - smoothstep(0, 0.4, t);
    if (fl > 0.01) {
      s.glow(ix, iy, 0.32, col, fl * 1.2, 1.5);
      s.glow(ix, iy, 0.17, core, fl * 1.4, 2);
      s.glint(ix, iy, 0.26, core, fl, 0.4);
    }
  },
});

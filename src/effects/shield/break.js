import { defineEffect, smoothstep, ease, sdHex } from '../../core/index.js';

// 护盾破碎：闪光后各六边形格子从中心向外飞散、旋转并淡出
export default defineEffect({
  id: 'shield.break',
  name: '护盾破碎',
  category: 'shield',
  desc: '六边形护盾碎裂：闪光后各格子从中心向外飞散、旋转并淡出',
  fps: 18,
  frames: 18,
  params: { color: '#4de8c2', core: '#ffffff', radius: 0.72, cell: 0.2, force: 0.45 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.85, step: 0.01 },
    { key: 'cell', label: '格子大小', type: 'range', min: 0.1, max: 0.3, step: 0.01 },
    { key: 'force', label: '飞散力度', type: 'range', min: 0.1, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    const { cell, radius } = c.p, r = c.fork('cells');
    c.cells = [];
    const n = Math.ceil(radius / cell) + 1;
    for (let rx = -n; rx <= n; rx++) {
      for (let ry = -n; ry <= n; ry++) {
        const x = cell * 1.5 * rx, y = cell * Math.sqrt(3) * (ry + rx / 2); // 平顶六边形网格
        const d = Math.hypot(x, y);
        if (d > radius - cell * 0.4) continue;
        c.cells.push({
          x, y, k: r.range(0.6, 1.3), spin: r.range(-1, 1) * 2.4, rot0: r.int(0, 5) * (Math.PI / 3),
          delay: (d / radius) * 0.25 + r.range(0, 0.08), // 中心先碎
        });
      }
    }
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius;
    const fl = 1 - smoothstep(0, 0.22, t);
    if (fl > 0.01) {
      s.glow(0, 0, R * 0.95, col, fl * 1.1, 1.5);
      s.glow(0, 0, R * 0.5, core, fl * 1.3, 2);
    }
    // 一个六边形格子：格线 + 淡淡的填充，hot 为亮芯强度
    const cellAt = (x, y, size, rot, a, hot) => {
      const cr = Math.cos(rot), sr = Math.sin(rot);
      s.eachIn(x, y, size * 1.15, (dx, dy, px, py) => {
        const e = sdHex(((dx - x) * cr + (dy - y) * sr) / size, (-(dx - x) * sr + (dy - y) * cr) / size) / 0.8660254;
        if (e >= 1) return;
        const line = smoothstep(0.72, 0.9, e);
        s.addPx(px, py, col[0], col[1], col[2], (line + 0.16) * a);
        if (hot > 0.01) s.addPx(px, py, core[0], core[1], core[2], line * hot);
      });
    };
    for (const cl of c.cells) {
      const tt = (t - cl.delay) / (1 - cl.delay);
      if (tt <= 0) {
        cellAt(cl.x, cl.y, p.cell, 0, 0.6, 0); // 还没碎的部分
        continue;
      }
      if (tt >= 1) continue;
      const out = ease.outCubic(tt);
      const a = Math.pow(1 - tt, 1.4);
      cellAt(cl.x * (1 + p.force * out * cl.k), cl.y * (1 + p.force * out * cl.k), p.cell * (1 - 0.35 * tt),
        cl.rot0 + cl.spin * out, a, a * (1 - tt) * 0.9);
    }
  },
});

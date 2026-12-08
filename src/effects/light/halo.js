import { defineEffect, TAU, mod } from '../../core/index.js';

// 光环：带彗尾的旋转光环 + 反向旋转的虚线外圈
export default defineEffect({
  id: 'light.halo',
  name: '旋转光环',
  category: 'light',
  desc: '带彗尾的旋转光环，外圈有反向旋转的虚线',
  loop: true,
  fps: 16,
  params: { color: '#5cf2c8', core: '#ffffff', radius: 0.62, comets: 3, tail: 5.5, width: 1, dashes: true },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.25, max: 0.85, step: 0.01 },
    { key: 'comets', label: '光弧数', type: 'range', min: 1, max: 8, step: 1 },
    { key: 'tail', label: '彗尾长度', type: 'range', min: 0.5, max: 8, step: 0.1 },
    { key: 'width', label: '粗细', type: 'range', min: 0.4, max: 2.5, step: 0.01 },
    { key: 'dashes', label: '虚线外圈', type: 'bool' },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, n = Math.max(1, Math.round(p.comets));
    const rot = c.rngAt(0).angle() + (t * TAU) / n; // 一个循环转过一个对称周期 → 无缝
    const seg = TAU / n, w = p.width;
    const R2 = R + 0.13 * w;
    s.eachIn(0, 0, R2 + 0.08, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      const a = Math.atan2(y, x);
      const ph = mod(a + rot, seg) / seg; // 0 = 彗头
      const tail = Math.pow(1 - ph, 8.5 - p.tail);
      const k = Math.max(0, 1 - Math.abs(d - R) / ((0.022 + 0.05 * tail) * w));
      const v = k * k * (0.22 + 0.78 * tail);
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], v);
      const h = k * k * k * tail * tail;
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], h);
      if (p.dashes > 0) {
        const ph2 = mod(a - rot * 2 + 10, seg) / seg;
        if (ph2 * 4 % 1 < 0.5) {
          const k2 = Math.max(0, 1 - Math.abs(d - R2) / 0.018);
          if (k2 > 0) s.addPx(px, py, col[0], col[1], col[2], k2 * 0.5);
        }
      }
    });
    for (let i = 0; i < n; i++) {
      const a = -rot + i * seg;
      s.glint(Math.cos(a) * R, Math.sin(a) * R, 0.11 * w, core, 1, a);
    }
  },
});

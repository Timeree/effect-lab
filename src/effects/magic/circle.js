import { defineEffect, TAU, polar, clamp, mix } from '../../core/index.js';

// 魔法阵：外层双环 + 符文环 + 内接多边形，绕行光点，整体缓慢脉动
const SYM = { hexagram: 6, triangle: 3, square: 4, pentagram: 5 };

export default defineEffect({
  id: 'magic.circle',
  name: '魔法阵',
  category: 'magic',
  desc: '循环旋转的魔法阵：外层双环、符文环与内接多边形，带绕行光点',
  loop: true,
  fps: 12,
  frames: 16,
  params: { color: '#b06bff', core: '#ffffff', radius: 0.78, style: 'hexagram', runes: 12, spin: 1, layers: 2 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '多边形', type: 'select', options: [['hexagram', '六芒星'], ['triangle', '三角'], ['square', '四方'], ['pentagram', '五芒星']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.85, step: 0.01 },
    { key: 'runes', label: '符文数', type: 'int', min: 0, max: 20, step: 1 },
    { key: 'spin', label: '转速', type: 'int', min: 1, max: 4, step: 1 },
    { key: 'layers', label: '层数', type: 'int', min: 1, max: 3, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const r = c.fork('runes');
    // 符文：3x4 格点上一条连通的折线（4 笔）；两种符文交替出现，转过 2 格即重合 → 无缝
    c.glyphs = [0, 1].map(() => {
      let x = r.int(0, 2), y = r.int(0, 3);
      const g = [];
      for (let i = 0; i < 4; i++) {
        const nx = clamp(x + r.int(-1, 1), 0, 2), ny = clamp(y + r.int(-1, 1), 0, 3);
        g.push([x, y, nx, ny]);
        x = nx; y = ny;
      }
      return g;
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), rc = mix(col, core, 0.35);
    const R = p.radius, spin = Math.max(1, Math.round(p.spin)), layers = Math.round(p.layers);
    const sym = SYM[p.style] || 6;
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    const k = 0.7 + 0.3 * beat; // 缓慢脉动
    const rot = (t * TAU * spin) / sym; // 一个循环转过整数个对称周期 → 无缝
    const ring = (r, w, a) => {
      s.ring(0, 0, r, w, col, a, 0.6);
      s.ring(0, 0, r, w * 0.4, core, a * 0.6, 0.6);
    };
    const edge = (pts, step, w, a) => {
      for (let i = 0; i < pts.length; i++) {
        const A = pts[i], B = pts[(i + step) % pts.length];
        s.line(A[0], A[1], B[0], B[1], w, col, a, true);
        s.line(A[0], A[1], B[0], B[1], w * 0.4, core, a * 0.7, true);
      }
      for (const [x, y] of pts) s.disc(x, y, w * 0.75, core, a, 0.4, true);
    };
    const V = (n, a0, r) => Array.from({ length: n }, (_, i) => polar(a0 + (i / n) * TAU, r));

    s.glow(0, 0, R * 1.05, col, 0.2 * k, 1.2);
    ring(R, 0.06, k);
    const Rp = layers >= 2 ? R - 0.2 : R - 0.06; // 多边形外接圆半径
    if (layers >= 2) {
      ring(R - 0.07, 0.035, k * 0.8);
      ring(R - 0.2, 0.035, k * 0.8);
      // 符文环：与多边形反向旋转
      const n = Math.max(0, Math.round(p.runes));
      if (n > 0) {
        const g = n % 2 === 0 ? 2 : 1;
        const a0 = -(t * TAU * spin * g) / n;
        for (let i = 0; i < n; i++) {
          const a = a0 + (i / n) * TAU, ca = Math.cos(a), sa = Math.sin(a), rr = R - 0.135;
          for (const [x0, y0, x1, y1] of c.glyphs[i % g]) {
            const u0 = (x0 - 1) * 0.045, v0 = (y0 - 1.5) * 0.036, u1 = (x1 - 1) * 0.045, v1 = (y1 - 1.5) * 0.036;
            s.line(ca * (rr + v0) - sa * u0, sa * (rr + v0) + ca * u0, ca * (rr + v1) - sa * u1, sa * (rr + v1) + ca * u1, 0.045, rc, k, true);
          }
        }
      }
    }
    // 内接多边形
    if (p.style === 'hexagram') { edge(V(3, rot - Math.PI / 2, Rp), 1, 0.05, k); edge(V(3, rot - Math.PI / 6, Rp), 1, 0.05, k); }
    else if (p.style === 'triangle') edge(V(3, rot - Math.PI / 2, Rp), 1, 0.05, k);
    else if (p.style === 'square') edge(V(4, rot - Math.PI / 4, Rp), 1, 0.05, k);
    else edge(V(5, rot - Math.PI / 2, Rp), 2, 0.05, k);
    if (layers >= 3) edge(V(3, -rot + Math.PI / 2, Rp * 0.45), 1, 0.04, k);
    s.glint(0, 0, 0.1 + 0.05 * beat, core, 0.9);
    // 绕行光点（整数圈 → 无缝）
    for (let i = 0; i < 3; i++) {
      const a = t * TAU * spin + (i / 3) * TAU;
      s.arc(0, 0, R, 0.05, a - 0.7, a, col, k * 0.9, 0.5);
      s.glint(Math.cos(a) * R, Math.sin(a) * R, 0.09, core, 1, a);
    }
  },
});

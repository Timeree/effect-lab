import { defineEffect, TAU, polar, clamp, mix, hueShift } from '../../core/index.js';

// 魔法阵：外层双环 + 符文环 + 内接多边形（沿用原版画法）
const SYM = { hexagram: 6, triangle: 3, square: 4, pentagram: 5 };

// GID-007 星辉法阵 —— 「魔法阵」(magic.circle) 的炫酷增强版：
// 保留双环 + 符文环 + 内接多边形 + 绕行光点的结构,叠加反向旋转的
// 虚线弧环、向内汇聚的螺旋光点、中心印记与虹彩副色环
export default defineEffect({
  id: 'exp.007',
  name: 'GID-007 星辉法阵',
  category: 'experimental',
  desc: '增强版魔法阵：反向虚线弧环、向内汇聚的螺旋光点、中心印记与虹彩副色',
  loop: true,
  fps: 12,
  frames: 16,
  params: { color: '#b06bff', core: '#ffffff', style: 'hexagram', radius: 0.78, runes: 12, spin: 1, layers: 2, motes: 16 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '多边形', type: 'select', options: [['hexagram', '六芒星'], ['triangle', '三角'], ['square', '四方'], ['pentagram', '五芒星']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.85, step: 0.01 },
    { key: 'runes', label: '符文数', type: 'int', min: 0, max: 20, step: 1 },
    { key: 'spin', label: '转速', type: 'int', min: 1, max: 4, step: 1 },
    { key: 'layers', label: '层数', type: 'int', min: 1, max: 3, step: 1 },
    { key: 'motes', label: '螺旋光点', type: 'int', min: 0, max: 28, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const r = c.fork('runes');
    // 符文：3x4 格点上一条连通的折线（5 笔）；两种符文交替出现，转过 2 格即重合 → 无缝
    c.glyphs = [0, 1].map(() => {
      let x = r.int(0, 2), y = r.int(0, 3);
      const g = [];
      for (let i = 0; i < 5; i++) {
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
    const col2 = hueShift(col, 45); // 虹彩副色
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

    s.glow(0, 0, R * 1.05, col, 0.22 * k, 1.2);
    // 外圈虚线弧环：反向旋转,一个循环整数圈 → 无缝
    const segs = 8;
    for (let i = 0; i < segs; i++) {
      const a0 = -(t * TAU * spin) + (i / segs) * TAU;
      s.arc(0, 0, R + 0.055, 0.022, a0, a0 + (TAU / segs) * 0.45, col2, k * 0.7, 0.5);
    }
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
    // 中心印记：反向旋转的小三边形 + 星芒
    edge(V(3, -rot * 1.5 + Math.PI / 2, R * 0.16), 1, 0.03, k * 0.9);
    s.glint(0, 0, 0.1 + 0.06 * beat, core, 0.9);
    // 螺旋光点：由外向内汇聚（两端淡入淡出 → 无缝）
    const motes = Math.max(0, Math.round(p.motes));
    for (let i = 0; i < motes; i++) {
      const ph = i / motes;
      const u = (t + ph) % 1;
      const rr = R * 0.8 * (1 - u);
      const a = t * TAU * spin + ph * TAU + u * 5;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const al = Math.sin(u * Math.PI) * 0.8;
      s.glow(x, y, 0.03, mix(col, core, 0.5), al, 2);
    }
    // 绕行光点（整数圈 → 无缝）,尾迹更长并带副色辉光
    for (let i = 0; i < 3; i++) {
      const a = t * TAU * spin + (i / 3) * TAU;
      s.arc(0, 0, R, 0.05, a - 0.9, a, col, k * 0.9, 0.5);
      s.glint(Math.cos(a) * R, Math.sin(a) * R, 0.1, core, 1, a);
      s.glow(Math.cos(a) * R, Math.sin(a) * R, 0.08, col2, 0.6, 2);
    }
  },
});

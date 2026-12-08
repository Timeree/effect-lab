import { defineEffect, TAU, polar, clamp, mix, spawn } from '../../core/index.js';

// 魔法阵：外层双环 + 符文环 + 内接多边形，绕行光点，整体缓慢脉动
// 增强：环缘噪声蠕动撕裂、符文逐帧错位闪变、反向旋转内层、向内汇聚的光点粒子。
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
    // 向内汇聚的光点：u = (t + ph) % 1 一圈恰好一次 → 首尾无缝
    c.motes = spawn(c.fork('motes'), 20, (r2) => ({
      ph: r2.range(0, 1), b: r2.range(0.5, 1), sz: r2.range(0.02, 0.036),
    }));
    // 贴外环绕行的火星，带短拖尾
    c.sparks = spawn(c.fork('sparks'), 10, (r2) => ({
      ph: r2.range(0, 1), sz: r2.range(0.03, 0.05), b: r2.range(0.5, 1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), rc = mix(col, core, 0.35);
    const R = p.radius, spin = Math.max(1, Math.round(p.spin)), layers = Math.round(p.layers);
    const sym = SYM[p.style] || 6;
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    const fr = c.rngAt(c.frame);
    const k = (0.7 + 0.3 * beat) * (0.9 + 0.18 * fr.next()); // 缓慢脉动 + 逐帧抖动
    const rot = (t * TAU * spin) / sym; // 一个循环转过整数个对称周期 → 无缝
    const flow = t * 2, flow2 = t * 3; // 整数周期偏移 → 噪声流动无缝
    const ring = (r, w, a) => {
      s.ring(0, 0, r, w, col, a, 0.6);
      s.ring(0, 0, r, w * 0.4, core, a * 0.6, 0.6);
    };
    // 湍流环：半径被噪声扰动并在缺口处撕裂，随时间流动
    const wavyRing = (r, w, a, tears = 0, so = 0) => {
      const N = 60;
      let px = 0, py = 0, po = false;
      for (let i = 0; i <= N; i++) {
        const ang = (i / N) * TAU;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const n = c.noise.pfbm2(ca * 2.4 + so + flow, sa * 2.4 + so, 2, 3);
        const rr = r + (n - 0.5) * (0.012 + 0.5 * w);
        const tn = c.noise.pfbm2(ca * 3.2 + so * 1.7 + flow2, sa * 3.2 + so, 3, 2);
        const on = tears <= 0 ? true : tn > tears + 0.1 * Math.sin(ang * 5 + t * TAU * 2);
        const x = ca * rr, y = sa * rr;
        if (i > 0 && on && po) {
          const j = 0.7 + 0.55 * n;
          s.line(px, py, x, y, w, col, a * j, true);
          s.line(px, py, x, y, w * 0.4, core, a * j * 0.5, true);
        }
        px = x; py = y; po = on;
      }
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
    ring(R, 0.04, k * 0.85);
    wavyRing(R, 0.045, k * 0.65, 0.05, 0.4);
    const Rp = layers >= 2 ? R - 0.2 : R - 0.06; // 多边形外接圆半径
    if (layers >= 2) {
      ring(R - 0.07, 0.03, k * 0.7);
      ring(R - 0.2, 0.03, k * 0.7);
      wavyRing(R - 0.2, 0.03, k * 0.5, 0.1, 2.7);
      // 符文环：与多边形反向旋转，每个符文逐帧亮度/位置错位闪变
      const n = Math.max(0, Math.round(p.runes));
      if (n > 0) {
        const g = n % 2 === 0 ? 2 : 1;
        const a0 = -(t * TAU * spin * g) / n;
        for (let i = 0; i < n; i++) {
          const a = a0 + (i / n) * TAU, ca = Math.cos(a), sa = Math.sin(a), rr = R - 0.135;
          const gr = c.rngAt(c.frame * 131 + i * 17);
          const fl = 0.4 + 0.85 * gr.next();
          const jx = (gr.next() - 0.5) * 0.014, jy = (gr.next() - 0.5) * 0.014;
          for (const [x0, y0, x1, y1] of c.glyphs[i % g]) {
            const u0 = (x0 - 1) * 0.045 + jx, v0 = (y0 - 1.5) * 0.036 + jy;
            const u1 = (x1 - 1) * 0.045 + jx, v1 = (y1 - 1.5) * 0.036 + jy;
            s.line(ca * (rr + v0) - sa * u0, sa * (rr + v0) + ca * u0, ca * (rr + v1) - sa * u1, sa * (rr + v1) + ca * u1, 0.045, rc, k * fl, true);
          }
        }
      }
    }
    // 反向旋转的内层虚线弧环（整数圈 → 无缝）
    const innerR = R * 0.42;
    for (let i = 0; i < 8; i++) {
      const a0 = -(t * TAU * spin) + (i / 8) * TAU;
      const fl = 0.45 + 0.7 * fr.next();
      s.arc(0, 0, innerR, 0.02, a0, a0 + 0.62, col, 0.3 * k * fl, 0.5);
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
    // 贴外环绕行的火星
    for (const sp of c.sparks) {
      const a = (t * spin + sp.ph) * TAU;
      const x = Math.cos(a) * R, y = Math.sin(a) * R;
      const al = (0.4 + 0.55 * fr.next()) * sp.b;
      s.arc(0, 0, R, 0.04, a - 0.5, a, col, al * 0.4, 0.5);
      s.glow(x, y, sp.sz * 0.8, mix(col, core, 0.6), al * 0.7, 2);
    }
    // 向内汇聚的光点：由外边缘螺旋收拢到中心
    for (const m of c.motes) {
      const u = (t + m.ph) % 1;
      const a = t * TAU * spin + m.ph * TAU + u * TAU * 2;
      const rr = R * (0.98 - 0.66 * u);
      const al = Math.sin(Math.PI * u) * (0.5 + 0.5 * fr.next()) * m.b;
      const pa = a - 0.22;
      const pr = rr + 0.05;
      s.line(Math.cos(pa) * pr, Math.sin(pa) * pr, Math.cos(a) * rr, Math.sin(a) * rr, 0.018, mix(col, core, 0.5), al * 0.35, true, 0.7);
      s.glow(Math.cos(a) * rr, Math.sin(a) * rr, m.sz * 0.8, mix(col, core, 0.45), al, 2);
    }
  },
});

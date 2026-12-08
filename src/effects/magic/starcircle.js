import { defineEffect, TAU, polar, clamp, mix, hueShift, spawn } from '../../core/index.js';

// 魔法阵：外层双环 + 符文环 + 内接多边形（沿用原版画法）
const SYM = { hexagram: 6, triangle: 3, square: 4, pentagram: 5 };

// GID-007 星辉法阵 —— 「魔法阵」(magic.circle) 的炫酷增强版：
// 保留双环 + 符文环 + 内接多边形 + 绕行光点的结构,叠加反向旋转的
// 虚线弧环、向内汇聚的螺旋光点、中心印记与虹彩副色环
// 再增强：环缘湍流撕裂、符文逐帧错位闪变、萤火/火星粒子层。
export default defineEffect({
  id: 'magic.starcircle',
  name: '星辉法阵',
  category: 'magic',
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
    // 环间漂浮的萤火
    c.flies = spawn(c.fork('flies'), 22, (r2) => ({
      ph: r2.range(0, 1), rr: r2.range(0.15, 0.95), sz: r2.range(0.008, 0.022), tw: r2.range(0.5, 1.6),
    }));
    // 沿环飞散的火星
    c.sparks = spawn(c.fork('sparks'), 16, (r2) => ({
      ph: r2.range(0, 1), a: r2.angle(), spd: r2.int(1, 2), sz: r2.range(0.008, 0.02), b: r2.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), rc = mix(col, core, 0.35);
    const col2 = hueShift(col, 45); // 虹彩副色
    const R = p.radius, spin = Math.max(1, Math.round(p.spin)), layers = Math.round(p.layers);
    const sym = SYM[p.style] || 6;
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    const fr = c.rngAt(c.frame);
    const k = (0.7 + 0.3 * beat) * (0.9 + 0.18 * fr.next()); // 缓慢脉动 + 逐帧抖动
    const rot = (t * TAU * spin) / sym; // 一个循环转过整数个对称周期 → 无缝
    const flow = t * 2, flow2 = t * 3;
    const ring = (r, w, a) => {
      s.ring(0, 0, r, w, col, a, 0.6);
      s.ring(0, 0, r, w * 0.4, core, a * 0.6, 0.6);
    };
    // 湍流环：半径被噪声扰动并撕出缺口，随时间流动
    const wavyRing = (r, w, a, tears = 0, so = 0) => {
      const N = 60;
      let px = 0, py = 0, po = false;
      for (let i = 0; i <= N; i++) {
        const ang = (i / N) * TAU;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const nv = c.noise.pfbm2(ca * 2.4 + so + flow, sa * 2.4 + so, 2, 3);
        const rr = r + (nv - 0.5) * (0.012 + 0.5 * w);
        const tn = c.noise.pfbm2(ca * 3.2 + so * 1.7 + flow2, sa * 3.2 + so, 3, 2);
        const on = tears <= 0 ? true : tn > tears + 0.1 * Math.sin(ang * 5 + t * TAU * 2);
        const x = ca * rr, y = sa * rr;
        if (i > 0 && on && po) {
          const j = 0.7 + 0.55 * nv;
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

    s.glow(0, 0, R * 1.05, col, 0.22 * k, 1.2);
    // 外圈虚线弧环：反向旋转,一个循环整数圈 → 无缝；每条弧逐帧明灭
    const segs = 8;
    for (let i = 0; i < segs; i++) {
      const a0 = -(t * TAU * spin) + (i / segs) * TAU;
      const fl = 0.45 + 0.7 * fr.next();
      s.arc(0, 0, R + 0.055, 0.022, a0, a0 + (TAU / segs) * 0.45, col2, k * 0.7 * fl, 0.5);
    }
    ring(R, 0.04, k * 0.85);
    wavyRing(R, 0.045, k * 0.6, 0.05, 0.4);
    const Rp = layers >= 2 ? R - 0.2 : R - 0.06; // 多边形外接圆半径
    if (layers >= 2) {
      ring(R - 0.07, 0.03, k * 0.7);
      ring(R - 0.2, 0.03, k * 0.7);
      wavyRing(R - 0.2, 0.03, k * 0.48, 0.1, 2.7);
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
    // 内接多边形
    if (p.style === 'hexagram') { edge(V(3, rot - Math.PI / 2, Rp), 1, 0.05, k); edge(V(3, rot - Math.PI / 6, Rp), 1, 0.05, k); }
    else if (p.style === 'triangle') edge(V(3, rot - Math.PI / 2, Rp), 1, 0.05, k);
    else if (p.style === 'square') edge(V(4, rot - Math.PI / 4, Rp), 1, 0.05, k);
    else edge(V(5, rot - Math.PI / 2, Rp), 2, 0.05, k);
    if (layers >= 3) edge(V(3, -rot + Math.PI / 2, Rp * 0.45), 1, 0.04, k);
    // 中心印记：反向旋转的小三边形 + 星芒
    edge(V(3, -rot * 1.5 + Math.PI / 2, R * 0.16), 1, 0.03, k * 0.9);
    s.glint(0, 0, 0.1 + 0.06 * beat, core, 0.9);
    // 反向旋转的内层虚线弧环（整数圈 → 无缝）
    for (let i = 0; i < 8; i++) {
      const a0 = -(t * TAU * spin) + (i / 8) * TAU;
      const fl = 0.45 + 0.6 * fr.next();
      s.arc(0, 0, R * 0.42, 0.018, a0, a0 + 0.6, col, 0.26 * k * fl, 0.5);
    }
    // 螺旋光点：由外向内汇聚（两端淡入淡出 → 无缝）+ 逐帧明灭
    const motes = Math.max(0, Math.round(p.motes));
    for (let i = 0; i < motes; i++) {
      const ph = i / motes;
      const u = (t + ph) % 1;
      const rr = R * 0.8 * (1 - u);
      const a = t * TAU * spin + ph * TAU + u * 5; // 5 为整数 → 首尾无缝
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const mf = 0.5 + 0.7 * c.rngAt(c.frame * 61 + i * 7).next();
      const al = Math.min(1, Math.sin(u * Math.PI) * 0.8 * mf);
      s.glow(x, y, 0.03, mix(col, core, 0.5), al, 2);
    }
    // 环间漂浮萤火（逐帧闪烁，半径轻微呼吸）
    for (const f of c.flies) {
      const a = t * TAU * spin + f.ph * TAU;
      const rr = R * (0.5 + 0.45 * f.rr) * (1 + 0.05 * Math.sin(TAU * (t * 2 + f.ph)));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const tw = 0.3 + 0.7 * Math.max(0, Math.sin(TAU * (t * 2 + f.ph)));
      const al = f.tw * 0.45 * tw * (0.4 + 0.7 * fr.next());
      s.glow(x, y, f.sz * 1.8, mix(col, core, 0.5), al, 2);
      if (f.tw > 1.25) s.glint(x, y, f.sz, core, al * 0.8, a);
    }
    // 沿环螺旋飞散的火星（整数圈 → 无缝）
    for (const sp of c.sparks) {
      const u = (t * sp.spd + sp.ph) % 1;
      const a = sp.a + t * TAU + u * TAU * 2;
      const rr = R * (0.2 + 0.82 * u);
      const al = Math.sin(Math.PI * u) * (0.35 + 0.5 * fr.next()) * sp.b;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const xp = Math.cos(a - 0.16) * (rr - 0.05), yp = Math.sin(a - 0.16) * (rr - 0.05);
      s.line(xp, yp, x, y, sp.sz * 0.45, mix(col, core, 0.4), al * 0.5, true, 0.7);
      s.glow(x, y, sp.sz, mix(col, core, 0.35), al * 0.7, 2);
    }
    // 绕行光点（整数圈 → 无缝）,尾迹更长并带副色辉光
    for (let i = 0; i < 3; i++) {
      const a = t * TAU * spin + (i / 3) * TAU;
      const fl = 0.6 + 0.5 * fr.next();
      s.arc(0, 0, R, 0.05, a - 0.9, a, col, k * 0.9, 0.5);
      s.glint(Math.cos(a) * R, Math.sin(a) * R, 0.1, core, 1, a);
      s.glow(Math.cos(a) * R, Math.sin(a) * R, 0.08, col2, 0.6 * fl, 2);
    }
  },
});

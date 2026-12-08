import { defineEffect, TAU, clamp, spawn, mix } from '../../core/index.js';

// 符文环绕：符文沿椭圆轨道绕行（伪 3D：远近决定大小与透明度），带短拖尾
// 增强：轨道噪声撕裂、符文逐帧错位闪变、尾迹火星与尘埃粒子、反向内环。
// 符文字形：归一化坐标（0..1，y 向下）下的若干笔画
const RUNES = [
  [[0.5, 0, 0.5, 1], [0.5, 0.22, 1, 0], [0.5, 0.52, 1, 0.3]],
  [[0, 1, 0, 0], [0, 0, 1, 0.42], [1, 0.42, 1, 1]],
  [[0, 0, 0, 1], [0, 0.2, 1, 0.5], [1, 0.5, 0, 0.8]],
  [[0.2, 1, 0.2, 0], [0.2, 0, 1, 0.3], [0.2, 0.42, 1, 0.72]],
  [[0.5, 0, 0.5, 1], [0, 0, 0.5, 0.45], [1, 0, 0.5, 0.45]],
  [[0, 0, 1, 1], [1, 0, 0, 1]],
  [[0, 1, 0.5, 0], [0.5, 0, 1, 1]],
  [[0, 0.5, 1, 0.5], [0.5, 0, 0.5, 1]],
];

export default defineEffect({
  id: 'magic.rune',
  name: '符文环绕',
  category: 'magic',
  desc: '符文沿椭圆轨道绕行，远近决定大小与透明度，带短拖尾',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#c58bff', core: '#ffffff', count: 4, radius: 0.68, tilt: 0.42 },
  schema: [
    { key: 'color', label: '符文色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'count', label: '符文数', type: 'int', min: 3, max: 8, step: 1 },
    { key: 'radius', label: '轨道半径', type: 'range', min: 0.4, max: 0.8, step: 0.01 },
    { key: 'tilt', label: '轨道压扁', type: 'range', min: 0.2, max: 0.8, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    // 按种子从字形表里不重复地挑出 count 个符文
    const r = c.fork('glyph'), pool = RUNES.slice(), n = clamp(Math.round(c.p.count), 3, 8);
    c.glyphs = [];
    for (let i = 0; i < n; i++) c.glyphs.push(pool.splice(r.int(0, pool.length - 1), 1)[0]);
    // 符文尾迹火星
    c.embers = spawn(c.fork('embers'), 34, (r2) => ({
      k: r2.int(0, 7), ph: r2.range(0, 1), sz: r2.range(0.012, 0.03), b: r2.range(0.4, 1),
    }));
    // 轨道平面内的尘埃
    c.dust = spawn(c.fork('dust'), 20, (r2) => ({
      a: r2.angle(), rr: r2.range(0.16, 0.9), ph: r2.range(0, 1), tw: r2.range(0.5, 1.6), sz: r2.range(0.006, 0.014),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, sq = p.tilt, n = c.glyphs.length;
    const fr = c.rngAt(c.frame);
    const at = (a) => [Math.cos(a) * R, Math.sin(a) * R * sq];
    const orb = (a, rp = 1) => [Math.cos(a) * R * rp, Math.sin(a) * R * sq * rp];
    const flow = t * 2; // 整数周期 → 噪声流动无缝
    // 轨道淡线：噪声腐蚀出移动的缺口与轻微半径起伏
    for (let i = 0; i < 40; i++) {
      const a0 = (i / 40) * TAU, a1 = ((i + 1) / 40) * TAU;
      const nv = c.noise.pfbm2(Math.cos(a0) * 3 + flow, Math.sin(a0) * 3, 2, 2);
      if (nv < 0.33) continue;
      const rp = 1 + (nv - 0.5) * 0.035;
      const A = orb(a0, rp), B = orb(a1, rp);
      s.line(A[0], A[1], B[0], B[1], 0.04, col, 0.3 + 0.18 * nv, true);
    }
    s.glow(0, 0, R * 0.9, col, 0.2, 1.5);
    // 反向旋转的内层虚线环
    for (let i = 0; i < 8; i++) {
      const a0 = -(t * TAU) + (i / 8) * TAU;
      const fl = 0.4 + 0.6 * fr.next();
      s.arc(0, 0, R * 0.46, 0.018, a0, a0 + 0.7, col, 0.28 * fl, 0.5);
    }
    // 椭圆轨道内的尘埃
    for (const d of c.dust) {
      const rp = d.rr * (1 + 0.03 * Math.sin(TAU * (t + d.ph)));
      const al = d.tw * 0.2 * Math.max(0, Math.sin(TAU * (t * 2 + d.ph))) * (0.5 + 0.7 * fr.next());
      s.glow(Math.cos(d.a) * R * rp, Math.sin(d.a) * R * sq * rp, d.sz * 2.2, col, al, 2);
    }
    // 由远到近依次绘制
    const list = [];
    for (let i = 0; i < n; i++) list.push({ i, a: t * TAU + (i / n) * TAU }); // 整数圈 → 无缝
    list.sort((u, v) => Math.sin(u.a) - Math.sin(v.a));
    for (const it of list) {
      const [x, y] = at(it.a);
      const k = 0.5 + 0.5 * Math.sin(it.a); // 0 最远 … 1 最近
      const gr = c.rngAt(c.frame * 97 + it.i * 13);
      const fl = 0.45 + 0.8 * gr.next(); // 逐帧明灭
      const jx = (gr.next() - 0.5) * 0.022, jy = (gr.next() - 0.5) * 0.022; // 错位闪变
      const h = 0.36 * (0.72 + 0.4 * k) * (0.9 + 0.2 * gr.next());
      const w = h * 0.68, al = (0.55 + 0.45 * k) * fl;
      for (let j = 0; j < 3; j++) { // 拖尾：沿轨道向后渐细渐隐
        const [ax, ay] = at(it.a - j * 0.16), [bx, by] = at(it.a - (j + 1) * 0.16);
        s.line(ax, ay, bx, by, h * (0.34 - j * 0.08), col, al * (0.6 - j * 0.16), true, 0.7);
      }
      s.glow(x, y, h * 0.9, col, al * 0.3, 2);
      for (const [x0, y0, x1, y1] of c.glyphs[it.i]) { // 符文本体（始终正立）
        s.line(x + (x0 - 0.5) * w + jx, y + (y0 - 0.5) * h + jy, x + (x1 - 0.5) * w + jx, y + (y1 - 0.5) * h + jy, 0.07, col, Math.min(1.3, al), true);
        s.line(x + (x0 - 0.5) * w + jx, y + (y0 - 0.5) * h + jy, x + (x1 - 0.5) * w + jx, y + (y1 - 0.5) * h + jy, 0.03, core, Math.min(1, al * 0.5), true);
      }
    }
    // 符文尾迹火星：沿轨道向后飘散、逐帧闪烁
    for (const e of c.embers) {
      const idx = e.k % n;
      const base = t * TAU + (idx / n) * TAU;
      const u = (t * 2 + e.ph) % 1;
      const a = base - 0.16 - 1.0 * u;
      const [x, y] = orb(a, 1 + 0.12 * u);
      const [px, py] = orb(a - 0.1, 1 + 0.12 * Math.max(0, u - 0.06));
      const al = Math.sin(Math.PI * u) * (0.4 + 0.6 * fr.next()) * e.b;
      const em = mix(col, core, 0.45);
      s.line(px, py, x, y, e.sz * 0.4, em, al * 0.5, true, 0.7);
      s.glow(x, y, e.sz, em, al * 0.7, 2);
    }
  },
});

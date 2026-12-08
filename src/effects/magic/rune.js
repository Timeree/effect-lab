import { defineEffect, TAU, clamp } from '../../core/index.js';

// 符文环绕：符文沿椭圆轨道绕行（伪 3D：远近决定大小与透明度），带短拖尾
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
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, sq = p.tilt, n = c.glyphs.length;
    const at = (a) => [Math.cos(a) * R, Math.sin(a) * R * sq];
    // 轨道淡线
    for (let i = 0; i < 28; i++) {
      const A = at((i / 28) * TAU), B = at(((i + 1) / 28) * TAU);
      s.line(A[0], A[1], B[0], B[1], 0.04, col, 0.35, true);
    }
    s.glow(0, 0, R * 0.9, col, 0.2, 1.5);
    // 由远到近依次绘制
    const list = [];
    for (let i = 0; i < n; i++) list.push({ i, a: t * TAU + (i / n) * TAU }); // 整数圈 → 无缝
    list.sort((u, v) => Math.sin(u.a) - Math.sin(v.a));
    for (const it of list) {
      const [x, y] = at(it.a);
      const k = 0.5 + 0.5 * Math.sin(it.a); // 0 最远 … 1 最近
      const h = 0.36 * (0.72 + 0.4 * k), w = h * 0.68, al = 0.55 + 0.45 * k;
      for (let j = 0; j < 3; j++) { // 拖尾：沿轨道向后渐细渐隐
        const [ax, ay] = at(it.a - j * 0.16), [bx, by] = at(it.a - (j + 1) * 0.16);
        s.line(ax, ay, bx, by, h * (0.34 - j * 0.08), col, al * (0.75 - j * 0.2), true, 0.7);
      }
      s.glow(x, y, h * 0.9, col, al * 0.3, 2);
      for (const [x0, y0, x1, y1] of c.glyphs[it.i]) { // 符文本体（始终正立）
        s.line(x + (x0 - 0.5) * w, y + (y0 - 0.5) * h, x + (x1 - 0.5) * w, y + (y1 - 0.5) * h, 0.07, col, al, true);
        s.line(x + (x0 - 0.5) * w, y + (y0 - 0.5) * h, x + (x1 - 0.5) * w, y + (y1 - 0.5) * h, 0.03, core, al * 0.5, true);
      }
    }
  },
});

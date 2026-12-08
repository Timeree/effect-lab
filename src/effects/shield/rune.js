import { defineEffect, TAU, polar, lerp } from '../../core/index.js';

// 符文护盾：绕环旋转的符文（每个符文由随机笔画生成）+ 内部旋转的星形 + 轻微脉动
export default defineEffect({
  id: 'shield.rune',
  name: '符文护盾',
  category: 'shield',
  desc: '循环的魔法结界：绕环旋转的符文、内部旋转的星形与轻微脉动',
  loop: true,
  fps: 14,
  frames: 24,
  params: { color: '#b98bff', core: '#f4e9ff', runes: 8, radius: 0.78, style: 'hexagram' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['hexagram', '六芒星'], ['square', '四方阵'], ['triangle', '三角阵']] },
    { key: 'runes', label: '符文数', type: 'range', min: 4, max: 12, step: 1 },
    { key: 'radius', label: '半径', type: 'range', min: 0.5, max: 0.85, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    const r = c.fork('glyphs');
    c.glyphs = [];
    for (let g = 0; g < Math.round(c.p.runes); g++) {
      const strokes = [];
      for (let i = r.int(3, 4); i > 0; i--) {
        const x0 = r.int(-1, 1) * 0.3, y0 = r.int(-1, 1) * 0.42;
        let x1 = r.int(-1, 1) * 0.3, y1 = r.int(-1, 1) * 0.42;
        if (x0 === x1 && y0 === y1) x1 = -x0;
        strokes.push([x0, y0, x1, y1]);
      }
      c.glyphs.push(strokes);
    }
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const n = Math.max(3, Math.round(p.runes)), R = p.radius, seg = TAU / n;
    const beat = 0.5 + 0.5 * Math.sin(t * TAU); // 轻微脉动
    const k = 0.75 + 0.25 * beat;
    // 外圈与内圈
    s.ring(0, 0, R + 0.15, 0.04, col, 0.9 * k, 0.5, true);
    s.ring(0, 0, R - 0.15, 0.03, col, 0.7 * k, 0.5, true);
    // 符文：一个循环转过一个符文位，同时各符文错开时间换成下一个字形 → 首尾无缝
    const sz = 0.25;
    for (let i = 0; i < n; i++) {
      const a = i * seg + t * seg;
      const ca = Math.cos(a), sa = Math.sin(a);
      const g = c.glyphs[(i + Math.floor(t + i / n)) % n];
      for (const st of g) {
        // 字形的 x 轴沿切向、y 轴沿径向（字头朝外）
        const x0 = ca * (R - st[1] * sz) - sa * st[0] * sz, y0 = sa * (R - st[1] * sz) + ca * st[0] * sz;
        const x1 = ca * (R - st[3] * sz) - sa * st[2] * sz, y1 = sa * (R - st[3] * sz) + ca * st[2] * sz;
        s.line(x0, y0, x1, y1, 0.055, col, k, true, 0, 0.4);
        s.line(x0, y0, x1, y1, 0.022, core, k * 0.8, true, 0, 0.4);
      }
    }
    // 内部旋转的星形：[边数, 相位, 半径比例]，一个循环转过一个对称周期
    const sym = p.style === 'square' ? 4 : p.style === 'triangle' ? 3 : 6;
    const shapes = p.style === 'square' ? [[4, 0, 1], [4, Math.PI / 4, 0.55]]
      : p.style === 'triangle' ? [[3, 0, 1], [3, Math.PI, 0.5]]
        : [[3, 0, 1], [3, Math.PI, 1]];
    const ri = (R - 0.15) * (0.72 + 0.04 * beat);
    const rot = (t * TAU) / sym;
    for (const [m, ph, kr] of shapes) {
      for (let i = 0; i < m; i++) {
        const a = rot + ph + (i / m) * TAU, b = rot + ph + ((i + 1) / m) * TAU;
        const p0 = polar(a, ri * kr), p1 = polar(b, ri * kr);
        s.line(p0[0], p0[1], p1[0], p1[1], 0.04, col, k, true, 0, 0.5);
        s.line(p0[0], p0[1], p1[0], p1[1], 0.016, core, k * 0.7, true, 0, 0.5);
        s.glint(p0[0], p0[1], 0.09, core, 0.5 + 0.5 * beat, a);
      }
    }
    s.glow(0, 0, ri * 0.8, col, lerp(0.2, 0.45, beat), 2);
  },
});

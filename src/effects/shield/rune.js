import { defineEffect, TAU, polar, lerp, spawn, boltPath, drawBolt, hash1, clamp } from '../../core/index.js';

// 符文护盾：绕环旋转的符文（每个符文由随机笔画生成）+ 内部旋转的星形 + 轻微脉动。
// 叠加：逐帧符文明灭/抖闪、边缘电弧、湍流起伏的结界薄膜、逆向细虚线环与流动的能量微粒。
export default defineEffect({
  id: 'shield.rune',
  name: '符文护盾',
  category: 'shield',
  desc: '循环的魔法结界：旋转符文与星形，叠加逐帧明灭、边缘电弧、湍流结界与流动微粒',
  loop: true,
  fps: 14,
  frames: 24,
  params: { color: '#b98bff', core: '#f4e9ff', runes: 8, radius: 0.78, style: 'hexagram', turb: 0.5, motes: 10, sparks: 2 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['hexagram', '六芒星'], ['square', '四方阵'], ['triangle', '三角阵']] },
    { key: 'runes', label: '符文数', type: 'range', min: 4, max: 12, step: 1 },
    { key: 'radius', label: '半径', type: 'range', min: 0.5, max: 0.85, step: 0.01 },
    { key: 'turb', label: '湍流强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'motes', label: '能量微粒', type: 'range', min: 0, max: 24, step: 1 },
    { key: 'sparks', label: '边缘电弧', type: 'int', min: 0, max: 6, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    const r = c.fork('glyphs');
    c.glyphs = [];
    for (let g = 0; g < clamp(Math.round(c.p.runes), 4, 12); g++) {
      const strokes = [];
      for (let i = r.int(3, 4); i > 0; i--) {
        const x0 = r.int(-1, 1) * 0.3, y0 = r.int(-1, 1) * 0.42;
        let x1 = r.int(-1, 1) * 0.3, y1 = r.int(-1, 1) * 0.42;
        if (x0 === x1 && y0 === y1) x1 = -x0;
        strokes.push([x0, y0, x1, y1]);
      }
      c.glyphs.push(strokes);
    }
    const rm = c.fork('motes');
    c.motes = spawn(rm, clamp(Math.round(c.p.motes), 0, 24), (r) => ({
      a: r.angle(), rr: r.range(0.12, 0.95), spin: r.pick([1, -1]) * r.int(1, 2),
      ph: r.next(), size: r.range(0.018, 0.04),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const n = clamp(Math.round(p.runes), 4, 12), R = p.radius, seg = TAU / n;
    const turb = clamp(p.turb, 0, 1.5), P = 3;
    const fr = c.rngAt(c.frame);
    const gl = 0.85 + 0.3 * fr.next(); // 整帧明暗抖动
    const beat = 0.5 + 0.5 * Math.sin(t * TAU); // 轻微脉动
    const k = (0.9 + 0.22 * beat) * gl;
    // 外圈与内圈
    s.ring(0, 0, R + 0.15, 0.04, col, k, 0.5, true);
    s.ring(0, 0, R - 0.15, 0.03, col, 0.85 * k, 0.5, true);
    // 高频细节层：反向旋转的细虚线环
    for (let i = 0; i < 36; i++) {
      const a0 = -t * TAU + (i / 36) * TAU;
      s.arc(0, 0, R + 0.02, 0.012, a0, a0 + 0.055, core, 0.3 * k, 0.5, true);
    }
    // 湍流边缘：外圈半径随角度的整数谐波起伏 + 时间流动（无缝）
    const segs = 64;
    let ppx = 0, ppy = 0;
    for (let i = 0; i <= segs; i++) {
      const a = (i / segs) * TAU;
      const rr = R + 0.15 + turb * (0.014 * Math.sin(a * 7 - t * TAU) + 0.008 * Math.sin(a * 13 + t * TAU * 2));
      const xx = Math.cos(a) * rr, yy = Math.sin(a) * rr;
      if (i > 0) s.line(ppx, ppy, xx, yy, 0.014, core, 0.55 * k, true, 0, 0.6);
      ppx = xx; ppy = yy;
    }
    // 结界薄膜：低强度湍流明暗，让内部有能量在流动
    s.eachIn(0, 0, R - 0.04, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R - 0.04) return;
      const nz = noise.pfbm2(x * 5 + 2.3, y * 5 - t * P, P, 3) - 0.5;
      const edge = Math.pow(d / (R - 0.04), 2);
      const v = (0.055 + 0.13 * edge) * (0.55 + 0.9 * (nz + 0.5)) * turb;
      if (v > 0.006) s.addPx(px, py, col[0], col[1], col[2], clamp(v, 0, 0.3));
    });
    // 符文：一个循环转过一个符文位，同时各符文错开时间换成下一个字形 → 首尾无缝
    const sz = 0.25;
    for (let i = 0; i < n; i++) {
      const a = i * seg + t * seg;
      const ca = Math.cos(a), sa = Math.sin(a);
      const g = c.glyphs[(i + Math.floor(t + i / n)) % n];
      // 逐帧独立明灭：每个符文有自己的闪烁节奏
      const rg = c.rngAt(c.frame * 53 + i * 977 + 13);
      const flick = 0.5 + 0.5 * rg.next();
      const aa = k * (0.7 + 0.45 * flick);
      for (const st of g) {
        // 字形的 x 轴沿切向、y 轴沿径向（字头朝外）
        const x0 = ca * (R - st[1] * sz) - sa * st[0] * sz, y0 = sa * (R - st[1] * sz) + ca * st[0] * sz;
        const x1 = ca * (R - st[3] * sz) - sa * st[2] * sz, y1 = sa * (R - st[3] * sz) + ca * st[2] * sz;
        s.line(x0, y0, x1, y1, 0.06, col, aa, true, 0, 0.4);
        s.line(x0, y0, x1, y1, 0.024, core, aa * 0.95, true, 0, 0.4);
      }
      s.glint(ca * R, sa * R, 0.05 * (0.6 + flick), core, 0.35 * flick * gl, a);
    }
    // 内部旋转的星形：[边数, 相位, 半径比例]，一个循环转过一个对称周期
    const sym = p.style === 'square' ? 4 : p.style === 'triangle' ? 3 : 6;
    const shapes = p.style === 'square' ? [[4, 0, 1], [4, Math.PI / 4, 0.55]]
      : p.style === 'triangle' ? [[3, 0, 1], [3, Math.PI, 0.5]]
        : [[3, 0, 1], [3, Math.PI, 1]];
    const ri = (R - 0.15) * (0.72 + 0.04 * beat);
    const rot = (t * TAU) / sym;
    let vi = 0;
    for (const [m, ph, kr] of shapes) {
      for (let i = 0; i < m; i++) {
        const a = rot + ph + (i / m) * TAU, b = rot + ph + ((i + 1) / m) * TAU;
        const p0 = polar(a, ri * kr), p1 = polar(b, ri * kr);
        s.line(p0[0], p0[1], p1[0], p1[1], 0.04, col, 1.05 * k, true, 0, 0.5);
        s.line(p0[0], p0[1], p1[0], p1[1], 0.016, core, 0.8 * k, true, 0, 0.5);
        // 顶点逐帧爆闪
        const vf = hash1((vi * 2654435761) ^ (c.frame * 40503), c.noise.seed);
        const vflick = vf > 0.75 ? 0.5 + (vf - 0.75) * 2 : 0.35;
        s.glint(p0[0], p0[1], 0.1, core, (0.35 + 0.6 * beat) * vflick * gl, a);
        vi++;
      }
    }
    s.glow(0, 0, ri * 0.8, col, lerp(0.25, 0.55, beat) * (0.8 + 0.2 * gl), 2);
    // 能量微粒：绕环流动、逐帧闪亮
    for (const m of c.motes) {
      const a = m.a + m.spin * t * TAU;
      const rr = (0.12 + m.rr * (R - 0.04)) * (1 + 0.03 * Math.sin((t + m.ph) * TAU * 2));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const tw = 0.5 + 0.5 * Math.sin((t + m.ph) * TAU * 2);
      const f = hash1((m.ph * 4096) | 0, (c.frame * 31 + c.noise.seed) | 0);
      const flash = f > 0.86 ? (f - 0.86) * 4 : 0;
      s.glow(x, y, m.size * (1.3 + 0.7 * tw), col, (0.2 + 0.3 * tw + 0.35 * flash) * gl, 2);
      s.glint(x, y, m.size * (1.2 + 0.6 * tw), core, (0.35 + 0.5 * tw + 0.5 * flash) * gl, a);
    }
    // 边缘电弧：每帧重新随机
    const ns = clamp(Math.round(p.sparks), 0, 6);
    for (let i = 0; i < ns; i++) {
      const r = c.rngAt(c.frame * 97 + i * 313 + 11);
      const a0 = r.angle();
      const rr0 = R + r.range(-0.05, 0.14), rr1 = R + r.range(-0.03, 0.12);
      const a1 = a0 + r.range(-0.6, 0.6);
      drawBolt(s, boltPath(r, Math.cos(a0) * rr0, Math.sin(a0) * rr0, Math.cos(a1) * rr1, Math.sin(a1) * rr1, 0.16, 3), 0.028, col, core, 0.5 + 0.45 * gl);
    }
  },
});

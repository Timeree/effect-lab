import { defineEffect, TAU, smoothstep, ease, spawn, clamp } from '../../core/index.js';

// 音爆：沿前进方向推进的月牙形激波，两端拖着收向后方顶点的 V 形尾线。
// 叠加湍流起伏的月牙边、逐帧明暗与沿激波崩落的冷凝喷雾。
export default defineEffect({
  id: 'shockwave.sonic',
  name: '音爆',
  category: 'shockwave',
  desc: '沿方向推进的月牙形激波，后方拖着 V 形尾线与冷凝喷雾；移动鼠标可改变前进方向',
  fps: 18,
  frames: 12,
  interactive: { hint: '移动鼠标改变激波前进方向' },
  params: { color: '#9fe8ff', core: '#ffffff', angle: 0, radius: 0.85, arcs: 3, turb: 0.35, spray: 10 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'angle', label: '方向', type: 'range', min: -180, max: 180, step: 1 },
    { key: 'radius', label: '推进距离', type: 'range', min: 0.4, max: 0.9, step: 0.01 },
    { key: 'arcs', label: '激波层数', type: 'range', min: 1, max: 5, step: 1 },
    { key: 'turb', label: '边缘湍流', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'spray', label: '冷凝喷雾', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    // 沿月牙前沿分布、向后方崩落的喷雾粒子（局部坐标：b 为弧上参数）
    c.spray = spawn(c.fork('spray'), clamp(Math.round(c.p.spray), 0, 24), (r, i) => ({
      b: r.range(-1, 1), delay: r.range(0, 0.55), back: r.range(0.05, 0.2),
      side: r.range(-0.05, 0.05), size: r.range(0.01, 0.026), i,
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const dir = c.angle('angle');
    const cd = Math.cos(dir), sd = Math.sin(dir);
    const ride = 1 - smoothstep(0.5, 1, t);
    const fade = ride * smoothstep(0, 0.08, t);
    if (fade <= 0.004) return;
    const fr = c.rngAt(c.frame);
    const gl = 0.9 + 0.14 * fr.next();
    const turb = clamp(p.turb, 0, 1);
    const n = Math.max(1, Math.round(p.arcs));
    const F = p.radius * (0.14 + 0.86 * ease.outCubic(t));
    const spread = 0.95; // 月牙半张角（弧度）
    s.eachIn(0, 0, F + 0.2, (x, y, px, py) => {
      const u = x * cd + y * sd, v = -x * sd + y * cd; // u 沿前进方向，v 垂直
      const ang = Math.atan2(v, u);
      const off = Math.abs(ang) / spread;
      if (off >= 1) return;
      // 月牙边缘的湍流：半径随角度谐波轻微起伏（整数谐波 → 端点连续）
      const wob = 1 + turb * (0.05 * Math.sin(ang * 8 + t * TAU) + 0.03 * Math.sin(ang * 15 - t * TAU * 2));
      const d = Math.hypot(u, v) / wob;
      const taper = Math.pow(1 - off, 0.6); // 两端收尖成月牙
      let val = 0, hot = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.max(1e-3, (0.12 - 0.02 * i) * taper * (1 - 0.4 * t) * wob);
        const k = Math.max(0, 1 - Math.abs(d - F * (1 - 0.2 * i)) / w);
        const a = Math.pow(1 - i / n, 1.2);
        if (k * a > val) val = k * a;
        if (k * k * k * a > hot) hot = k * k * k * a;
      }
      if (val > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, val * fade * gl));
      if (hot > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, hot * fade * gl));
    });
    // 拖尾线：从月牙两端向后拖出，越往后越淡
    const loc = (u, v) => [u * cd - v * sd, u * sd + v * cd];
    for (let i = 0; i < Math.min(2, n); i++) {
      const f = F * (1 - 0.2 * i), al = fade * (i ? 0.45 : 0.85);
      const tu = f * Math.cos(spread), tv = f * Math.sin(spread);
      const eu = tu - f * 0.8, ev = tv * 0.55; // 尾端：向后并略向内收
      for (const sg of [-1, 1]) {
        const a = loc(tu, sg * tv), b = loc(eu, sg * ev), m = loc(tu + (eu - tu) * 0.4, sg * (tv + (ev - tv) * 0.4));
        s.line(a[0], a[1], b[0], b[1], 0.07, col, al * gl, true, 0.95);
        s.line(a[0], a[1], m[0], m[1], 0.03, core, al * 0.9 * gl, true, 0.8);
      }
    }
    // 冷凝喷雾：附着在月牙前沿、随后向后方崩落的细碎水汽
    for (const sp of c.spray) {
      const age = t - sp.delay;
      if (age <= 0) continue;
      const Fe = p.radius * (0.14 + 0.86 * ease.outCubic(sp.delay));
      const b = sp.b * spread;
      const bu = Fe * Math.cos(b), bv = Fe * Math.sin(b);
      const u = bu - sp.back * age * 3, v = bv + sp.side * age * 6;
      const [x0, y0] = loc(bu, bv);
      const [x1, y1] = loc(u, v);
      const f = c.rngAt(c.frame * 59 + sp.i * 271 + 11).next();
      const al = (1 - smoothstep(0.18, 0.55, age)) * (0.4 + 0.6 * f) * ride;
      if (al <= 0.01) continue;
      s.line(x0, y0, x1, y1, sp.size, col, al * 0.7, true, 0.8);
      s.add(x1, y1, core, al * 0.8);
      s.glow(x1, y1, sp.size * 1.8, col, al * 0.5, 2);
    }
  },
});

import { defineEffect, TAU, mod, spawn, clamp } from '../../core/index.js';

// 光环：带彗尾的旋转光环 + 反向旋转的虚线外圈
// 增强：半径被噪声域扭曲成蠕动环、每帧跳变的彗头/尾长、快速反向内层细节与绕环火花。

const tP = 2;

export default defineEffect({
  id: 'light.halo',
  name: '旋转光环',
  category: 'light',
  desc: '被湍流扭曲的旋转光环：彗尾逐帧跳动、双层反向旋转、外圈虚线，带绕环火花',
  loop: true,
  fps: 16,
  params: { color: '#5cf2c8', core: '#ffffff', radius: 0.62, comets: 3, tail: 5.5, width: 1, dashes: true, sparks: 8, turb: 0.6 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.25, max: 0.85, step: 0.01 },
    { key: 'comets', label: '光弧数', type: 'range', min: 1, max: 8, step: 1 },
    { key: 'tail', label: '彗尾长度', type: 'range', min: 0.5, max: 8, step: 0.1 },
    { key: 'width', label: '粗细', type: 'range', min: 0.4, max: 2.5, step: 0.01 },
    { key: 'dashes', label: '虚线外圈', type: 'bool' },
    { key: 'sparks', label: '绕环火花数', type: 'int', min: 0, max: 20, step: 1 },
    { key: 'turb', label: '湍流强度', type: 'range', min: 0, max: 1.2, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.spark = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => ({
      a: r.angle(), w: r.int(1, 3), rj: r.range(-0.06, 0.09), f: r.int(1, 2), ph: r.range(0, 1),
      size: r.range(0.008, 0.02), b: r.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame); // 每帧独立：彗头/尾长/虚线逐帧跳动
    const flick = 0.8 + 0.4 * fr.next();
    const turb = clamp(p.turb, 0, 1.2);
    const R = p.radius, n = Math.max(1, Math.round(p.comets));
    const rot = c.rngAt(0).angle() + (t * TAU) / n; // 一个循环转过一个对称周期 → 无缝
    const seg = TAU / n, w = p.width;
    const R2 = R + 0.13 * w;
    const bre = 1 + 0.02 * Math.sin(TAU * 2 * t); // 轻微呼吸
    // 每段光弧的逐帧亮度 / 尾长扰动
    const headK = new Array(n), tailK = new Array(n), angJit = new Array(n), headJit = new Array(n);
    for (let i = 0; i < n; i++) {
      headK[i] = 0.7 + 0.65 * fr.next();
      tailK[i] = 0.8 + 0.35 * fr.next();
      angJit[i] = (fr.next() - 0.5) * 0.02;
      headJit[i] = (fr.next() - 0.5) * 0.13;
    }
    const dashK = 0.6 + 0.55 * fr.next();
    const dashJ = (fr.next() - 0.5) * 0.08;

    s.eachIn(0, 0, R2 + 0.14, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      const a0 = Math.atan2(y, x);
      // 在圆上采样周期噪声 → 角度天然周期；时间位移取整数周期
      const wn = noise.pfbm2(Math.cos(a0) * 2.6 + 7.1, Math.sin(a0) * 2.6 + 7.1 - t * tP, tP, 3) - 0.5;
      const wn2 = noise.pfbm2(Math.cos(a0) * 5.2 + 1.7, Math.sin(a0) * 5.2 + 3.3 + t * tP, tP, 3) - 0.5;
      const a = a0 + wn * 0.14 * turb;
      const ci = Math.floor(mod(a + rot, TAU) / seg) % n;
      const ph = mod(a + rot - angJit[ci], seg) / seg; // 0 = 彗头
      const tail = Math.pow(1 - ph, clamp(8.5 - p.tail, 2, 9)) * tailK[ci];
      const Rr = R * bre + (wn * 0.035 + wn2 * 0.012) * turb;
      const k = Math.max(0, 1 - Math.abs(d - Rr) / ((0.032 + 0.09 * tail) * w));
      const hk = headK[ci] * flick;
      const v = k * k * (0.2 + 1.0 * tail) * hk;
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], v);
      const h = k * k * k * tail * tail * hk;
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
      // 快速反向旋转的内层细环（离散纹理，逐帧明灭）
      const det = Math.exp(-Math.pow((d - R * 0.68) / (0.022 * w), 2)) * (0.25 + 0.25 * Math.cos(6 * a - TAU * 4 * t));
      if (det > 0.01) s.addPx(px, py, col[0], col[1], col[2], det * 0.25 * flick);
      if (p.dashes > 0) {
        const ph2 = mod(a - rot * 2 + 10 + dashJ, seg) / seg;
        if (ph2 * 4 % 1 < 0.5) {
          const k2 = Math.max(0, 1 - Math.abs(d - (R2 + wn * 0.03)) / 0.018);
          if (k2 > 0) s.addPx(px, py, col[0], col[1], col[2], k2 * 0.32 * dashK * flick);
        }
      }
    });
    // 彗头星芒（逐帧大小/亮度/位置跳动）
    for (let i = 0; i < n; i++) {
      const a = -rot + i * seg + headJit[i];
      const rr = R * bre;
      const hx = Math.cos(a) * rr, hy = Math.sin(a) * rr;
      s.glow(hx, hy, 0.1 * w, core, 0.32 * headK[i] * flick, 2);
      s.glint(hx, hy, 0.12 * w * (0.8 + 0.4 * headK[i]), core, clamp(headK[i] * 0.95, 0, 1.15), a);
    }
    // 绕环火花：整数圈轨道 + 短拖尾 + 逐帧明灭
    for (const sp of c.spark) {
      const a = sp.a + t * TAU * sp.w;
      const rr = R * bre + sp.rj + 0.02 * Math.sin(TAU * (sp.f * t + sp.ph));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const fl = 0.2 + 1.05 * fr.next();
      s.line(x, y, Math.cos(a - 0.22 * sp.w) * rr, Math.sin(a - 0.22 * sp.w) * rr, sp.size, col, clamp(sp.b * fl, 0, 1), true, 0.6);
      if (fl > 0.95) s.glint(x, y, 0.035, core, 0.5 * fl, a);
    }
  },
});

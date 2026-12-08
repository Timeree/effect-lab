import { defineEffect, TAU, smoothstep, spawn, mix } from '../../core/index.js';

const tP = 4; // 噪声流动的整数周期 → 循环首尾无缝

// 能量光束：自上而下的光柱，内部有向下流动的条纹，底部带地面光斑
// 增强：光束中心被噪声推动蠕动、反向流动的细纹、柱缘高光、逐帧明灭、
//      沿柱下落的光尘与地面迸溅的火星。
export default defineEffect({
  id: 'light.beam',
  name: '能量光束',
  category: 'light',
  desc: '从天而降的能量光柱，条纹向下流动，带光尘与地面火星',
  loop: true,
  fps: 11,
  frames: 8,
  aspect: [1, 2],
  params: { color: '#59c8ff', core: '#ffffff', width: 0.2, flow: 0.9, flicker: 0.3, base: 0.7, motes: 14, sparks: 10 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'width', label: '宽度', type: 'range', min: 0.05, max: 0.45, step: 0.01 },
    { key: 'flow', label: '流动强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'flicker', label: '闪烁', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'base', label: '地面光斑', type: 'range', min: 0, max: 1.2, step: 0.01 },
    { key: 'motes', label: '光尘数', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'sparks', label: '地面火星', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 10, dither: 0.6, bloom: 0.35 },
  init(c) {
    c.motes = spawn(c.fork('motes'), Math.max(0, Math.round(c.p.motes)), (r) => ({
      off: r.range(-1.1, 1.1), ph: r.next(), spd: r.int(1, 2), sz: r.range(0.012, 0.03),
      b: r.range(0.3, 1), wob: r.range(0.006, 0.02), wf: r.int(1, 2), wa: r.angle(),
    }));
    c.gsp = spawn(c.fork('gspark'), Math.max(0, Math.round(c.p.sparks)), (r) => ({
      dir: r.sign(), ph: r.next(), spd: r.int(1, 2), b: r.range(0.4, 1),
      up: r.range(0.07, 0.22), reach: r.range(0.1, 0.38), sz: r.range(0.012, 0.026),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame); // 每帧独立：亮度/火星逐帧跳动
    const fk = 0.9 + 0.2 * fr.next();
    const fl = (1 - p.flicker * (0.5 - 0.5 * Math.sin(t * TAU * 3 + 1.5 * Math.sin(t * TAU * 7)))) * fk;
    const P = tP;
    const wBase = Math.max(0.02, p.width);
    const warpAmp = 0.01 + wBase * 0.05;
    s.each((x, y, px, py) => {
      const edge = smoothstep(1, 0.8, Math.abs(y));
      // 束心被低频噪声轻轻推动 → 光柱像活物一样蠕动，而不是笔直的几何体
      const cx = (noise.pfbm2(3.3, y * 1.7 - t * P, P, 2) - 0.5) * warpAmp;
      const xw = x - cx;
      const n = noise.pfbm2(xw * 7 + 3, y * 2 - t * P, P, 2);
      const n2 = noise.pfbm2(xw * 9 + 11, y * 2 + t * P, P, 2); // 反向流动的细纹
      const w = wBase * (0.7 + 0.6 * n) * fl;
      const q = (xw * xw) / (w * w);
      if (q > 9) return;
      const sheath = Math.exp(-q) * (0.5 + 0.5 * p.flow * (0.7 * n + 0.3 * n2)) * edge * fl;
      if (sheath > 0.01) s.addPx(px, py, col[0], col[1], col[2], sheath);
      // 柱缘高光：细亮边让光柱有体积感
      const rim = Math.exp(-Math.pow((Math.abs(xw) - w * 0.95) / (w * 0.26), 2)) * edge * p.flow * 0.16 * fl;
      if (rim > 0.01) s.addPx(px, py, col[0], col[1], col[2], rim);
      const k = Math.exp(-q / 0.1) * edge * fl * (0.7 + 0.3 * n + 0.12 * n2);
      if (k > 0.01) s.addPx(px, py, core[0], core[1], core[2], k);
    });
    if (p.base > 0) {
      // 地面光斑：压扁的椭圆光晕 + 落点亮芯 + 双层亮环
      s.eachIn(0, 0.8, 0.5, (x, y, px, py) => {
        const e = Math.hypot(x / 0.46, (y - 0.8) / 0.13);
        const v = Math.max(0, 1 - e);
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], v * v * p.base * fl * 0.75);
        const k = Math.max(0, 1 - e * 2.4);
        if (k > 0.01) s.addPx(px, py, core[0], core[1], core[2], k * k * p.base * fl * 0.75);
        const ring = Math.exp(-Math.pow((e - 0.72) / 0.1, 2));
        if (ring > 0.01) s.addPx(px, py, col[0], col[1], col[2], ring * 0.16 * p.base * fl);
      });
    }
    // 沿柱下落的光尘：整数圈下落 + 横向摇曳，进出画面时淡入淡出
    for (const m of c.motes) {
      const u = (m.ph + t * m.spd) % 1;
      const y = -0.94 + 1.9 * u;
      const x = Math.max(-0.47, Math.min(0.47,
        m.off * wBase * 1.35 + Math.sin(TAU * (t * m.wf + m.ph) + m.wa) * m.wob));
      const fade = Math.sin(Math.PI * u);
      const a = fade * fade * m.b * (0.45 + 0.75 * fr.next()) * fl;
      const c2 = mix(col, core, 0.35 + 0.35 * (1 - fade));
      s.line(x, y - 0.05 - 0.03 * m.spd, x, y, m.sz * 0.55, c2, a * 0.7, true, 0.8);
      s.glow(x, y, m.sz * 1.5, a > 0.55 ? core : col, a * 0.55, 2);
    }
    // 地面火星：向两侧迸溅后坠落，逐帧明灭
    for (const g of c.gsp) {
      const u = (g.ph + t * g.spd) % 1;
      const x = g.dir * (0.04 + g.reach * u);
      const y = 0.8 - g.up * u + 0.1 * u * u;
      const a = Math.pow(1 - u, 1.6) * g.b * (0.45 + 0.8 * fr.next()) * fl;
      s.line(x, y, x - g.dir * 0.07 * (1 - u), y + 0.02, g.sz * 0.5, mix(col, core, 0.5), a, true, 0.7);
      if (u < 0.45) s.glow(x, y, g.sz * 1.2, core, a * 0.7, 2);
    }
  },
});

import { defineEffect, TAU, clamp, polar, mix, scale } from '../../core/index.js';

// GID-025 奥术矩阵：三层差速旋转的符文回路 + 环上行走脉冲 + 辐条流光 + 反应堆核心
// 所有旋转取整圈数、脉冲行走取整圈数、脉动取整数频率 → 循环无缝。

const RINGS = [
  { R: 0.72, w: 3, n: 12 },
  { R: 0.55, w: -2, n: 9 },
  { R: 0.38, w: 2, n: 6 },
];

export default defineEffect({
  id: 'exp.025',
  name: 'GID-025 奥术矩阵',
  category: 'experimental',
  desc: '奥术回路矩阵：三层差速旋转的符文环、环上行走的能量脉冲、辐条流光与核心反应堆，可循环',
  loop: true,
  fps: 14,
  frames: 18,
  params: { color: '#b06bff', accent: '#ffd27a', core: '#fff3d8', rings: 3, pulses: 2, spokes: 6, coreBeat: 3 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'accent', label: '脉冲强调色', type: 'color' },
    { key: 'core', label: '核心亮色', type: 'color' },
    { key: 'rings', label: '环层数', type: 'int', min: 1, max: 3, step: 1 },
    { key: 'pulses', label: '每环脉冲数', type: 'int', min: 0, max: 4, step: 1 },
    { key: 'spokes', label: '辐条数', type: 'int', min: 0, max: 12, step: 1 },
    { key: 'coreBeat', label: '核心脉动频率', type: 'int', min: 1, max: 6, step: 1 },
  ],
  post: { levels: 9, dither: 0.45, bloom: 0 },
  init(c) {
    const r = c.fork('pulse');
    c.pulsePh = [0, 0.37, 0.71, 0.13].map((v) => (v + r.range(-0.1, 0.1) + 1) % 1);
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), acc = c.color('accent'), core = c.color('core');
    const beat = 0.6 + 0.4 * Math.sin(TAU * Math.max(1, Math.round(p.coreBeat)) * t);
    const nRings = Math.round(p.rings);
    const nP = Math.round(p.pulses);

    // 符文环：基环 + 节点 + 径向刻度 + 行走脉冲
    for (let ri = 0; ri < nRings; ri++) {
      const cfg = RINGS[ri];
      const rot = t * TAU * cfg.w;
      s.ring(0, 0, cfg.R, 0.026, col, 0.5 * beat + 0.2, 0.6);
      s.ring(0, 0, cfg.R, 0.008, core, 0.3, 0.6);
      for (let k = 0; k < cfg.n; k++) {
        const a = rot + (k / cfg.n) * TAU;
        const [x, y] = polar(a, cfg.R);
        s.disc(x, y, 0.013, acc, 0.65, 0.4, true);
        const [x1, y1] = polar(a, cfg.R - 0.03), [x2, y2] = polar(a, cfg.R + 0.03);
        s.line(x1, y1, x2, y2, 0.01, col, 0.5, true);
      }
      for (let k = 0; k < nP; k++) {
        const u = (c.pulsePh[k] + t * Math.abs(cfg.w)) % 1;
        const a = rot + u * TAU;
        s.arc(0, 0, cfg.R, 0.04, a - 0.85, a, acc, 0.45, 0.5);
        s.arc(0, 0, cfg.R, 0.02, a - 0.4, a, core, 0.6, 0.5);
        const [x, y] = polar(a, cfg.R);
        s.glint(x, y, 0.045, acc, 0.8, a);
        s.glow(x, y, 0.045, acc, 0.3, 2);
      }
    }

    // 辐条 + 向外流光
    const nSp = Math.round(p.spokes);
    for (let i = 0; i < nSp; i++) {
      const a = (i / nSp) * TAU - Math.PI / 2;
      const [x1, y1] = polar(a, 0.16), [x2, y2] = polar(a, 0.34);
      s.line(x1, y1, x2, y2, 0.012, col, 0.4, true);
      const u = (i / nSp + t * 2) % 1;
      const [px, py] = polar(a, 0.16 + 0.2 * u);
      s.glow(px, py, 0.03, acc, Math.sin(Math.PI * u) * 0.45, 2);
      s.disc(px, py, 0.009, core, Math.sin(Math.PI * u) * 0.9, 0.4, true);
    }

    // 核心反应堆：暗芯 + 六边形 + 反向三角 + 亮芯脉动
    s.glow(0, 0, 0.14, col, 0.25 * beat, 2.4);
    s.disc(0, 0, 0.105, scale(col, 0.25), 0.55, 0.3, false);
    const rotC = t * TAU;
    for (let i = 0; i < 6; i++) {
      const A = polar(rotC + (i / 6) * TAU, 0.1), B = polar(rotC + ((i + 1) / 6) * TAU, 0.1);
      s.line(A[0], A[1], B[0], B[1], 0.02, col, 0.9, true);
    }
    for (let i = 0; i < 3; i++) {
      const A = polar(-rotC + (i / 3) * TAU, 0.062), B = polar(-rotC + ((i + 1) / 3) * TAU, 0.062);
      s.line(A[0], A[1], B[0], B[1], 0.016, acc, 0.9, true);
    }
    s.glint(0, 0, 0.045 + 0.02 * beat, core, 0.8);

    // 环绕光点（2 圈 / 循环）
    for (let k = 0; k < 3; k++) {
      const a = t * TAU * 2 + (k / 3) * TAU;
      const [x, y] = polar(a, 0.47);
      s.glint(x, y, 0.03, acc, 0.6, a);
      s.arc(0, 0, 0.47, 0.016, a - 0.5, a, acc, 0.35, 0.5);
    }

    // 核心涌出的扩散波（每循环一次）
    const age = clamp((t - 0.5) / 0.42);
    if (age > 0 && age < 1) {
      s.ring(0, 0, 0.12 + 0.6 * age, 0.025, acc, (1 - age) * 0.35, 0.7);
    }
  },
});

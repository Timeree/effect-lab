import { defineEffect, TAU, clamp, smoothstep, spawn, energyRamp } from '../../core/index.js';

// GID-023 量子隧穿：概率波包穿越能量势垒 —— 压缩增亮、透射穿行、反射回波、势垒涟漪
// 波包在首尾用包络淡出（位置在首尾跳变被遮蔽），其余全部整数频率 → 循环无缝。

export default defineEffect({
  id: 'exp.023',
  name: 'GID-023 量子隧穿',
  category: 'experimental',
  desc: '量子波包撞击能量势垒：概率压缩、透射穿行、反射回波与势垒涟漪，可循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#59e6ff', barrier: '#b06bff', core: '#ffffff', height: 0.85, pulses: 3 },
  schema: [
    { key: 'color', label: '波包色', type: 'color' },
    { key: 'barrier', label: '势垒色', type: 'color' },
    { key: 'core', label: '高概率亮芯', type: 'color' },
    { key: 'height', label: '势垒高度', type: 'range', min: 0.4, max: 0.95, step: 0.01 },
    { key: 'pulses', label: '势垒脉动频率', type: 'int', min: 1, max: 6, step: 1 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.3 },
  init(c) {
    c.gl = spawn(c.fork('sparkles'), 8, (r) => ({
      ox: r.range(-0.3, 0.3), oy: r.range(-0.32, 0.32),
      f: r.int(2, 4), ph: r.range(0, 1), s: r.range(0.02, 0.045),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), bar = c.color('barrier'), core = c.color('core');
    const H = p.height, F = Math.max(1, Math.round(p.pulses));
    const env = smoothstep(0, 0.06, t) * (1 - smoothstep(0.84, 0.92, t)); // 首尾都淡出（t 取不到 1，须提前收尾）
    const rampP = energyRamp(col, core);

    // 能量势垒：垂直栅格 + 沿高度流动的光带
    s.line(0, -H, 0, H, 0.02, bar, 0.4, true);
    s.eachIn(0, 0, H + 0.05, (x, y, px, py) => {
      if (Math.abs(x) > 0.09) return;
      const v = Math.exp(-Math.pow(x / 0.045, 2)) * (0.12 + 0.1 * Math.sin(TAU * F * t + y * 9));
      if (v > 0.01) s.heatPx(px, py, v);
    });
    const nCell = 16;
    for (let k = 0; k <= nCell; k++) {
      const y = -H + (2 * H * k) / nCell;
      const a = 0.32 + 0.38 * Math.sin(TAU * F * t - k * 0.42);
      s.disc(0, y, k % 4 === 0 ? 0.018 : 0.011, bar, Math.max(0.08, a), 0.4, true);
    }

    // 概率波包：横向拉长的波包，靠近势垒时压缩、增亮，内部有干涉条纹
    const xc = -0.85 + 1.7 * t;
    const squeeze = Math.exp(-Math.pow(xc / 0.2, 2));
    const w = 0.13 * (1 - 0.5 * squeeze);
    const A = 0.75 + 0.9 * squeeze;
    s.eachIn(xc, 0, 0.72, (x, y, px, py) => {
      const g = Math.exp(-((x - xc) * (x - xc)) / (2 * w * w * 2.2) - (y * y) / (2 * w * w * 0.6));
      if (g <= 0.01) return;
      const fr = 0.72 + 0.28 * Math.cos((x - xc) * 34 - TAU * 3 * t);
      s.heatPx(px, py, g * A * fr * env * 1.5);
    });
    s.emit(rampP, true, 0.95);

    // 波包周围的概率闪烁（靠近势垒时更密）
    const spread = 0.4 + (w / 0.13) * 0.6;
    for (const g of c.gl) {
      const a = (0.5 + 0.5 * Math.sin(TAU * (g.f * t + g.ph))) * env * (0.4 + 0.6 * squeeze);
      if (a > 0.03) s.glint(xc + g.ox * spread, g.oy * spread, g.s, col, a);
    }

    // 反射回波：穿越后左侧的淡影
    if (t > 0.52) {
      const aE = 0.35 * smoothstep(0.52, 0.62, t) * (1 - smoothstep(0.85, 1, t));
      if (aE > 0.01) {
        const xe = -0.12 - 0.55 * smoothstep(0.52, 0.95, t);
        const we = 0.2;
        s.eachIn(xe, 0, 0.4, (x, y, px, py) => {
          const g = Math.exp(-((x - xe) * (x - xe)) / (2 * we * we) - (y * y) / (2 * we * we * 2.9));
          if (g > 0.01) s.heatPx(px, py, g * aE * 1.2);
        });
        s.emit(rampP, true, 1);
      }
    }

    // 穿越瞬间：势垒涟漪
    const age = clamp((t - 0.5) / 0.34);
    if (age > 0 && age < 1) {
      s.ring(0, 0, 0.04 + 0.3 * age, 0.025, col, (1 - age) * 0.55 * env, 0.7);
      s.ring(0, 0, 0.03 + 0.22 * Math.max(0, age - 0.08), 0.014, core, (1 - age) * 0.4 * env, 0.7);
    }
  },
});

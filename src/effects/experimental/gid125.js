import { defineEffect, TAU, clamp, mix, hex } from '../../core/index.js';
import { nebulaHeat, voidRamp, dustMotes, eachDust, spiralIn, eachSpiralIn } from '../_tools/index.js';

// GID-125 暗影触手：雾气中蠕动的暗影触手，幽紫边缘光、发光尖端与环绕暗孢子，可无缝循环
export default defineEffect({
  id: 'exp.125',
  name: 'GID-125 暗影触手',
  category: 'experimental',
  desc: '雾气中蠕动的暗影触手：幽紫边缘光、发光尖端与环绕暗孢子，可无缝循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#9d7fe0', core: '#e6dcff', dark: '#160b22', tendrils: 6, length: 0.62, writhe: 0.6, spores: 12 },
  schema: [
    { key: 'color', label: '触手辉光', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'dark', label: '暗影色', type: 'color' },
    { key: 'tendrils', label: '触手数', type: 'int', min: 3, max: 10, step: 1 },
    { key: 'length', label: '触手长度', type: 'range', min: 0.3, max: 0.9, step: 0.01 },
    { key: 'writhe', label: '蠕动幅度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'spores', label: '暗孢子数', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.26 },
  init(c) {
    const r = c.fork('arms');
    c.arms = Array.from({ length: 10 }, () => ({
      a: r.angle(), ph: r.range(0, TAU), wf: r.int(2, 3), wobble: r.range(0.3, 0.7),
      tip: r.range(0.85, 1.05), b: r.range(0.6, 1),
    }));
    c.spores = dustMotes(c.fork('spores'), Math.max(0, Math.round(c.p.spores)), {
      xMin: -0.85, xMax: 0.85, yMin: -0.85, yMax: 0.85, sizeMin: 0.006, sizeMax: 0.016,
    });
    c.motes = spiralIn(c.fork('motes'), 8, { rMin: 0.5, rMax: 0.85, turns: [1], sizeMin: 0.006, sizeMax: 0.014 });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), dark = c.color('dark');
    const fr = c.rngAt(c.frame * 43 + 7);
    // 背景：暗雾翻涌（低亮度，给触手做底）
    nebulaHeat(s, noise, t, { freq: 2.3, warp: 0.3, P: 2, cover: 0.5, contrast: 1.1, gain: 0.5, oct: 3 });
    s.emit(voidRamp(mix(col, hex('#05030c'), 0.4)), true, 0.6);
    // 触手：从中心伸出的弯曲暗影，周期性蠕动
    const L = clamp(p.length, 0.3, 0.9);
    const wr = clamp(p.writhe, 0, 1);
    const nt = Math.round(clamp(p.tendrils, 3, 10));
    for (let i = 0; i < nt; i++) {
      const q = c.arms[i];
      const steps = 12;
      let px = 0, py = 0;
      for (let j = 0; j <= steps; j++) {
        const u = j / steps;
        // 蠕动：角度随时间周期性摆动（整数频率 → 无缝）
        const a = q.a + q.wobble * wr * Math.sin(TAU * (q.wf * t) + q.ph + u * 3.2);
        const rr = 0.06 + u * L * q.tip;
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (j > 0) {
          // 暗影本体（覆盖）+ 幽紫边缘光（加色）
          const w = 0.075 * (1 - 0.65 * u);
          s.line(px, py, x, y, w, dark, 0.85, false);
          s.line(px, py, x, y, w * 0.4, mix(dark, col, 0.4), 0.4 * q.b, true);
          if (j % 3 === 0) s.glow(x, y, w * 0.9, col, 0.1 * q.b, 2);
        }
        px = x; py = y;
      }
      // 发光尖端
      s.glow(px, py, 0.045, col, 0.35 * q.b * (0.7 + 0.3 * fr.next()), 2);
      s.glint(px, py, 0.05, core, 0.4 * q.b, q.a + t * 1.2);
    }
    // 暗孢子：环绕漂浮的微光
    eachDust(c.spores, t, (d, x, y, tw) => {
      const a = d.b * tw * 0.55;
      if (a <= 0.02) return;
      s.glow(x, y, d.size * 2, mix(col, dark, 0.3), a * 0.5, 2);
      s.glow(x, y, d.size * 0.8, core, a * 0.6, 2);
    });
    // 缓慢绕行的暗影微光
    eachSpiralIn(c.motes, t, (q, x, y, u, env) => {
      if (env <= 0.02) return;
      s.glow(x, y, q.size * 2, col, env * q.b * 0.3, 2);
    });
    // 中央暗核辉光
    s.glow(0, 0, 0.22, col, 0.12 + 0.05 * Math.sin(t * TAU * 2), 2);
  },
});

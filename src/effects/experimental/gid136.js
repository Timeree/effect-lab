import { defineEffect, TAU, clamp, mix, energyRamp } from '../../core/index.js';
import { dustMotes, eachDust, warp2 } from '../_tools/index.js';

// GID-136 灵魂鬼火：幽绿鬼火飘忽游走、拖曳魂焰残迹、周身魂火微粒，可无缝循环
export default defineEffect({
  id: 'exp.136',
  name: 'GID-136 灵魂鬼火',
  category: 'experimental',
  desc: '幽绿鬼火飘忽游走、拖曳魂焰残迹与周身魂火微粒，可无缝循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#5cf2c8', core: '#eafff8', accent: '#7c8bff', bulk: 0.16, wander: 0.5, wisps: 6, spores: 10 },
  schema: [
    { key: 'color', label: '鬼火色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '冥光色', type: 'color' },
    { key: 'bulk', label: '火球大小', type: 'range', min: 0.08, max: 0.3, step: 0.01 },
    { key: 'wander', label: '飘忽幅度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'wisps', label: '残迹长度', type: 'int', min: 2, max: 10, step: 1 },
    { key: 'spores', label: '魂火微粒', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.spores = dustMotes(c.fork('spores'), Math.max(0, Math.round(c.p.spores)), {
      xMin: -0.8, xMax: 0.8, yMin: -0.7, yMax: 0.7, sizeMin: 0.005, sizeMax: 0.014,
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 31 + 7);
    const R = clamp(p.bulk, 0.08, 0.3);
    const wander = clamp(p.wander, 0, 1);
    // 飘忽轨迹：整数频率的正弦组合 → 循环无缝
    const wx = (0.22 * Math.sin(TAU * t) + 0.1 * Math.sin(TAU * 2 * t + 1.7)) * wander;
    const wy = (0.16 * Math.sin(TAU * t + 0.9) + 0.08 * Math.sin(TAU * 3 * t + 3.1)) * wander;
    // 魂焰残迹：沿轨迹回溯的历史位置（fract 回绕保持连续）
    const nw = Math.round(clamp(p.wisps, 2, 10));
    for (let k = nw; k >= 1; k--) {
      const tt = ((t - k * 0.035) % 1 + 1) % 1;
      const x = (0.22 * Math.sin(TAU * tt) + 0.1 * Math.sin(TAU * 2 * tt + 1.7)) * wander;
      const y = (0.16 * Math.sin(TAU * tt + 0.9) + 0.08 * Math.sin(TAU * 3 * tt + 3.1)) * wander;
      const fade = 1 - k / (nw + 1);
      s.glow(x, y, R * (0.25 + 0.4 * fade), mix(col, acc, 0.4), 0.12 * fade, 2);
    }
    // 鬼火本体：噪声扭曲的多层焰核
    const [fx, fy] = warp2(noise, wx, wy, t, 2, 0.03, 2, 5.1);
    const flick = 0.8 + 0.4 * fr.next();
    s.glow(fx, fy, R * 2.4, col, 0.12 * flick, 2);
    s.glow(fx, fy, R * 1.1, col, 0.4 * flick, 2);
    s.glow(fx, fy, R * 0.55, core, 0.5 * flick, 2.2);
    // 焰心热度：偏 Core 的冷焰色带
    s.eachIn(fx, fy, R * 1.2, (x, y, px, py) => {
      const d = Math.hypot(x - fx, y - fy) / R;
      if (d >= 1) return;
      const n = noise.pfbm2((x - fx) * 4 + 3.3, (y - fy) * 4 + 8.8 - t * 2, 2, 3);
      const v = (1 - d) * (0.3 + 0.9 * n) * 0.9 * flick;
      if (v > 0.02) s.heatPx(px, py, v);
    });
    s.emit(energyRamp(col, core), true, 0.85);
    // 鬼火眼：两点幽光（给鬼火一点"注视感"）
    s.glow(fx - R * 0.16, fy - R * 0.08, R * 0.09, acc, 0.6 * flick, 2.4);
    s.glow(fx + R * 0.16, fy - R * 0.08, R * 0.09, acc, 0.6 * flick, 2.4);
    // 周身魂火微粒
    eachDust(c.spores, t, (d, x, y, tw) => {
      const a = d.b * tw * 0.6;
      if (a <= 0.02) return;
      s.glow(x, y, d.size * 2.2, mix(col, acc, 0.4), a * 0.45, 2);
      s.glow(x, y, d.size * 0.8, core, a * 0.55, 2);
    });
  },
});

import { defineEffect, TAU, clamp, mix, hex, energyRamp } from '../../core/index.js';
import { spiralHeat, makeStars, drawStars, spiralIn, eachSpiralIn, nebulaHeat, voidRamp } from '../_tools/index.js';

// GID-132 引力奇点：黑洞事件视界、光子环、引力透星光弧、吸积盘与坠入物质，可无缝循环
export default defineEffect({
  id: 'exp.132',
  name: 'GID-132 引力奇点',
  category: 'experimental',
  desc: '黑洞事件视界、光子环、引力透星光弧、吸积盘与坠入物质，可无缝循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#4db8ff', core: '#eaf6ff', accent: '#8a5cff', stars: 30, infall: 12, disk: 0.8 },
  schema: [
    { key: 'color', label: '吸积盘色', type: 'color' },
    { key: 'core', label: '光子环色', type: 'color' },
    { key: 'accent', label: '透星光弧色', type: 'color' },
    { key: 'stars', label: '背景星数', type: 'int', min: 0, max: 60, step: 1 },
    { key: 'infall', label: '坠入物质', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'disk', label: '吸积盘亮度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.32 },
  init(c) {
    c.stars = makeStars(c.fork('stars'), Math.max(0, Math.round(c.p.stars)), { rMin: 0.3, rMax: 0.95 });
    c.infall = spiralIn(c.fork('infall'), Math.max(0, Math.round(c.p.infall)), {
      rMin: 0.4, rMax: 0.85, turns: [1, 2], windMin: 2, windMax: 4, sizeMin: 0.006, sizeMax: 0.016,
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 37 + 3);
    const disk = clamp(p.disk, 0, 1);
    // 背景星场
    drawStars(s, c.stars, t, mix(col, core, 0.4), core, 0.75, 0.9);
    // 微弱背景星云
    nebulaHeat(s, noise, t, { freq: 2.4, warp: 0.24, P: 2, cover: 0.55, contrast: 1.0, gain: 0.4, oct: 3, radius: 0.95 });
    s.emit(voidRamp(mix(acc, hex('#05030c'), 0.3)), true, 0.6);
    s.clearHeat();
    // 引力透星光弧：绕着视界的细弧（缓慢整转）
    for (let i = 0; i < 3; i++) {
      const a0 = t * TAU / 3 + (i / 3) * TAU;
      s.arc(0, 0, 0.24, 0.008, a0, a0 + 1.1, mix(acc, core, 0.3), 0.3, 0.7);
      s.arc(0, 0, 0.29, 0.005, -a0 * 0.5, -a0 * 0.5 + 0.7, acc, 0.22, 0.7);
    }
    // 吸积盘：窄环盘螺旋，一循环整转 4 圈
    spiralHeat(s, noise, t, {
      arms: 2, twist: 11, turb: 0.5, rot: t * TAU * 4, gain: 1.4 * disk,
      r0: 0.16, r1: 0.62, warp: 0.1,
    });
    s.emit(energyRamp(col, core), true, 0.95);
    // 事件视界：纯黑圆盘
    s.disc(0, 0, 0.13, '#020208', 1, 0.12, false);
    // 光子环：极细亮环
    s.ring(0, 0, 0.135, 0.006, core, 0.85, 0.5);
    s.glow(0, 0, 0.19, col, 0.28, 2.2);
    // 坠入物质：螺旋坠向视界
    eachSpiralIn(c.infall, t, (q, x, y, u, env) => {
      if (env <= 0.02) return;
      const a = env * q.b * (0.6 + 0.4 * fr.next());
      s.glow(x, y, q.size * 2.2, mix(col, acc, 0.4), a * 0.5, 2);
      s.glint(x, y, q.size * 2.2, core, a * 0.55, u * 8);
    });
  },
});

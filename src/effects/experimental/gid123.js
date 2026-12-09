import { defineEffect, TAU, clamp, mix, energyRamp } from '../../core/index.js';
import { spiralHeat, makeStars, drawStars, spiralIn, eachSpiralIn, ringArcPts, drawArc, glowAlong } from '../_tools/index.js';

// GID-123 虫洞之门：吸积盘螺旋、事件视界暗核、环状电弧与坠入粒子，可无缝循环
export default defineEffect({
  id: 'exp.123',
  name: 'GID-123 虫洞之门',
  category: 'experimental',
  desc: '吸积盘螺旋、事件视界暗核、环状电弧与坠入粒子，可无缝循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#8a5cff', core: '#f2eaff', accent: '#4db8ff', arms: 4, arcs: 3, infall: 10, stars: 24 },
  schema: [
    { key: 'color', label: '吸积盘色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '电弧色', type: 'color' },
    { key: 'arms', label: '旋臂数', type: 'int', min: 1, max: 7, step: 1 },
    { key: 'arcs', label: '电弧数', type: 'int', min: 0, max: 8, step: 1 },
    { key: 'infall', label: '坠入粒子', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'stars', label: '背景星数', type: 'int', min: 0, max: 60, step: 1 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.32 },
  init(c) {
    c.stars = makeStars(c.fork('stars'), Math.max(0, Math.round(c.p.stars)), { rMin: 0.3, rMax: 0.95 });
    c.infall = spiralIn(c.fork('infall'), Math.max(0, Math.round(c.p.infall)), {
      rMin: 0.45, rMax: 0.85, turns: [1, 1, 2], windMin: 1, windMax: 3, sizeMin: 0.007, sizeMax: 0.018,
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 53 + 7);
    const rng = c.rngAt(c.frame * 179 + 3);
    // 背景星场
    drawStars(s, c.stars, t, mix(col, core, 0.4), core, 0.75, 0.9);
    // 吸积盘螺旋：一循环整转 3 圈
    spiralHeat(s, noise, t, {
      arms: Math.round(clamp(p.arms, 1, 7)), twist: 9, turb: 0.7,
      rot: t * TAU * 3, gain: 1.5, r0: 0.13, r1: 0.78, warp: 0.13,
    });
    s.emit(energyRamp(col, core), true, 1.0);
    // 事件视界：暗核（覆盖混合）+ 亮缘
    s.disc(0, 0, 0.1, '#05030c', 0.95, 0.25, false);
    s.ring(0, 0, 0.105, 0.014, core, 0.8, 0.6);
    s.glow(0, 0, 0.16, col, 0.3, 2.2);
    // 环状电弧：贴着视界外缘的随机弧段
    const na = Math.round(clamp(p.arcs, 0, 8));
    for (let i = 0; i < na; i++) {
      const a0 = rng.angle();
      const pts = ringArcPts(rng, 0, 0, 0.13 + 0.02 * Math.sin(t * TAU * 2), a0, a0 + rng.range(0.7, 1.8), 10, 0.16, 0.4);
      drawArc(s, pts, 0.012, mix(col, acc, 0.5), core, 0.6);
    }
    glowAlong(s, ringArcPts(rng, 0, 0, 0.2, 0, TAU, 18, 0.05, 1), 3, 0.03, col, 0.25, core);
    // 坠入粒子：螺旋坠向视界，端点淡出
    eachSpiralIn(c.infall, t, (q, x, y, u, env) => {
      if (env <= 0.02) return;
      const a = env * q.b * (0.6 + 0.4 * fr.next());
      s.glow(x, y, q.size * 2.2, mix(col, acc, 0.4), a * 0.5, 2);
      s.glint(x, y, q.size * 2.4, core, a * 0.6, u * 9);
    });
  },
});

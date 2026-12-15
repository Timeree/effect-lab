import { defineEffect, TAU, clamp, mix, hex, energyRamp } from '../../core/index.js';
import { nebulaHeat, spiralHeat, makeStars, drawStars, orbitMotes, eachOrbit, plasmaRamp, voidRamp } from '../_tools/index.js';

// GID-116 星云漩涡：缓慢旋转的星云旋臂 + 底层暗星云 + 背景星场 + 绕行亮结，可无缝循环
export default defineEffect({
  id: 'exp.116',
  name: 'GID-116 星云漩涡',
  category: 'experimental',
  desc: '缓慢旋转的星云旋臂、底层暗星云、背景星场与绕行亮结，可无缝循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#8a5cff', core: '#f2eaff', accent: '#ff5ca8', arms: 3, twist: 7, knots: 8, stars: 26, turb: 0.7 },
  schema: [
    { key: 'color', label: '星云色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '亮结色', type: 'color' },
    { key: 'arms', label: '旋臂数', type: 'int', min: 1, max: 6, step: 1 },
    { key: 'twist', label: '缠绕度', type: 'int', min: 2, max: 14, step: 1 },
    { key: 'knots', label: '绕行亮结', type: 'int', min: 0, max: 20, step: 1 },
    { key: 'stars', label: '背景星数', type: 'int', min: 0, max: 60, step: 1 },
    { key: 'turb', label: '湍流强度', type: 'range', min: 0, max: 1.2, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.3 },
  init(c) {
    c.stars = makeStars(c.fork('stars'), Math.max(0, Math.round(c.p.stars)), { rMin: 0.3, rMax: 0.95 });
    c.knots = orbitMotes(c.fork('knots'), Math.max(0, Math.round(c.p.knots)), { rMin: 0.3, rMax: 0.85, sizeMin: 0.012, sizeMax: 0.03 });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame);
    // 背景星场（整数频率闪烁）
    drawStars(s, c.stars, t, mix(col, core, 0.3), core, 0.8, 1);
    // 底层暗星云：移动域扭曲推动的云絮，虚空色带
    nebulaHeat(s, noise, t, { freq: 2.4, warp: 0.24, P: 2, cover: 0.5, contrast: 1.1, gain: 0.55, oct: 3, radius: 0.95 });
    s.emit(voidRamp(mix(col, hex('#0b0716'), 0.35)), true, 0.75);
    s.clearHeat();
    // 主螺旋：对数旋臂整周旋转（一循环 2 圈）
    spiralHeat(s, noise, t, {
      arms: Math.round(clamp(p.arms, 1, 6)), twist: Math.round(clamp(p.twist, 2, 14)),
      turb: p.turb, rot: t * TAU * 2, gain: 1.5, r0: 0.08, r1: 0.88,
    });
    s.emit(energyRamp(col, core), true, 1.0);
    // 核心辉光：呼吸 + 逐帧闪动
    const beat = 1 + 0.06 * Math.sin(t * TAU * 2);
    s.glow(0, 0, 0.16 * beat, core, 0.55, 2.2);
    s.glow(0, 0, 0.34 * beat, col, 0.2, 2);
    s.glint(0, 0, 0.1, core, 0.4 + 0.3 * fr.next(), fr.angle());
    // 绕行亮结：整数圈轨道 + 明灭 + 星芒
    eachOrbit(c.knots, t, (m, x, y, ang, tw) => {
      const a = m.b * tw * (0.5 + 0.5 * fr.next());
      if (a <= 0.02) return;
      s.glow(x, y, m.size * 2.4, acc, a * 0.5, 2);
      s.glint(x, y, m.size * 2.6, core, a * 0.6, ang);
    });
  },
});

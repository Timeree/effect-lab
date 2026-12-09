import { defineEffect, TAU, clamp, ease, smoothstep, mix } from '../../core/index.js';
import { shockRing, radialSpikes, starFlare, burstSparks, eachBurst, drawStreak, heatOrb, polyPath, fireRamp, risingEmbers, eachRising } from '../_tools/index.js';

// GID-112 熔火冲击：熔岩炸裂的多重冲击环、放射光刺、地面焦裂裂纹与飞溅熔渣
export default defineEffect({
  id: 'exp.112',
  name: 'GID-112 熔火冲击',
  category: 'experimental',
  desc: '熔岩炸裂：多重冲击环、放射光刺、地面焦裂与飞溅熔渣，末尾自然冷却熄灭',
  loop: false,
  fps: 16,
  frames: 14,
  params: { color: '#ff7a2a', core: '#fff4c2', ground: '#33241c', rings: 3, spikes: 12, sparks: 16, radius: 0.85 },
  schema: [
    { key: 'color', label: '熔火色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'ground', label: '焦地色', type: 'color' },
    { key: 'rings', label: '冲击环层数', type: 'int', min: 1, max: 4, step: 1 },
    { key: 'spikes', label: '光刺数', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'sparks', label: '熔渣数', type: 'int', min: 0, max: 32, step: 1 },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.5, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.32 },
  init(c) {
    c.sparks = burstSparks(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), {
      speed: 1.5, lifeMin: 0.35, lifeMax: 0.85, drag: 2.1, g: 0.75,
      sizeMin: 0.012, sizeMax: 0.034, delay: 0.02, jitter: 0.05,
    });
    c.embers = risingEmbers(c.fork('embers'), 8, { yMin: 0.05, yMax: 0.2, riseMin: 0.3, riseMax: 0.55, sizeMin: 0.012, sizeMax: 0.026, turns: [1] });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), ground = c.color('ground');
    const fr = c.rngAt(c.frame * 13 + 5);
    const Rm = clamp(p.radius, 0.5, 1);
    const fade = 1 - smoothstep(0.55, 1, t);
    // 地面焦裂裂纹：早期出现、末尾随冷却淡去
    const crackA = smoothstep(0.04, 0.16, t) * (1 - smoothstep(0.6, 0.88, t));
    if (crackA > 0.01) {
      const rng = c.rngAt(20250101);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * TAU + rng.range(-0.2, 0.2);
        const L = rng.range(0.3, 0.68) * Rm;
        const pts = polyPath(rng, 0, 0, Math.cos(a) * L, Math.sin(a) * L * 0.55, 7, 0.16, 0);
        for (let j = 1; j < pts.length; j++) {
          s.line(pts[j - 1][0], pts[j - 1][1], pts[j][0], pts[j][1], 0.02, ground, crackA * 0.9, false);
          if (j % 2 === 0) s.line(pts[j - 1][0], pts[j - 1][1], pts[j][0], pts[j][1], 0.006, col, crackA * 0.5, true);
        }
      }
    }
    // 热度场：中心热团快速膨胀后冷却
    const heat = 1 - smoothstep(0.18, 0.75, t);
    if (heat > 0.01) {
      const gr = 0.12 + 0.3 * ease.outCubic(Math.min(1, t / 0.4));
      heatOrb(s, 0, 0, gr, 1.25 * heat, 0.55);
      s.emit(fireRamp(core), false, 0.85);
    }
    // 多重冲击环：彼此错开相位
    const nr = Math.round(clamp(p.rings, 1, 4));
    for (let k = 0; k < nr; k++) {
      shockRing(s, 0, 0, (t - 0.03 - k * 0.07) / 0.62, 0.04, Rm * (1 - k * 0.14), 0.055, mix(col, core, 0.25), core, 0.85);
    }
    // 环缘放射光刺（随环扩张、逐帧抖动）
    const u0 = clamp(t / 0.62);
    radialSpikes(s, 0, 0, 0.04 + u0 * Rm, Math.round(p.spikes), 0.06 + 0.05 * fr.next(), 0.014, col, 0.7 * (1 - u0) * fade, t * 1.3, 0.5, fr);
    // 中心白闪 + 持续熔火辉光
    const fl = 1 - smoothstep(0, 0.1, t);
    if (fl > 0.01) starFlare(s, 0, 0, 0.26 * fl + 0.05, col, core, fl, fr.angle(), 4);
    s.glow(0, 0, 0.3 * Rm, col, 0.22 * fade, 2);
    // 飞溅熔渣：拖尾 + 星芒
    eachBurst(c.sparks, t, (q, st) => {
      const a = (1 - st.age) * fade;
      if (a <= 0.01) return;
      drawStreak(s, st.x, st.y, q.dir, 0.05 + st.age * 0.06, q.size * 0.6, mix(col, core, 0.5), core, a * 0.85, 0.85);
      if (st.age < 0.5 && a > 0.3) s.glint(st.x, st.y, q.size * 1.6, core, a * 0.5, q.dir);
    });
    // 余烬上升（冷却期的最后火星）
    eachRising(c.embers, t, (e, x, y, age, tw) => {
      const a = Math.sin(age * Math.PI) * e.b * fade * tw;
      if (a <= 0.02) return;
      s.glow(x, y, e.size * 2, col, a * 0.5, 2);
      s.glow(x, y, e.size * 0.8, core, a * 0.6, 2);
    });
  },
});

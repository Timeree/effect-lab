import { defineEffect, TAU, clamp, ease, smoothstep, mix } from '../../core/index.js';
import { shockRing, radialSpikes, starFlare, burstSparks, eachBurst, drawStreak, ringArcPts, drawArc } from '../_tools/index.js';

// GID-124 电磁脉冲：白闪起爆、多重冲击环、环间电弧、放射光针与飞溅火花，末尾消散
export default defineEffect({
  id: 'exp.124',
  name: 'GID-124 电磁脉冲',
  category: 'experimental',
  desc: '白闪起爆：多重冲击环、环间电弧、放射光针与飞溅火花，末尾自然消散',
  loop: false,
  fps: 18,
  frames: 12,
  params: { color: '#7cf0ff', core: '#ffffff', accent: '#4d6bff', rings: 3, arcs: 5, spikes: 12, sparks: 14, radius: 0.9 },
  schema: [
    { key: 'color', label: '脉冲色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '电弧色', type: 'color' },
    { key: 'rings', label: '冲击环数', type: 'int', min: 1, max: 4, step: 1 },
    { key: 'arcs', label: '环间电弧', type: 'int', min: 0, max: 10, step: 1 },
    { key: 'spikes', label: '光针数', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'sparks', label: '火花数', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.5, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.32 },
  init(c) {
    c.sparks = burstSparks(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), {
      speed: 1.6, lifeMin: 0.25, lifeMax: 0.55, drag: 2.8, g: 0.25,
      sizeMin: 0.008, sizeMax: 0.026, delay: 0.03, jitter: 0.04,
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 61 + 3);
    const rng = c.rngAt(c.frame * 191 + 9);
    const Rm = clamp(p.radius, 0.5, 1);
    const fade = 1 - smoothstep(0.45, 1, t);
    // 起爆白闪
    const fl = 1 - smoothstep(0, 0.14, t);
    if (fl > 0.01) {
      starFlare(s, 0, 0, 0.3 * fl + 0.05, col, core, fl, fr.angle(), 4);
      s.glow(0, 0, 0.5 * fl, col, 0.35 * fl, 2);
    }
    // 多重冲击环
    const nr = Math.round(clamp(p.rings, 1, 4));
    for (let k = 0; k < nr; k++) {
      shockRing(s, 0, 0, (t - 0.02 - k * 0.06) / 0.6, 0.04, Rm * (1 - k * 0.13), 0.05, mix(col, core, 0.25), core, 0.85);
    }
    // 环间电弧：沿当前主环半径的随机弧段
    const u0 = clamp(t / 0.55);
    const rr = 0.05 + ease.outCubic(u0) * Rm;
    const na = Math.round(clamp(p.arcs, 0, 10));
    for (let i = 0; i < na; i++) {
      const a0 = rng.angle();
      const pts = ringArcPts(rng, 0, 0, rr * rng.range(0.92, 1.02), a0, a0 + rng.range(0.4, 1.2), 9, 0.1, 0.5);
      drawArc(s, pts, 0.012, mix(col, acc, 0.45), core, 0.55 * fade);
    }
    // 放射光针
    radialSpikes(s, 0, 0, rr * 0.96, Math.round(p.spikes), 0.05 + 0.04 * fr.next(), 0.013, mix(col, core, 0.4), 0.65 * fade, t * 1.6, 0.4, fr);
    // 中心余辉
    s.glow(0, 0, 0.24, col, 0.3 * fade, 2);
    s.glow(0, 0, 0.1, core, 0.35 * fade, 2.2);
    // 飞溅火花
    eachBurst(c.sparks, t, (q, st) => {
      const a = (1 - st.age) * fade;
      if (a <= 0.01) return;
      drawStreak(s, st.x, st.y, q.dir, 0.05, q.size * 0.6, mix(col, acc, 0.4), core, a * 0.85, 0.85);
      if (st.age < 0.5 && a > 0.3) s.glint(st.x, st.y, q.size * 1.6, core, a * 0.5, q.dir);
    });
  },
});

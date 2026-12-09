import { defineEffect, TAU, clamp, ease, smoothstep, mix } from '../../core/index.js';
import { shockRing, radialSpikes, starFlare, burstSparks, eachBurst, drawStreak, heatOrb, iceRamp, haloRing } from '../_tools/index.js';

// GID-127 霜爆新星：冰环爆裂、放射冰晶刺、霜冻之地与冰屑飞散，末尾消散
export default defineEffect({
  id: 'exp.127',
  name: 'GID-127 霜爆新星',
  category: 'experimental',
  desc: '冰环爆裂：放射冰晶刺、霜冻之地与冰屑飞散，末尾自然消散',
  loop: false,
  fps: 16,
  frames: 12,
  params: { color: '#7cd8ff', core: '#eafcff', accent: '#4d8fff', shards: 12, sparks: 18, radius: 0.85, frost: 0.7 },
  schema: [
    { key: 'color', label: '寒冰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '深层冰色', type: 'color' },
    { key: 'shards', label: '冰晶刺数', type: 'int', min: 4, max: 24, step: 1 },
    { key: 'sparks', label: '冰屑数', type: 'int', min: 0, max: 32, step: 1 },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.5, max: 1, step: 0.01 },
    { key: 'frost', label: '霜冻强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.sparks = burstSparks(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), {
      speed: 1.2, lifeMin: 0.35, lifeMax: 0.75, drag: 1.8, g: 0.12,
      sizeMin: 0.008, sizeMax: 0.026, delay: 0.02, jitter: 0.05,
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 17 + 3);
    const Rm = clamp(p.radius, 0.5, 1);
    const fade = 1 - smoothstep(0.5, 1, t);
    const u0 = ease.outCubic(clamp(t / 0.55));
    const rr = 0.05 + u0 * Rm;
    // 霜冻之地：中心冷光 + 扩散的霜环
    const frost = clamp(p.frost, 0, 1);
    if (frost > 0.01) {
      const hf = (1 - smoothstep(0.3, 0.85, t)) * frost;
      if (hf > 0.01) {
        heatOrb(s, 0, 0, 0.1 + u0 * 0.4, 1.1 * hf, 0.5);
        s.emit(iceRamp(core), true, 0.9);
      }
      // 霜环：细环 + 刻度
      haloRing(s, 0, 0, rr, 0.014, mix(col, acc, 0.3), core, 0.6 * fade, 12, -t * 1.5, 0.03);
    }
    // 双层冰环冲击
    shockRing(s, 0, 0, (t - 0.02) / 0.6, 0.04, Rm, 0.055, mix(col, core, 0.2), core, 0.85);
    shockRing(s, 0, 0, (t - 0.1) / 0.62, 0.04, Rm * 0.8, 0.04, mix(col, acc, 0.4), core, 0.65);
    // 放射冰晶刺：长锐线，端点星芒
    const ns = Math.round(clamp(p.shards, 4, 24));
    for (let i = 0; i < ns; i++) {
      const a = (i / ns) * TAU + 0.2 + 0.03 * Math.sin(t * TAU * 2 + i);
      const len = (0.07 + 0.06 * fr.next()) * (1 - u0 * 0.4);
      const ca = Math.cos(a), sa = Math.sin(a);
      const x1 = ca * (rr - len * 0.4), y1 = sa * (rr - len * 0.4);
      const x2 = ca * (rr + len), y2 = sa * (rr + len);
      s.line(x1, y1, x2, y2, 0.016, mix(col, core, 0.4), 0.75 * fade, true, 0.5, 0.6);
      s.line(x1, y1, x2, y2, 0.006, core, 0.8 * fade, true);
      if (i % 3 === 0) s.glint(x2, y2, 0.03, core, 0.5 * fade, a);
    }
    // 中心白闪
    const fl = 1 - smoothstep(0, 0.12, t);
    if (fl > 0.01) starFlare(s, 0, 0, 0.26 * fl + 0.05, col, core, fl, fr.angle(), 6);
    // 冰屑飞散
    eachBurst(c.sparks, t, (q, st) => {
      const a = (1 - st.age) * fade;
      if (a <= 0.01) return;
      drawStreak(s, st.x, st.y, q.dir, 0.045, q.size * 0.55, mix(col, acc, 0.35), core, a * 0.85, 0.85);
      if (st.age < 0.5 && a > 0.3) s.glint(st.x, st.y, q.size * 1.8, core, a * 0.6, q.dir);
    });
  },
});

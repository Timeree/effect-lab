import { defineEffect, TAU, spawn, polar, ease, clamp, smoothstep, pulse, mix, scale } from '../../core/index.js';
import { facet } from '../_tools/index.js';

export default defineEffect({
  id: 'exp.146', name: 'GID-146 天罚落剑', category: 'experimental',
  desc: '圣剑从阵心上方坠下，触地时剑翼展开，冲击波卷起熔金碎片。',
  loop: false, frames: 24, fps: 20,
  params: { color: '#ff9820', core: '#fff9b7', accent: '#ff421c', wings: 4, blade: 0.115, shards: 24 },
  schema: [
    { key: 'color', label: '剑身色', type: 'color' }, { key: 'core', label: '刃光色', type: 'color' },
    { key: 'accent', label: '冲击色', type: 'color' },
    { key: 'wings', label: '剑翼层数', type: 'int', min: 1, max: 6 },
    { key: 'blade', label: '剑身半宽', type: 'range', min: 0.065, max: 0.165, step: 0.005 },
    { key: 'shards', label: '碎片数', type: 'int', min: 0, max: 42 },
  ],
  post: { levels: 12, dither: 0.37, bloom: 0.33 },
  init(c) {
    c.debris = spawn(c.fork('shatter'), c.p.shards, r => ({ x: r.range(0.15, 0.85) * r.sign(), vy: r.range(0.5, 2.1), size: r.range(0.05, 0.18) }));
  },
  render(c) {
    const { s, p, t } = c, gold = c.color('color'), hot = c.color('core'), fire = c.color('accent');
    const rise = pulse(t, -0.05, 0.2, 0.48, 0.87), impact = 0.36, ground = 0.4;
    const tip = -0.66 + 1.06 * ease.inQuad(clamp(t / impact)), guard = tip - 0.82;
    const u = clamp((t - impact) / (1 - impact)), hit = pulse(t, 0.32, 0.4, 0.42, 0.73);
    const ring = (r, col, w, alpha) => {
      const at = a => [r * Math.cos(a), ground + 0.32 * r * Math.sin(a)];
      for (let i = 0; i < 32; i++) s.line(...at(i * TAU / 32), ...at((i + 1) * TAU / 32), w, col, alpha, true);
    };
    ring(0.48 - 0.28 * smoothstep(0, impact, t), gold, 0.038, rise);
    if (u > 0) {
      const radius = 0.89 * ease.outCubic(u);
      ring(radius, fire, 0.12 * (1 - u), 1 - u);
      ring(radius, hot, 0.044, (1 - u) ** 2);
      for (const q of c.debris) {
        const x = q.x * ease.outQuad(u), y = ground - q.vy * u + 1.26 * u * u;
        const [dx, dy] = polar(5 * u + q.vy, q.size * (1 - u));
        facet(s, [x, y], [x + dx, y + dy], 0.035, fire, gold, 1 - smoothstep(0.5, 0.94, u));
      }
    }
    const fade = 1 - smoothstep(0.56, 0.94, t);
    s.line(0, tip, 0, -0.82, 0.24, gold, 0.45 * fade, true, 0.9, 1);
    // 剑身从画面上缘向下展开，不让自动取景器追随画外物体。
    const point = (x, y) => [x, Math.max(-0.87, y)];
    for (const sign of [-1, 1]) {
      const base = point(0, guard), edge = point(sign * p.blade, guard), bevel = point(sign * p.blade * 0.81, tip - 0.17);
      const face = sign > 0 ? hot : gold;
      s.triangle(base, edge, bevel, face, fade);
      s.triangle(base, bevel, [0, tip], face, fade);
      s.line(...edge, ...bevel, 0.047, sign > 0 ? gold : fire, fade);
      for (let i = 0; i < p.wings; i++) {
        const v = i / p.wings, spread = smoothstep(0.27, 0.46, t);
        facet(s, point(0, guard + 0.07), point(sign * (0.5 - 0.23 * v) * spread, guard - 0.25 + v * 0.48), 0.059, mix(gold, fire, v), hot, fade);
      }
    }
    if (guard > -0.85) {
      const bronze = scale(fire, 0.55);
      s.line(0, guard + 0.08, 0, tip - 0.19, 0.032, bronze, fade, false, 0.7);
      s.line(0, -0.81, 0, guard, 0.11, bronze, fade);
      for (let i = 0; i < 3; i++) s.rect(0, -0.75 + i * 0.077, 0.11, 0.012, gold, fade);
      facet(s, [0, -0.91], [0, -0.74], 0.089, gold, hot, fade);
      s.line(-0.27, guard, 0.27, guard, 0.062, hot, fade);
      facet(s, [0, guard - 0.13], [0, guard + 0.16], 0.115, bronze, gold, fade);
      s.glint(0, guard, 0.14, hot, fade, 0, 0.17);
    }
    s.glow(0, ground, 0.61, fire, hit);
    s.glint(0, tip, 0.15 + hit * 0.49, hot, fade, 0, 0.12);
  },
});

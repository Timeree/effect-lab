import { defineEffect, TAU, spawn, mix, clamp } from '../../core/index.js';

// 霜冻炮弹：冰晶弹体 + 寒气拖尾 + 碎裂冰屑
export default defineEffect({
  id: 'exp.105',
  name: 'GID-105 霜冻炮弹',
  category: 'experimental',
  desc: '棱面冰晶弹体，拖出寒气与碎裂冰屑，冷光闪烁',
  loop: true,
  fps: 14,
  frames: 12,
  params: { color: '#8fe8ff', core: '#ffffff', accent: '#4d7dff', bulk: 0.16, trail: 0.7, shards: 16, glow: 0.6 },
  schema: [
    { key: 'color', label: '冰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '寒气副色', type: 'color' },
    { key: 'bulk', label: '弹体大小', type: 'range', min: 0.08, max: 0.24, step: 0.01 },
    { key: 'trail', label: '寒气长度', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'shards', label: '冰屑数', type: 'int', min: 0, max: 28, step: 1 },
    { key: 'glow', label: '冷光', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.32 },
  init(c) {
    c.shards = spawn(c.fork('shards'), 28, (r) => ({
      ph: r.range(0, 1), y: r.range(-0.45, 0.45), sz: r.range(0.012, 0.03), b: r.range(0.4, 1), rot: r.angle(),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const R = clamp(p.bulk, 0.06, 0.28);
    const T = clamp(p.trail, 0.15, 1.2);
    const gl = clamp(p.glow);
    const cx = 0.32, cy = 0;
    const fr = c.rngAt(c.frame * 47 + 11);
    const P = 2;
    // 寒气拖尾：柔和的冷雾
    for (let i = 0; i < 22; i++) {
      const u = i / 21;
      const x = cx - R * 0.4 - u * T;
      const wob = (noise.pfbm2(u * 5 + 6, t * P, P, 2) - 0.5) * R * 0.8;
      const rr = R * (0.95 - u * 0.75) * (0.8 + 0.4 * noise.pfbm2(u * 8, t * P * 2 + 2, P * 2, 2));
      const al = Math.pow(1 - u, 1.6) * (0.28 + 0.25 * fr.next()) * (0.4 + gl);
      s.glow(x, cy + wob, rr, mix(col, acc, u * 0.6), al, 2);
    }
    // 冰晶弹体：菱形刻面
    const beat = 1 + 0.05 * Math.sin(t * TAU * 2);
    s.glow(cx, cy, R * 1.8, acc, 0.16 + 0.1 * gl, 2);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU + t * TAU;
      const ex = cx + Math.cos(a) * R * 1.1 * beat, ey = cy + Math.sin(a) * R * 1.1 * beat;
      s.line(cx, cy, ex, ey, R * 0.12, mix(col, core, 0.4), 0.5, true, 0.7);
    }
    s.disc(cx, cy, R * 0.62, mix(col, core, 0.4), 0.7, 0.4, true);
    s.glow(cx, cy, R * 0.85, core, 0.5 * (0.6 + 0.5 * fr.next()), 2.2);
    s.glint(cx + R * 0.55, cy, R * 0.8, core, 0.7 * (0.5 + 0.6 * fr.next()), 0.6);
    // 尖端
    for (let i = 0; i < 6; i++) {
      const u = i / 5;
      s.glow(cx + R * 0.5 + u * R * 0.8, cy, R * (0.35 - 0.22 * u), mix(col, core, 0.5), 0.4 - 0.2 * u, 2);
    }
    // 冰屑
    const n = Math.round(clamp(p.shards, 0, 28));
    for (let i = 0; i < n; i++) {
      const e = c.shards[i];
      const u = (t + e.ph) % 1;
      const x = cx - R * 0.3 - u * (T + R);
      const y = cy + e.y * (1 - u * 0.4) + Math.sin(u * TAU + e.ph * TAU) * 0.05;
      const al = Math.sin(u * Math.PI) * e.b * (0.5 + 0.5 * fr.next());
      if (al <= 0.02) continue;
      s.line(x, y, x + Math.cos(e.rot) * 0.04, y + Math.sin(e.rot) * 0.04, e.sz * 0.5, mix(col, core, 0.4), al * 0.7, true);
      s.glint(x, y, e.sz * 0.9, core, al * 0.6, e.rot);
    }
  },
});

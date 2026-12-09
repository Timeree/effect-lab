import { defineEffect, TAU, clamp, ease, smoothstep, mix, scale } from '../../core/index.js';
import { starFlare, burstSparks, eachBurst, drawStreak } from '../_tools/index.js';

// GID-137 曳光弹道：划出浅弧的曳光弹，长距离炽亮弹道、炮口焰、落点尘土飞溅
export default defineEffect({
  id: 'exp.137',
  name: 'GID-137 曳光弹道',
  category: 'experimental',
  desc: '划出浅弧的曳光弹：长距离炽亮弹道、炮口焰与落点尘土飞溅',
  loop: false,
  fps: 18,
  frames: 12,
  params: { color: '#ffb23a', core: '#fff4c2', dirt: '#4d3f38', bulk: 0.03, trail: 0.5, sparks: 14 },
  schema: [
    { key: 'color', label: '曳光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'dirt', label: '尘土色', type: 'color' },
    { key: 'bulk', label: '弹头大小', type: 'range', min: 0.015, max: 0.06, step: 0.005 },
    { key: 'trail', label: '弹道余辉', type: 'range', min: 0.15, max: 0.9, step: 0.01 },
    { key: 'sparks', label: '落点火花', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.sparks = burstSparks(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), {
      x: 0.85, y: -0.06, dir: -Math.PI / 2, spread: 2.2, speed: 1.1,
      lifeMin: 0.25, lifeMax: 0.55, drag: 2.4, g: 0.9,
      sizeMin: 0.008, sizeMax: 0.024, delay: 0.56, jitter: 0.03,
    });
    const r = c.fork('dust');
    c.dust = Array.from({ length: 7 }, () => ({
      x: 0.85 + r.range(-0.12, 0.12), y: -0.06 + r.range(-0.04, 0.04),
      delay: r.range(0.56, 0.66), size: r.range(0.08, 0.16), drift: r.range(-0.1, 0.1), seed: r.range(0, 20),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), dirt = c.color('dirt');
    const fr = c.rngAt(c.frame * 19 + 3);
    const x0 = -0.85, y0 = 0.42, x1 = 0.85, y1 = -0.06;
    const sag = 0.16;
    const pos = (u) => [x0 + (x1 - x0) * u, y0 + (y1 - y0) * u + sag * u * u];
    const angAt = (u) => {
      const a = pos(Math.min(1, u + 0.01)), b = pos(Math.max(0, u - 0.01));
      return Math.atan2(a[1] - b[1], a[0] - b[0]);
    };
    const flight = 0.58;
    const alive = t < flight;
    if (alive) {
      const u = t / flight;
      const [x, y] = pos(u);
      const dir = angAt(u);
      // 弹道余辉：回溯一段轨迹，逐段渐隐
      const tl = clamp(p.trail, 0.15, 0.9);
      const segs = 14;
      for (let i = 0; i < segs; i++) {
        const u1 = Math.max(0, u - (i / segs) * tl * 0.5);
        const u2 = Math.max(0, u - ((i + 1) / segs) * tl * 0.5);
        const a = pos(u1), b = pos(u2);
        const env = Math.pow(1 - i / segs, 1.6) * 0.55;
        s.line(b[0], b[1], a[0], a[1], 0.02, mix(col, core, 0.3), env, true, 0.4, 0.6);
      }
      // 弹头：小亮弹 + 灼热前锋
      const R = clamp(p.bulk, 0.015, 0.06);
      s.glow(x, y, R * 4, col, 0.35, 2);
      s.glow(x, y, R * 1.6, core, 0.7, 2.2);
      s.disc(x, y, R * 0.7, core, 0.9, 0.4, true);
      s.glint(x, y, R * 2.4, core, 0.6, dir);
      // 炮口焰
      const mf = 1 - smoothstep(0, 0.1, t);
      if (mf > 0.01) starFlare(s, x0, y0, 0.14 * mf + 0.03, col, core, mf, dir, 4);
    } else {
      // 落点：尘土飞溅 + 灼热余辉
      const hit = (t - flight) / (1 - flight);
      const fade = 1 - hit;
      const [ix, iy] = pos(1);
      s.glow(ix, iy, 0.14 * fade, col, 0.3 * fade, 2);
      s.glow(ix, iy, 0.05, core, 0.4 * fade, 2.2);
      if (hit < 0.7) {
        const ring = hit / 0.7;
        s.ring(ix, iy, 0.03 + ring * 0.12, 0.02, mix(col, dirt, 0.4), (1 - ring) * 0.4, 0.7);
      }
      // 尘土烟团（覆盖混合）
      for (const q of c.dust) {
        const age = clamp((t - q.delay) / 0.5);
        if (age <= 0) continue;
        s.puff(q.x + q.drift * age, q.y - age * 0.12, q.size * (0.5 + 0.8 * age), dirt, (1 - age) * 0.5, 0.5, q.seed + age, 0.45);
      }
    }
    // 落点火花
    eachBurst(c.sparks, t, (q, st) => {
      const a = (1 - st.age) * (t > flight ? 1 : 0);
      if (a <= 0.01) return;
      drawStreak(s, st.x, st.y, q.dir, 0.045, q.size * 0.6, mix(col, core, 0.5), core, a * 0.85, 0.85);
      if (st.age < 0.5 && a > 0.3) s.glint(st.x, st.y, q.size * 1.5, core, a * 0.5, q.dir);
    });
  },
});

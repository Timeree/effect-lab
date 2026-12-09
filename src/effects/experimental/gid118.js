import { defineEffect, TAU, clamp, ease, smoothstep, mix } from '../../core/index.js';
import { energyBolt, starFlare, shockRing, burstSparks, eachBurst, drawStreak } from '../_tools/index.js';

// GID-118 等离子穿刺：高速等离子弹贯穿画面，炮口闪光、贯穿余辉、命中爆发与飞溅火花
export default defineEffect({
  id: 'exp.118',
  name: 'GID-118 等离子穿刺',
  category: 'experimental',
  desc: '高速等离子弹贯穿画面：炮口闪光、贯穿余辉、命中爆发与飞溅火花',
  loop: false,
  fps: 18,
  frames: 12,
  params: { color: '#4db8ff', core: '#ffffff', accent: '#ff5ca8', bulk: 0.11, len: 0.34, sparks: 16 },
  schema: [
    { key: 'color', label: '等离子色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '尾焰副色', type: 'color' },
    { key: 'bulk', label: '弹体粗细', type: 'range', min: 0.05, max: 0.16, step: 0.01 },
    { key: 'len', label: '弹体长度', type: 'range', min: 0.15, max: 0.55, step: 0.01 },
    { key: 'sparks', label: '火花数', type: 'int', min: 0, max: 32, step: 1 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.32 },
  init(c) {
    // 炮口火星：出发时少量外溅
    c.muzzle = burstSparks(c.fork('muzzle'), 6, {
      x: -0.78, y: 0.78, speed: 0.7, spread: TAU, lifeMin: 0.12, lifeMax: 0.3,
      drag: 3, g: 0.3, sizeMin: 0.008, sizeMax: 0.02, delay: 0.01,
    });
    // 命中火花：延迟到弹头命中后迸发
    c.impact = burstSparks(c.fork('impact'), Math.max(0, Math.round(c.p.sparks)), {
      x: 0.72, y: -0.72, speed: 1.5, lifeMin: 0.2, lifeMax: 0.42,
      drag: 2.6, g: 0.6, sizeMin: 0.01, sizeMax: 0.03, delay: 0.54, jitter: 0.03,
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const x0 = -0.78, y0 = 0.78, x1 = 0.72, y1 = -0.72;
    const dir = Math.atan2(y1 - y0, x1 - x0);
    const alive = t < 0.55;
    if (alive) {
      const u = t / 0.55;
      const x = x0 + (x1 - x0) * u, y = y0 + (y1 - y0) * u;
      // 贯穿余辉：已飞过的弹道留下淡淡等离子尾迹
      s.line(x0, y0, x, y, 0.022, col, 0.14, true, 0.85, 0.6);
      // 弹体：锥形弹 + 噪声摆动尾焰
      energyBolt(s, x, y, dir, clamp(p.len, 0.15, 0.55), clamp(p.bulk, 0.05, 0.16), col, core, acc, noise, t, { flame: p.len * 1.6, flameAlpha: 0.45 });
      // 炮口闪光
      const mf = 1 - smoothstep(0, 0.12, t);
      if (mf > 0.01) starFlare(s, x0, y0, 0.16 * mf + 0.04, col, core, mf, dir, 4);
    } else {
      // 命中爆发：星芒 + 冲击环，随后消散
      const hit = (t - 0.55) / 0.45;
      const fade = 1 - hit;
      starFlare(s, x1, y1, 0.2 * fade + 0.04, col, core, fade, dir, 4);
      shockRing(s, x1, y1, hit, 0.04, 0.5, 0.05, mix(col, core, 0.3), core, 0.9 * fade);
      s.glow(x1, y1, 0.22 * fade, col, 0.45 * fade, 2);
      s.glow(x1, y1, 0.08, core, 0.5 * fade, 2.2);
    }
    // 火星：炮口外溅 + 命中迸发
    eachBurst(c.muzzle, t, (q, st) => {
      const a = (1 - st.age) * (1 - smoothstep(0.05, 0.2, t));
      if (a <= 0.01) return;
      drawStreak(s, st.x, st.y, q.dir, 0.04, q.size * 0.6, mix(col, core, 0.5), core, a * 0.8, 0.85);
    });
    eachBurst(c.impact, t, (q, st) => {
      const a = (1 - st.age) * (t > 0.54 ? 1 : 0);
      if (a <= 0.01) return;
      drawStreak(s, st.x, st.y, q.dir, 0.05 + st.age * 0.05, q.size * 0.6, mix(col, acc, 0.4), core, a * 0.85, 0.85);
      if (st.age < 0.5 && a > 0.3) s.glint(st.x, st.y, q.size * 1.6, core, a * 0.5, q.dir);
    });
  },
});

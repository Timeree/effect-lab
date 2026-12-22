import { defineEffect, clamp, smoothstep, mix, scale } from '../../core/index.js';
import { burstSparks, eachBurst, drawStreak, heatOrb, fireRamp } from '../_tools/index.js';

// GID-126 熔岩喷涌：大团熔渣抛物线飞溅、落地熔潭、飞溅火星与冷却焦壳，末尾自然冷却
export default defineEffect({
  id: 'exp.126',
  name: 'GID-126 熔岩喷涌',
  category: 'experimental',
  desc: '大团熔渣抛物线飞溅、落地熔潭、飞溅火星与冷却焦壳，末尾自然冷却',
  loop: false,
  fps: 16,
  frames: 14,
  params: { color: '#ff5a1a', core: '#ffd23a', smoke: '#3a2d28', blobs: 10, sparks: 16, splash: 1.0 },
  schema: [
    { key: 'color', label: '熔岩色', type: 'color' },
    { key: 'core', label: '炽热色', type: 'color' },
    { key: 'smoke', label: '烟尘色', type: 'color' },
    { key: 'blobs', label: '熔渣团数', type: 'int', min: 4, max: 18, step: 1 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 32, step: 1 },
    { key: 'splash', label: '飞溅距离', type: 'range', min: 0.5, max: 1.5, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.3 },
  init(c) {
    const sp = clamp(c.p.splash, 0.5, 1.5);
    c.blobs = burstSparks(c.fork('blobs'), Math.max(4, Math.round(c.p.blobs)), {
      dir: -Math.PI / 2, spread: 1.9, speed: 1.05 * sp, lifeMin: 0.55, lifeMax: 0.95,
      drag: 0.5, g: 1.15, sizeMin: 0.05, sizeMax: 0.1, size2: 0.03, delay: 0.02, jitter: 0.05,
    });
    c.sparks = burstSparks(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), {
      dir: -Math.PI / 2, spread: 2.2, speed: 1.5 * sp, lifeMin: 0.3, lifeMax: 0.7,
      drag: 1.8, g: 1.0, sizeMin: 0.008, sizeMax: 0.024, delay: 0.03, jitter: 0.06,
    });
    const r = c.fork('smoke');
    c.smoke = Array.from({ length: 8 }, () => ({
      x: r.range(-0.5, 0.5), y: r.range(0.35, 0.6), delay: r.range(0.35, 0.6),
      size: r.range(0.1, 0.2), drift: r.range(-0.15, 0.15), seed: r.range(0, 20),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), smoke = c.color('smoke');
    const fr = c.rngAt(c.frame * 31 + 5);
    const fade = 1 - smoothstep(0.55, 1, t);
    // 地面熔潭：早期亮、后期冷却成暗壳
    const pool = smoothstep(0.08, 0.3, t) * fade;
    if (pool > 0.01) {
      heatOrb(s, 0, 0.5, 0.3, 1.0 * pool, 0.5);
      s.emit(fireRamp(core), true, 0.9);
      s.clearHeat();
      s.glow(0, 0.5, 0.36, col, 0.22 * pool, 2);
    }
    // 熔渣团：暗红烟团（覆盖）+ 炽热辉光（加色）+ 热度
    const heat = 1 - smoothstep(0.35, 0.95, t);
    eachBurst(c.blobs, t, (q, st) => {
      const a = (1 - st.age) * (0.5 + 0.5 * heat);
      if (a <= 0.02) return;
      const sz = q.size * (1 + st.age * 0.4);
      s.puff(st.x, st.y, sz, scale(col, 0.75), a * 0.85, 0.4, q.dir * 10 + st.age * 2, 0.35, false);
      if (heat > 0.02) {
        s.glow(st.x, st.y, sz * 0.85, col, a * 0.5 * heat, 2);
        s.glow(st.x, st.y, sz * 0.4, core, a * 0.55 * heat, 2.2);
        s.heatGlow(st.x, st.y, sz * 1.3, a * 0.8 * heat, 2);
      }
    });
    s.emit(fireRamp(core), true, 0.85);
    // 飞溅火星
    eachBurst(c.sparks, t, (q, st) => {
      const a = (1 - st.age) * fade;
      if (a <= 0.01) return;
      drawStreak(s, st.x, st.y, q.dir, 0.05, q.size * 0.6, mix(col, core, 0.5), core, a * 0.85, 0.85);
      if (st.age < 0.5 && a > 0.3) s.glint(st.x, st.y, q.size * 1.6, core, a * 0.5, q.dir);
    });
    // 落地后的烟尘与冷却焦壳
    const sm = smoothstep(0.35, 0.6, t) * (1 - smoothstep(0.7, 1, t));
    if (sm > 0.01) {
      for (const q of c.smoke) {
        const age = clamp((t - q.delay) / 0.6);
        if (age <= 0) continue;
        s.puff(q.x + q.drift * age, q.y - age * 0.3, q.size * (0.6 + 0.7 * age), smoke, (1 - age) * sm * 0.5, 0.5, q.seed + age * 1.5, 0.45);
      }
      // 焦壳上的暗红裂纹
      const crack = (1 - smoothstep(0.55, 1, t)) * smoothstep(0.4, 0.6, t);
      if (crack > 0.02) {
        const rng = c.rngAt(777);
        for (let i = 0; i < 5; i++) {
          const a = rng.angle(), rr = rng.range(0.1, 0.26);
          s.glow(Math.cos(a) * rr, 0.5 + Math.sin(a) * rr * 0.4, 0.03, col, crack * 0.3, 2);
        }
      }
    }
  },
});

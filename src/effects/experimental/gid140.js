import { defineEffect, TAU, clamp, ease, smoothstep, mix } from '../../core/index.js';
import { petal, haloRing, shockRing, starFlare, heatOrb, plasmaRamp, spiralIn, eachSpiralIn, burstSparks, eachBurst, drawStreak } from '../_tools/index.js';

// GID-140 终焉魔花：魔力汇聚 → 魔花绽放 → 光瓣消散的三段式终结技，末尾自然落幕
export default defineEffect({
  id: 'exp.140',
  name: 'GID-140 终焉魔花',
  category: 'experimental',
  desc: '三段式终结技：魔力汇聚、魔花绽放、光瓣消散，末尾自然落幕',
  loop: false,
  fps: 14,
  frames: 16,
  params: { color: '#c43bd8', core: '#ffffff', accent: '#5b3aa8', petals: 10, bulk: 0.5, sparks: 18 },
  schema: [
    { key: 'color', label: '魔力色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '虚空色', type: 'color' },
    { key: 'petals', label: '光瓣数', type: 'int', min: 5, max: 16, step: 1 },
    { key: 'bulk', label: '花冠大小', type: 'range', min: 0.3, max: 0.75, step: 0.01 },
    { key: 'sparks', label: '消散光屑', type: 'int', min: 0, max: 36, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.32 },
  init(c) {
    // 汇聚粒子：从外圈向中心收束
    c.gather = spiralIn(c.fork('gather'), 16, {
      rMin: 0.6, rMax: 0.95, turns: [1], windMin: 2, windMax: 3, sizeMin: 0.007, sizeMax: 0.018,
    });
    // 绽放光屑：从花心迸出
    c.sparks = burstSparks(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), {
      speed: 1.1, lifeMin: 0.4, lifeMax: 0.85, drag: 1.8, g: -0.12, // 负重力：光屑上浮
      sizeMin: 0.008, sizeMax: 0.024, delay: 0.34, jitter: 0.06,
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 47 + 3);
    const np = Math.round(clamp(p.petals, 5, 16));
    const bloomAt = 0.32;
    // —— 第一段：魔力汇聚（0 → 0.32）——
    if (t < bloomAt) {
      const charge = t / bloomAt;
      const glow = Math.pow(charge, 1.6);
      // 汇聚粒子：螺旋收束，端点淡出
      eachSpiralIn(c.gather, charge, (q, x, y, u, env) => {
        if (env <= 0.02) return;
        const a = env * q.b * (0.5 + 0.5 * fr.next());
        s.glow(x, y, q.size * 2.4, mix(col, acc, 0.4), a * 0.55, 2);
        s.glint(x, y, q.size * 2.4, core, a * 0.6, u * 9);
      });
      // 聚拢中的核心
      s.glow(0, 0, 0.1 + 0.14 * glow, col, 0.3 + 0.5 * glow, 2);
      if (charge > 0.6) s.glint(0, 0, 0.08 + 0.1 * glow, core, glow, fr.angle());
    }
    // —— 第二段：魔花绽放（0.32 → 0.72）——
    if (t >= bloomAt && t < 0.78) {
      const u = clamp((t - bloomAt) / 0.34);
      const open = ease.outCubic(u);
      const env = Math.pow(Math.sin(Math.min(1, u * 1.05) * Math.PI * 0.5), 0.7); // 绽放期保持，末段渐隐
      const L = clamp(p.bulk, 0.3, 0.75) * (0.3 + 0.7 * open);
      // 双层光瓣（更宽更清晰的花冠）
      for (let i = 0; i < np; i++) {
        const a = (i / np) * TAU + 0.3 * open;
        petal(s, 0, 0, a, L, 0.13, col, 0.8 * env, 0.26, core);
        petal(s, 0, 0, a + Math.PI / np, L * 0.62, 0.075, mix(col, acc, 0.5), 0.55 * env, -0.22, null);
      }
      // 花冠热核 + 光环
      heatOrb(s, 0, 0, 0.12 + 0.1 * open, 1.2 * env, 0.55);
      s.emit(plasmaRamp(core), true, 0.95);
      haloRing(s, 0, 0, 0.2 + 0.1 * open, 0.016, mix(col, core, 0.3), core, 0.6 * env, Math.round(np / 2), t * 2, 0.03);
      // 绽放瞬间：星芒 + 双冲击环
      const fl = (1 - smoothstep(0.3, 0.5, t)) * (t > bloomAt ? 1 : 0);
      if (fl > 0.01) starFlare(s, 0, 0, 0.28 * fl + 0.05, col, core, fl, fr.angle(), 6);
      shockRing(s, 0, 0, (t - bloomAt) / 0.4, 0.04, 0.6, 0.05, mix(col, core, 0.3), core, 0.7);
      shockRing(s, 0, 0, (t - bloomAt - 0.06) / 0.42, 0.04, 0.45, 0.035, mix(col, acc, 0.4), core, 0.5);
    }
    // —— 第三段：光瓣消散（0.78 → 1）——
    if (t >= 0.72) {
      const fade = 1 - smoothstep(0.72, 1, t);
      if (fade > 0.01) {
        const L = clamp(p.bulk, 0.3, 0.75);
        for (let i = 0; i < np; i++) {
          const a = (i / np) * TAU + 0.3 + 0.2 * (1 - fade);
          petal(s, 0, 0, a, L * (0.9 + 0.1 * fade), 0.12, col, 0.6 * fade, 0.26 + (1 - fade) * 0.3, core);
        }
        s.glow(0, 0, 0.24, col, 0.3 * fade, 2);
        s.glint(0, 0, 0.12 * fade + 0.03, core, fade * 0.7, fr.angle());
      }
    }
    // 贯穿全场的核心余辉（随时间衰减）
    const after = t < bloomAt ? 0 : 1 - smoothstep(0.7, 1, t);
    if (after > 0.01) s.glow(0, 0, 0.4, col, 0.1 * after, 2);
    // 绽放光屑：上浮消散
    eachBurst(c.sparks, t, (q, st) => {
      const a = (1 - st.age) * (1 - smoothstep(0.5, 1, t));
      if (a <= 0.01) return;
      drawStreak(s, st.x, st.y, q.dir, 0.045, q.size * 0.55, mix(col, acc, 0.35), core, a * 0.8, 0.85);
      if (st.age < 0.5 && a > 0.3) s.glint(st.x, st.y, q.size * 1.6, core, a * 0.5, q.dir);
    });
  },
});

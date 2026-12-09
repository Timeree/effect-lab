import { defineEffect, TAU, clamp, ease, smoothstep, mix, spawn } from '../../core/index.js';
import { burstSparks, eachBurst, shockRing, starFlare, heatOrb, drawStreak, fireRamp } from '../_tools/index.js';

// GID-111 烈焰喷发：地面裂隙喷发的火焰柱，白闪起燃、火柱翻涌、火星四溅、冲击环扩散后熄灭
export default defineEffect({
  id: 'exp.111',
  name: 'GID-111 烈焰喷发',
  category: 'experimental',
  desc: '地面裂隙喷发的火焰柱：白闪起燃、火柱翻涌、火星四溅、冲击环扩散后熄灭',
  loop: false,
  fps: 16,
  frames: 14,
  params: { color: '#ff8a2a', core: '#fff4c2', smoke: '#4d3f38', bulk: 0.3, sparks: 18, shock: 0.6 },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'smoke', label: '烟色', type: 'color' },
    { key: 'bulk', label: '火柱粗细', type: 'range', min: 0.16, max: 0.5, step: 0.01 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 36, step: 1 },
    { key: 'shock', label: '冲击环', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.sparks = burstSparks(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), {
      dir: -Math.PI / 2, spread: 1.3, speed: 1.3, lifeMin: 0.35, lifeMax: 0.8,
      x: 0, y: 0.5, drag: 2.2, g: 0.9, sizeMin: 0.012, sizeMax: 0.034,
    });
    c.puffs = spawn(c.fork('puffs'), 10, (r) => ({
      delay: r.range(0, 0.3), x: r.range(-0.16, 0.16), y0: r.range(0.3, 0.55),
      drift: r.range(-0.22, 0.22), size: r.range(0.1, 0.2), seed: r.range(0, 9),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), smoke = c.color('smoke');
    const fr = c.rngAt(c.frame * 17 + 3);
    const rise = ease.outCubic(Math.min(1, t / 0.32));
    const fade = 1 - smoothstep(0.55, 1, t);
    const H = 1.15 * rise * fade;
    const R = clamp(p.bulk, 0.14, 0.52);
    // 地面裂口辉光
    s.glow(0, 0.5, R * 1.6, col, 0.32 * fade, 2);
    s.glow(0, 0.5, R * 0.6, core, 0.4 * fade, 2.2);
    // 火柱热度场：沿柱身一系列翻涌热团，火色由色带映射
    if (fade > 0.01) {
      const n = 9;
      for (let i = 0; i < n; i++) {
        const u = i / (n - 1);
        const wob = (noise.pfbm2(u * 4 + 2, t * 6, 6, 2) - 0.5) * 0.12;
        const y = 0.5 - u * H;
        const rr = R * (0.9 - 0.45 * u) * (0.75 + 0.5 * noise.n2(u * 7, t * 9 + 3));
        heatOrb(s, wob, y, rr, 1.15 * fade * (1 - u * 0.35), 0.5);
      }
      s.emit(fireRamp(core), false, 0.9);
    }
    // 烟团：火柱两侧翻滚上升，逐渐消散
    const sa = smoothstep(0.12, 0.35, t) * fade;
    if (sa > 0.01) {
      for (const q of c.puffs) {
        const age = clamp((t - q.delay) / 0.72);
        if (age <= 0) continue;
        const x = q.x + q.drift * age;
        const y = q.y0 - age * 0.42;
        s.puff(x, y, q.size * (0.6 + 0.7 * age), smoke, (1 - age) * (1 - age) * 0.55 * sa, 0.45, q.seed + age * 1.4, 0.4);
      }
    }
    // 冲击环：贴地扩散
    if (p.shock > 0.01) shockRing(s, 0, 0.5, (t - 0.04) / 0.55, 0.05, 0.55 + R, 0.05, mix(col, core, 0.3), core, p.shock * 0.8);
    // 开场白闪
    const fl = 1 - smoothstep(0, 0.12, t);
    if (fl > 0.01) starFlare(s, 0, 0.46, 0.22 * fl + 0.05, col, core, fl, fr.angle(), 4);
    // 火星：向上迸出、带拖尾与重力
    eachBurst(c.sparks, t, (q, st) => {
      const a = (1 - st.age) * fade;
      if (a <= 0.01) return;
      drawStreak(s, st.x, st.y, q.dir, 0.05 + st.age * 0.05, q.size * 0.6, mix(col, core, 0.5), core, a * 0.85, 0.85);
      if (st.age < 0.5 && a > 0.3) s.glint(st.x, st.y, q.size * 1.6, core, a * 0.5, q.dir);
    });
  },
});

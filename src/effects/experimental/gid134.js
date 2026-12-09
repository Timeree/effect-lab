import { defineEffect, TAU, clamp, mix, boltPath, drawBolt } from '../../core/index.js';
import { glowAlong, orbitMotes, eachOrbit, plasmaRamp } from '../_tools/index.js';

// GID-134 雷光球：悬浮的等离子光球，内部电弧游走、表面辉光闪烁与环绕电离火花，可无缝循环
export default defineEffect({
  id: 'exp.134',
  name: 'GID-134 雷光球',
  category: 'experimental',
  desc: '悬浮的等离子光球：内部电弧游走、表面辉光闪烁与环绕电离火花，可无缝循环',
  loop: true,
  fps: 18,
  frames: 14,
  params: { color: '#c43bd8', core: '#ffffff', accent: '#7cf0ff', bolts: 4, sparks: 10, bulk: 0.3, flicker: 0.6 },
  schema: [
    { key: 'color', label: '雷球色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '电弧色', type: 'color' },
    { key: 'bolts', label: '内部电弧', type: 'int', min: 0, max: 10, step: 1 },
    { key: 'sparks', label: '电离火花', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'bulk', label: '球体大小', type: 'range', min: 0.16, max: 0.45, step: 0.01 },
    { key: 'flicker', label: '闪烁强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.34 },
  init(c) {
    c.sparks = orbitMotes(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), {
      rMin: 0.35, rMax: 0.75, sizeMin: 0.006, sizeMax: 0.018, wMin: 1, wMax: 3,
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 41 + 7);
    const R = clamp(p.bulk, 0.16, 0.45);
    const fl = clamp(p.flicker, 0, 1);
    // 球体辉光：多层 + 逐帧闪烁
    const flick = 1 - fl * 0.35 * fr.next();
    const beat = 1 + 0.04 * Math.sin(t * TAU * 3);
    s.glow(0, 0, R * 2 * beat, col, 0.14 * flick, 2);
    s.glow(0, 0, R * 1.05 * beat, col, 0.4 * flick, 2);
    s.glow(0, 0, R * 0.55 * beat, core, 0.4 * flick, 2.2);
    // 球体内部等离子纹理：径向热度
    s.eachIn(0, 0, R * 1.05, (x, y, px, py) => {
      const d = Math.hypot(x, y) / R;
      if (d >= 1) return;
      const n = noise.pfbm2(x * 4.5 + 3.1, y * 4.5 + 7.7 - t * 2, 2, 3);
      const v = (1 - d * d) * (0.3 + 0.8 * n) * 0.8 * flick;
      if (v > 0.02) s.heatPx(px, py, v);
    });
    s.emit(plasmaRamp(core), true, 0.9);
    // 内部电弧：从核心到球壳内的随机折线（每帧重新随机）
    const nb = Math.round(clamp(p.bolts, 0, 10));
    if (nb > 0) {
      const rng = c.rngAt(c.frame * 211 + 3);
      for (let i = 0; i < nb; i++) {
        const a1 = rng.angle(), r1 = rng.range(0.1, R * 0.95);
        const a2 = rng.angle(), r2 = rng.range(0.1, R * 0.95);
        const pts = boltPath(rng, Math.cos(a1) * r1, Math.sin(a1) * r1, Math.cos(a2) * r2, Math.sin(a2) * r2, 0.24, 3);
        drawBolt(s, pts, 0.012, mix(col, acc, 0.4), core, 0.65 * flick);
        glowAlong(s, pts, 2, 0.025, acc, 0.25 * flick, core);
      }
    }
    // 表面微电弧：贴着球壳的小弧段
    const rng2 = c.rngAt(c.frame * 307 + 11);
    for (let i = 0; i < 2; i++) {
      const a0 = rng2.angle();
      const pts = [];
      for (let j = 0; j <= 8; j++) {
        const a = a0 + (j / 8) * rng2.range(0.5, 1.2);
        const rr = R * (1 + (rng2.next() - 0.5) * 0.12);
        pts.push([Math.cos(a) * rr, Math.sin(a) * rr]);
      }
      drawBolt(s, pts, 0.01, acc, core, 0.5 * flick);
    }
    // 球壳边缘：细环
    s.ring(0, 0, R * 1.02, 0.012, mix(col, core, 0.4), 0.4 * flick, 0.7);
    // 中心亮核
    s.glow(0, 0, R * 0.18, core, 0.6 * flick, 2.4);
    s.glint(0, 0, R * 0.3, core, 0.5 * flick, fr.angle());
    // 环绕电离火花
    eachOrbit(c.sparks, t, (m, x, y, ang, tw) => {
      const a = m.b * tw * (0.4 + 0.6 * fr.next()) * 0.8;
      if (a <= 0.02) return;
      s.glow(x, y, m.size * 2.2, acc, a * 0.5, 2);
      s.glint(x, y, m.size * 2.2, core, a * 0.6, ang);
    });
  },
});

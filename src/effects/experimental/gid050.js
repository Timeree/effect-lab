import { defineEffect, TAU, clamp, fract, smoothstep, spawn } from '../../core/index.js';

// GID-050 水面波光：深色水面上多组同心涟漪扩散，夹杂细碎横向波光
export default defineEffect({
  id: 'exp.050',
  name: 'GID-050 水面波光',
  category: 'experimental',
  desc: '深色水面上多组同心涟漪不断扩散，水面浮着细碎横向波光与星点反光',
  loop: true,
  bleed: true,
  fps: 14,
  frames: 24,
  params: {
    color: '#49e0d0', core: '#dcfffb', water: '#0c3040',
    rings: 5, spread: 0.9, shimmer: 0.5,
  },
  schema: [
    { key: 'color', label: '涟漪色', type: 'color' },
    { key: 'core', label: '反光色', type: 'color' },
    { key: 'water', label: '水色', type: 'color' },
    { key: 'rings', label: '涟漪数', type: 'int', min: 1, max: 9, step: 1 },
    { key: 'spread', label: '扩散半径', type: 'range', min: 0.3, max: 1.4, step: 0.01 },
    { key: 'shimmer', label: '波光强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.18 },
  init(c) {
    const n = clamp(Math.round(c.p.rings), 0, 9);
    const r = c.fork('drops');
    c.sources = [];
    for (let i = 0; i < n; i++) {
      const a = (i / Math.max(1, n)) * TAU + r.range(-0.4, 0.4);
      const d = n === 1 ? 0 : r.range(0.1, 0.56);
      c.sources.push({
        x: Math.cos(a) * d, y: Math.sin(a) * d * 0.8,
        ph: r.next(), turns: r.int(1, 2),
        speed: r.range(0.85, 1.15), a: r.range(0.5, 0.95),
      });
    }
    c.sparks = spawn(c.fork('glints'), 16, (rg) => ({
      x: rg.range(-0.95, 0.95), y: rg.range(-0.95, 0.95),
      len: rg.range(0.03, 0.11), tw: rg.int(1, 4), ph: rg.next(),
      a: rg.range(0.2, 0.7),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const water = c.color('water');
    const spread = clamp(p.spread, 0.3, 1.4);
    const shimmer = clamp(p.shimmer, 0, 1);
    const P = 4;
    // 水底：上浅下深，带一点缓慢流动的暗涌
    s.each((x, y, px, py) => {
      const depth = 0.55 + 0.45 * smoothstep(-1, 1, y);
      const n = noise.pfbm2(x * 1.6 + t * P, y * 2.2 - t * P * 2, P, 2);
      const k = 0.88 + 0.28 * n;
      const r = water[0] * (1.45 - 0.35 * depth) * k;
      const g = water[1] * (1.45 - 0.35 * depth) * k;
      const b = water[2] * (1.45 - 0.35 * depth) * k;
      s.overPx(px, py, r, g, b, 0.9);
      // 水面横向波光：细长亮纹随噪声流动
      if (shimmer > 0.005) {
        const sh = noise.pfbm2(x * 4.5 + t * P, y * 9 - t * P * 3, P, 3);
        const line = smoothstep(0.6, 0.72, sh) * (1 - smoothstep(0.72, 0.88, sh));
        const a = line * shimmer * 0.28;
        if (a > 0.004) s.addPx(px, py, col[0], col[1], col[2], a);
      }
    });
    // 同心涟漪：每组带 3 道逐渐落后的波纹
    for (const src of c.sources) {
      const u = fract(t * src.turns + src.ph);
      for (let j = 0; j < 3; j++) {
        const uu = u - j * 0.16;
        if (uu <= 0.001) continue;
        const rr = 0.03 + uu * spread * src.speed;
        if (rr > 1.6) continue;
        const fade = Math.min(1, uu / 0.07) * Math.pow(1 - uu, 1.5);
        const a = fade * src.a * (j === 0 ? 0.9 : j === 1 ? 0.5 : 0.28);
        if (a < 0.01) continue;
        s.ring(src.x, src.y, rr, 0.035, col, a * 0.8, 0.9);
        s.ring(src.x, src.y, rr, 0.014, core, a * 0.5, 0.8);
      }
      const hi = Math.max(0, 1 - u / 0.12);
      if (hi > 0.01) {
        s.glow(src.x, src.y, 0.06 + 0.05 * u, core, hi * 0.5, 1.8);
        s.glint(src.x, src.y, 0.06 * hi, core, hi * 0.5, src.ph * TAU, 0.14);
      }
    }
    // 水面漂浮的星点反光
    for (const sp of c.sparks) {
      const tw = 0.5 + 0.5 * Math.sin((t * sp.tw + sp.ph) * TAU);
      const a = sp.a * tw * (0.4 + 0.6 * shimmer);
      if (a < 0.01) continue;
      s.line(sp.x - sp.len / 2, sp.y, sp.x + sp.len / 2, sp.y, 0.016, core, a, true, 0.9, 0.6);
      s.glow(sp.x, sp.y, sp.len * 0.8, col, a * 0.25, 1.8);
    }
  },
});

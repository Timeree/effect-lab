import { defineEffect, TAU, clamp, ease, smoothstep, spawn } from '../../core/index.js';

// 冰霜新星：从中心放射出的冰晶尖刺、霜环与雪花粒子
export default defineEffect({
  id: 'magic.frost',
  name: '冰霜新星',
  category: 'magic',
  desc: '从中心放射出锐利的冰晶尖刺，伴随霜环与飘散的雪花',
  fps: 16,
  frames: 16,
  params: { color: '#7fd8ff', core: '#ffffff', shards: 8, radius: 0.8 },
  schema: [
    { key: 'color', label: '冰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'shards', label: '冰刺数', type: 'int', min: 3, max: 16, step: 1 },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.92, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.25 },
  init(c) {
    const n = Math.max(1, Math.round(c.p.shards)), r = c.fork('shards');
    // 长短相间的冰刺
    c.sh = Array.from({ length: n }, (_, i) => ({
      a: (i / n) * TAU + r.range(-0.08, 0.08), len: i % 2 === 0 ? r.range(0.85, 1) : r.range(0.5, 0.7), w: r.range(0.08, 0.11),
    }));
    c.flakes = spawn(c.fork('flakes'), 14, (r2) => ({
      a: r2.angle(), rr: r2.range(0.25, 1), delay: r2.range(0.05, 0.4), life: r2.range(0.35, 0.55),
      size: r2.range(0.05, 0.09), spin: r2.range(-1.5, 1.5),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius;
    const out = 1 - smoothstep(0.55, 1, t); // 末帧完全消散
    if (out <= 0.004) return;
    const grow = ease.outCubic(clamp(t / 0.3));
    // 冰晶尖刺：根部宽、尖端锐利，由冰色渐变到白
    s.eachIn(0, 0, R + 0.04, (x, y, px, py) => {
      for (const sh of c.sh) {
        const ca = Math.cos(sh.a), sa = Math.sin(sh.a);
        const u = x * ca + y * sa, v = Math.abs(y * ca - x * sa);
        const len = R * sh.len * grow;
        if (u < 0 || u > len) continue;
        const k = u / len, w = R * sh.w * (1 - k) + 0.012;
        if (v > w) continue;
        const e = 1 - v / w, m = clamp(0.05 + 0.6 * k);
        s.addPx(px, py, col[0] + (core[0] - col[0]) * m, col[1] + (core[1] - col[1]) * m, col[2] + (core[2] - col[2]) * m, out * (0.55 + 0.45 * e));
        if (e > 0.6) s.addPx(px, py, core[0], core[1], core[2], out * 0.7 * (e - 0.6) * 2.5);
      }
    });
    // 霜环：向外扩张，边缘被噪声打毛
    const rr = R * (0.2 + 0.72 * ease.outCubic(clamp(t / 0.55)));
    s.eachIn(0, 0, rr + 0.1, (x, y, px, py) => {
      const k = 1 - Math.abs(Math.hypot(x, y) - rr) / 0.07;
      if (k <= 0) return;
      const a = Math.atan2(y, x);
      const n = noise.fbm2(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 5, 2);
      const v = k * (0.3 + 1.0 * n) * out;
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      if (k > 0.55) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, v * 0.7));
    });
    s.glow(0, 0, R * 0.5, core, out * (1 - t) * 0.7, 1.8);
    // 雪花粒子：六角小星，边飘边转
    for (const f of c.flakes) {
      const age = (t - f.delay) / f.life;
      if (!(age >= 0 && age < 1)) continue;
      const r = R * f.rr * (0.3 + 0.7 * ease.outCubic(age));
      const x = Math.cos(f.a) * r, y = Math.sin(f.a) * r, al = Math.sin(age * Math.PI) * out;
      for (let j = 0; j < 3; j++) {
        const ang = f.spin * age + (j / 3) * Math.PI, ca = Math.cos(ang) * f.size, sa = Math.sin(ang) * f.size;
        s.line(x - ca, y - sa, x + ca, y + sa, 0.04, core, al, true);
      }
    }
  },
});

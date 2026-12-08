import {
  defineEffect, TAU, ease, smoothstep, clamp, mod, spawn,
  mix, scale, ramp,
} from '../../core/index.js';

// GID-084 能量新星：全屏径向冲击，多层能量壳、旋转光刺与星野同时铺开
export default defineEffect({
  id: 'exp.084',
  name: 'GID-084 能量新星',
  category: 'experimental',
  desc: '全屏径向能量新星：多层冲击壳持续外扩，旋转光刺与星野填满画面',
  loop: true,
  frames: 24,
  fps: 16,
  bleed: true,
  params: {
    color: '#7a5cff', core: '#eef4ff', accent: '#43e8ff',
    radius: 1.15, shells: 3, rays: 12, stars: 40,
  },
  schema: [
    { key: 'color', label: '新星色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'accent', label: '星野色', type: 'color' },
    { key: 'radius', label: '扩张半径', type: 'range', min: 0.7, max: 1.5, step: 0.01 },
    { key: 'shells', label: '能量壳层', type: 'int', min: 1, max: 5, step: 1 },
    { key: 'rays', label: '光刺数', type: 'int', min: 3, max: 24, step: 1 },
    { key: 'stars', label: '星野密度', type: 'int', min: 0, max: 80, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const n = clamp(Math.round(c.p.stars), 0, 80);
    c.stars = spawn(c.fork('stars'), n, (r) => ({
      x: r.range(-1.15, 1.15), y: r.range(-1.15, 1.15),
      s: r.range(0.012, 0.04), rate: r.int(1, 3),
      ph: r.range(0, TAU), rot: r.range(0, TAU),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), accent = c.color('accent');
    const R = clamp(Number(p.radius) || 1.15, 0.6, 1.6);
    const nSh = clamp(Math.round(p.shells), 1, 5);
    const nRay = clamp(Math.round(p.rays), 3, 24);
    const corePulse = 0.5 + 0.5 * Math.cos(t * TAU); // 首尾同值
    const spin = t * TAU;

    // 屏幕级底光
    s.glow(0, 0, R * 1.3, mix(col, accent, 0.3), 0.12 + 0.14 * corePulse, 2);
    s.ring(0, 0, R * 1.04, 0.008, mix(col, accent, 0.55), 0.12 + 0.08 * corePulse, 0.9);

    // 能量场：多层外扩壳 + 旋转光刺 + 核心
    s.eachIn(0, 0, R * 1.42, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R * 1.4) return;
      const ang = Math.atan2(y, x);
      let h = 0;
      for (let i = 0; i < nSh; i++) {
        const ph = mod(t + i / nSh, 1);
        const rr = R * (0.03 + 1.02 * ease.outCubic(ph));
        const a = (1 - smoothstep(0.35, 1, ph)) * smoothstep(0, 0.05, ph);
        if (a <= 0.002) continue;
        const w = 0.028 + 0.05 * (1 - ph);
        const wob = 0.016 * Math.sin(ang * nRay + spin * 2 + i * 1.7);
        const k = (d - rr - wob) / w;
        const ring = Math.exp(-k * k) * a;
        h += ring * (i === 0 ? 0.82 : 0.66);
        const tail = d < rr ? rr - d : -1;
        if (tail > 0 && tail < 0.14) h += a * 0.13 * (1 - tail / 0.14);
      }
      // 旋转光刺
      const ra = Math.pow(Math.max(0, Math.cos(ang * nRay - spin * 2)), 8);
      h += ra * Math.exp(-d * 1.6) * (0.12 + 0.3 * corePulse);
      // 核心
      h += Math.exp(-d * d * 22) * (0.35 + 0.9 * corePulse);
      if (h > 0) s.heatPx(px, py, h);
    });

    const nova = ramp([
      [0, scale(col, 0.2), 0],
      [0.18, scale(col, 0.62), 0.4],
      [0.45, col, 0.82],
      [0.72, mix(col, accent, 0.35), 1],
      [1, core, 1],
    ]);
    s.emit(nova, true);

    // 核心高光
    s.glow(0, 0, 0.1 + 0.16 * corePulse, mix(col, core, 0.6), 0.4 + 0.7 * corePulse, 1.9);
    s.glint(0, 0, 0.16 + 0.16 * corePulse, core, 0.35 + 0.5 * corePulse, spin, 0.1);

    // 星野闪烁
    for (let i = 0; i < c.stars.length; i++) {
      const st = c.stars[i];
      const tw = 0.5 + 0.5 * Math.sin(t * TAU * st.rate + st.ph);
      const a = 0.18 + 0.55 * tw;
      s.glint(st.x, st.y, st.s * (0.7 + 0.5 * tw), mix(accent, core, 0.35), a, st.rot + spin, 0.12);
      if (tw > 0.8) s.glow(st.x, st.y, st.s * 1.8, accent, (tw - 0.8) * 1.2, 1.8);
    }
  },
});

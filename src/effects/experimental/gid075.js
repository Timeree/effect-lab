import { defineEffect, TAU, fract, smoothstep, mix, hash2, sdNgon, spawn } from '../../core/index.js';

// 闪烁重组：方块构成的符号在圆 / 方 / 三角之间变形，块面不断闪断、错位
export default defineEffect({
  id: 'exp.075',
  name: 'GID-075 闪烁重组',
  category: 'experimental',
  desc: '方块拼成的符号在圆、方、三角之间连续变形，块面闪烁、错位、短暂散开再重组',
  loop: true,
  fps: 14,
  frames: 18,
  params: { color: '#ff5cc8', color2: '#8a6bff', core: '#ffffff', cell: 13, morph: 1 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'color2', label: '副色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'cell', label: '块数', type: 'int', min: 8, max: 18, step: 1 },
    { key: 'morph', label: '变形强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.3 },
  init(c) {
    // 从符号上剥落、向外漂移的方块碎片
    c.frags = spawn(c.fork('frags'), 16, (r) => ({
      a: r.angle(), rr: r.range(0.5, 0.72), out: r.range(0.1, 0.42),
      ph: r.next(), size: r.range(0.5, 1.15), tint: r.next(), tw: r.next(),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), col2 = c.color('color2'), core = c.color('core');
    const N = Math.max(8, Math.min(18, Math.round(p.cell)));
    const cs = 1.32 / N;
    const seed = c.rng.seed;
    const morph = Math.max(0, Math.min(1, p.morph));
    // 圆 → 方 → 三角 → 圆：t=0 与 t=1 都落回圆形
    const q = t * 3;
    const seg = Math.floor(q) % 3;
    const f = smoothstep(0, 1, q - Math.floor(q));
    const shapes = [
      (x, y) => Math.hypot(x, y) - 0.55,
      (x, y) => Math.max(Math.abs(x), Math.abs(y)) - 0.47,
      (x, y) => sdNgon(x, y, 3, 0.92, -Math.PI / 2),
    ];
    const rot = 0.14 * Math.sin(t * TAU * 2);
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const sdf = (x, y) => {
      const xr = x * ca - y * sa, yr = x * sa + y * ca;
      const d0 = shapes[seg](xr, yr), d1 = shapes[(seg + 1) % 3](xr, yr);
      return d0 + (d1 - d0) * f * morph;
    };
    const beat = 0.5 + 0.5 * Math.sin(t * TAU * 2);
    s.glow(0, 0, 0.78, col2, 0.14 + beat * 0.08, 2);
    for (let gy = 0; gy < N; gy++) {
      for (let gx = 0; gx < N; gx++) {
        const x = -0.66 + (gx + 0.5) * cs;
        const y = -0.66 + (gy + 0.5) * cs;
        const h = hash2(gx, gy, seed);
        const h2 = hash2(gx, gy, seed + 41);
        const sd = sdf(x, y);
        const flick = 0.5 + 0.5 * Math.sin(t * TAU * 2 + h * TAU * 2);
        const stray = sd > 0 && sd < 0.1 && h2 < 0.16 * flick; // 边缘游走的碎块
        if (sd >= 0 && !stray) continue;
        const edge = sd > -0.08;
        const jitter = 0.02 * Math.sin(t * TAU * 3 + h * TAU * 2);
        const ox = Math.cos(h * TAU) * jitter;
        const oy = Math.sin(h * TAU) * jitter;
        const size = cs * (0.78 + 0.18 * flick);
        const a = (sd < 0 ? (0.38 + 0.42 * flick) * (edge ? 1 : 0.7) : 0.26 * flick);
        if (a < 0.02) continue;
        const tint = mix(col, col2, h2 * 0.75);
        const hot = mix(tint, core, edge ? 0.65 : 0.1 + 0.2 * h);
        s.rect(x + ox, y + oy, size, size, hot, a, true);
        if (edge && h > 0.55) s.rect(x + ox, y + oy, size * 0.32, size * 0.32, core, a * 0.7, true);
      }
    }
    // 逐帧扫描故障带：一条被横向推歪的亮线
    const gp = c.rngAt((c.frame | 0) * 13 + 3);
    const gy = (gp.next() * 2 - 1) * 0.62;
    const goff = (gp.next() - 0.5) * 0.16;
    const gw = 0.42 + gp.next() * 0.36;
    s.line(-gw + goff, gy, gw + goff, gy, 0.028, core, 0.06 + 0.12 * gp.next(), true, 0.35);
    // 变形切换瞬间溅出的碎光射线
    const edgeF = Math.min(f, 1 - f);
    const burst = 1 - smoothstep(0, 0.14, edgeF);
    if (burst > 0.01) {
      for (let i = 0; i < 7; i++) {
        const a = i * (TAU / 7) + t * TAU;
        const r0 = 0.54, r1 = 0.62 + 0.22 * burst;
        s.line(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1,
          0.012, mix(col, core, 0.5), burst * 0.28, true, 0.7);
      }
    }
    // 脱落的方块碎片：边飘边闪，最后淡出
    for (const g of c.frags) {
      const u = fract(t + g.ph);
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const a = g.a + 0.16 * Math.sin((u * 2 + g.tw) * TAU);
      const rr = g.rr + g.out * u;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const tw = 0.45 + 0.55 * Math.sin((u * 3 + g.tw) * TAU);
      const size = cs * g.size * (0.7 + 0.4 * (1 - u));
      const al = fade * tw * 0.55;
      if (al < 0.02) continue;
      s.rect(x, y, size, size, mix(col, col2, g.tint), al, true);
      if (tw > 0.8) s.rect(x, y, size * 0.35, size * 0.35, core, al * 0.65, true);
    }
    s.glint(0, 0, 0.13 + 0.05 * beat, core, 0.55 + 0.35 * beat, t * TAU);
  },
});

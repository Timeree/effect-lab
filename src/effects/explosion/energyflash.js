import { defineEffect, TAU, spawn, eachParticle, mix, clamp, smoothstep, ease } from '../../core/index.js';

// 能量爆闪：一点骤然炸开成刺目白光与放射光针，火星四射后快速收敛
export default defineEffect({
  id: 'explosion.energyflash',
  name: '能量爆闪',
  category: 'explosion',
  desc: '一点骤然炸开成刺目白光与放射光针，火星四射后快速收敛',
  loop: false,
  fps: 20,
  frames: 10,
  params: { color: '#7cf0ff', core: '#ffffff', accent: '#ff5ca8', rays: 16, length: 0.8, sparks: 18, shock: 0.7 },
  schema: [
    { key: 'color', label: '光爆色', type: 'color' },
    { key: 'core', label: '白芯色', type: 'color' },
    { key: 'accent', label: '光针副色', type: 'color' },
    { key: 'rays', label: '光针数', type: 'int', min: 4, max: 28, step: 1 },
    { key: 'length', label: '光针长度', type: 'range', min: 0.3, max: 1, step: 0.01 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'shock', label: '冲击环', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.35 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 30, (r) => {
      const a = r.angle(), v = r.range(0.25, 0.9);
      return { delay: r.range(0, 0.1), life: r.range(0.5, 0.85), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.2, g: 0.2, size: r.range(0.012, 0.03), dir: a };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const L = clamp(p.length, 0.2, 1.1);
    const fr = c.rngAt(c.frame * 59 + 3);
    // 闪光包络：快速点亮 → 衰减，并保留一段柔和余晖
    const flash = smoothstep(0, 0.1, t) * (1 - smoothstep(0.14, 0.5, t));
    const after = Math.pow(1 - t, 2.2);
    const lit = Math.max(flash, after * 0.5);
    const glowR = 0.12 + ease.outCubic(clamp(t / 0.5)) * 0.75;
    if (lit > 0.01) {
      s.glow(0, 0, glowR * 1.6, col, lit * 0.75, 2);
      s.glow(0, 0, glowR * 0.7, core, lit * 0.85, 2.2);
      if (flash > 0.01) s.disc(0, 0, glowR * 0.35 * flash, mix(core, col, 0.3), flash, 0.7, true);
    }
    // 中心余烬：贯穿整段，避免后程空掉
    s.glow(0, 0, 0.09 + 0.16 * after, mix(col, acc, 0.3), after * 0.5, 2.2);
    // 放射光针：长度随闪光、逐帧抖动
    const nr = Math.round(clamp(p.rays, 4, 28));
    const rev = ease.outCubic(clamp(t / 0.55));
    for (let i = 0; i < nr; i++) {
      const a = (i / nr) * TAU + t * TAU * 0.25 + (fr.next() - 0.5) * 0.05;
      const len = L * (0.3 + 0.7 * rev) * (0.75 + 0.5 * fr.next()) * (0.55 + 0.45 * after + 0.55 * flash);
      const x0 = Math.cos(a) * 0.03, y0 = Math.sin(a) * 0.03;
      const x1 = Math.cos(a) * len, y1 = Math.sin(a) * len;
      const al = lit * (0.5 + 0.5 * fr.next());
      if (al <= 0.02) continue;
      s.line(x0, y0, x1, y1, 0.03, i % 2 ? acc : col, al * 0.6, true, 0.7);
      s.line(x0, y0, x1 * 0.7, y1 * 0.7, 0.012, core, al * 0.8, true, 0.6);
    }
    // 中心星芒
    s.glint(0, 0, 0.2 * (0.4 + lit), core, lit * 1.0, t * TAU);
    // 冲击环
    const sh = clamp(p.shock);
    if (sh > 0.01) {
      const u = clamp((t - 0.05) / 0.7);
      if (u > 0 && u < 1) {
        s.ring(0, 0, 0.08 + ease.outCubic(u) * 0.85, 0.05 * (1 - u) + 0.01, col, sh * Math.pow(1 - u, 2) * 0.7, 0.7);
        s.ring(0, 0, 0.05 + ease.outCubic(u) * 0.6, 0.02, core, sh * Math.pow(1 - u, 2) * 0.5, 0.7);
      }
    }
    // 火星
    const n = Math.round(clamp(p.sparks, 0, 30));
    for (let i = 0; i < n; i++) {
      const q = c.sparks[i];
      const age = clamp((t - q.delay) / q.life);
      if (age <= 0 || age >= 1) continue;
      const x = q.vx * age * (1 - q.drag * age * 0.3);
      const y = q.vy * age + q.g * age * age;
      const al = Math.pow(1 - age, 1.8);
      if (al <= 0.02) continue;
      s.line(x - Math.cos(q.dir) * 0.06, y - Math.sin(q.dir) * 0.06, x, y, q.size * 0.55, i % 3 ? col : acc, al * 0.6, true);
      s.glow(x, y, q.size * 1.5, col, al * 0.5, 2);
      if (al > 0.3) s.glint(x, y, q.size * 0.9, core, al * 0.8, q.dir);
    }
  },
});

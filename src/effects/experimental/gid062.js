import { defineEffect, TAU, clamp, fract, mix, energyRamp, spawn } from '../../core/index.js';

// GID-062 燃烧：角色身上持续窜起的火舌，底部焦热、顶端飘散火星
export default defineEffect({
  id: 'exp.062',
  name: 'GID-062 燃烧',
  category: 'experimental',
  desc: '角色身上持续燃烧：火舌沿身体上窜、底部炽热发亮，顶端不断飘出火星',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#ff6a1f', core: '#fff3b0', radius: 0.5, height: 1.15, intensity: 1.05, embers: 12 },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '焰心色', type: 'color' },
    { key: 'radius', label: '火焰宽度', type: 'range', min: 0.25, max: 0.7, step: 0.01 },
    { key: 'height', label: '火焰高度', type: 'range', min: 0.7, max: 1.5, step: 0.01 },
    { key: 'intensity', label: '强度', type: 'range', min: 0.4, max: 2, step: 0.01 },
    { key: 'embers', label: '火星数', type: 'range', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.32 },
  init(c) {
    c.embers = spawn(c.fork('embers'), Math.round(c.p.embers), (r) => ({
      ph: r.next(),
      x: r.range(-0.5, 0.5),
      rise: r.range(0.55, 1.05),
      amp: r.range(0.02, 0.09),
      sw: r.int(1, 2),
      size: r.range(0.02, 0.05),
      tw: r.next(),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = clamp(p.radius, 0.2, 0.8), H = clamp(p.height, 0.6, 1.6);
    const I = clamp(p.intensity, 0.2, 2), P = 4;
    const base = 0.62; // 火焰根部
    const ramp = energyRamp(col, core, 0.25);
    // 底部焦热辉光
    s.glow(0, base, R * 1.25, mix(col, [0.25, 0.03, 0], 0.55), 0.4 * I, 1.7);
    // 火焰主体：三束高低错落的火舌，两层滚动噪声，整数周期保证无缝
    const addFlame = (cx, wm, hm, ph) => {
      const hh = H * hm;
      s.eachIn(cx, base - hh * 0.5, hh * 0.65 + 0.12, (x, y, px, py) => {
        const u = (base - y) / hh; // 0 根部 → 1 顶端
        if (!(u > -0.1 && u < 1.12)) return;
        const w = R * wm * (1 - 0.45 * clamp(u)) * (0.78 + 0.22 * Math.sin(u * 3.1 - t * TAU * 2 + ph));
        if (w <= 0.01) return;
        const sway = Math.sin(y * 3.4 - t * TAU * 2 + ph) * 0.05 * (0.4 + clamp(u));
        const dx = Math.abs(x - cx - sway) / w;
        if (dx >= 1) return;
        const n = noise.pfbm2((x - cx) * 3.4 + 7 + ph, y * 2.2 + t * P, P, 3);
        const st = noise.pfbm2((x - cx) * 7.1 + 3, y * 1.6 + t * P * 2, P, 2);
        const vert = Math.pow(clamp((u + 0.1) / 0.22), 1.4) * (1 - Math.pow(clamp((u - 0.62) / 0.5), 1.6));
        const h = Math.pow(1 - dx, 1.35) * (0.35 + 1.05 * n) * (0.5 + 0.7 * st) * Math.max(0, vert) * I * 0.8;
        if (h > 0.02) s.heatPx(px, py, h);
      });
    };
    addFlame(0, 1, 1, 0);
    addFlame(-0.42, 0.62, 0.62, 1.7);
    addFlame(0.42, 0.6, 0.74, 3.9);
    s.emit(ramp);
    // 明亮根部与顶部游离火舌
    s.glow(0, base - 0.06, 0.22 * R + 0.06, mix(col, core, 0.4), 0.5 * I, 1.8);
    const tip = base - H;
    const tipFlick = 0.5 + 0.5 * Math.sin(t * TAU * 2 + 1.3);
    s.glow(0, tip + 0.12, 0.16, mix(col, core, 0.55), 0.18 * tipFlick * I, 1.7);
    // 火星：每个循环上升一次并闪烁
    for (const e of c.embers) {
      const u = fract(t + e.ph);
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const x = e.x * (1 - 0.25 * u) + Math.sin((u * e.sw + e.tw) * TAU) * e.amp;
      const y = base - 0.15 - u * e.rise * H;
      const tw = 0.55 + 0.45 * Math.sin(u * TAU * 2 + e.tw * TAU);
      const a = fade * tw;
      s.line(x, y + e.size * 1.6, x, y, e.size * 0.8, col, a * 0.55, true, 0.8, 0.6);
      s.glow(x, y, e.size * 2.6, mix(col, core, 0.35), a * 0.5, 1.7);
      s.glint(x, y, e.size * 1.6, core, a * 0.8, e.tw * TAU, 0.16);
    }
  },
});

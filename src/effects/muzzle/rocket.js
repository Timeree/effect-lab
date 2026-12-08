import { defineEffect, clamp, ease, smoothstep, energyRamp, spawn } from '../../core/index.js';

// 火箭发射：点火尾焰 + 向两侧翻滚的烟团
export default defineEffect({
  id: 'muzzle.rocket',
  name: '火箭发射',
  category: 'muzzle',
  desc: '火箭发射点火：尾焰喷出，烟团向两侧翻滚扩散并消散',
  fps: 20,
  frames: 14,
  params: { color: '#ff8a2a', core: '#fff3c4', smoke: '#a8adb8', length: 0.8, smokeAmount: 0.7 },
  schema: [
    { key: 'color', label: '尾焰色', type: 'color' },
    { key: 'core', label: '焰心色', type: 'color' },
    { key: 'smoke', label: '烟色', type: 'color' },
    { key: 'length', label: '尾焰长度', type: 'range', min: 0.3, max: 1.2, step: 0.01 },
    { key: 'smokeAmount', label: '烟量', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.25 },
  init(c) {
    c.puffs = spawn(c.fork('puffs'), Math.round(16 * c.p.smokeAmount), (r, i) => ({
      side: i % 2 ? 1 : -1, a: r.range(0.45, 1.25), d: r.range(0.25, 0.62), w: r.range(0.09, 0.17), delay: r.range(0, 0.25), seed: r.range(0, 9),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), smoke = c.color('smoke');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口：画面中心偏左，随方向旋转
    const fire = (0.35 + 0.65 * smoothstep(0, 0.1, t)) * (1 - smoothstep(0.4, 0.85, t));
    // 烟团：向两侧翻滚扩散
    for (const q of c.puffs) {
      const age = clamp((t - q.delay) / (0.98 - q.delay));
      if (age <= 0) continue;
      const a = dir + q.side * q.a, d = 0.08 + q.d * ease.outCubic(age);
      s.puff(ox + Math.cos(a) * d, oy + Math.sin(a) * d, q.w * (0.55 + 0.75 * age), smoke, (1 - age) * (1 - age) * 0.85 * Math.min(1, p.smokeAmount * 1.4), 0.45, q.seed + age * 1.5, 0.35);
    }
    // 尾焰：先张开再收尖，带激波菱形
    const L = p.length * (0.35 + 0.65 * smoothstep(0, 0.25, t)) * (0.92 + 0.08 * Math.sin(t * 60));
    const W = 0.1;
    s.each((x, y, px, py) => {
      const rx = x - ox, ry = y - oy;
      const al = rx * cd + ry * sd, u = al / L;
      if (u <= 0 || u >= 1) return;
      const ac = -rx * sd + ry * cd;
      const n = noise.n2(al * 6 - t * 30, ac * 9 + 4);
      const w = W * (0.5 + 0.9 * u) * Math.pow(1 - u, 0.6);
      const e = Math.abs(ac) / (w * (0.75 + 0.5 * n) + 1e-4);
      if (e >= 1) return;
      const dia = 0.5 + 0.5 * Math.cos(al * 26 - t * 20);
      s.heatPx(px, py, Math.pow(1 - e, 1.1) * (0.5 + 0.5 * dia + 0.5 * n) * fire * 1.5);
    });
    s.heatGlow(ox, oy, 0.15, 1.6 * fire, 1);
    s.emit(energyRamp(col, core));
    if (fire > 0.04) s.glow(ox + cd * 0.1, oy + sd * 0.1, 0.5, col, 0.45 * fire, 2);
  },
});

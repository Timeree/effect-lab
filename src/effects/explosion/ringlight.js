import { defineEffect, TAU, spawn, mix, clamp, ease } from '../../core/index.js';

// 环形光爆：多重光环向外炸开，环缘带放射光刺与飞散光屑
export default defineEffect({
  id: 'explosion.ringlight',
  name: '环形光爆',
  category: 'explosion',
  desc: '多重光环向外炸开，环缘带放射光刺与飞散光屑',
  loop: false,
  fps: 18,
  frames: 12,
  params: { color: '#7cf0ff', core: '#ffffff', accent: '#ffd866', rings: 3, radius: 0.85, rays: 12, sparks: 20 },
  schema: [
    { key: 'color', label: '光环色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '光刺色', type: 'color' },
    { key: 'rings', label: '光环层数', type: 'int', min: 1, max: 4, step: 1 },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.4, max: 1, step: 0.01 },
    { key: 'rays', label: '光刺数', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'sparks', label: '光屑数', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.35 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 30, (r) => ({
      a: r.angle(), ph: r.range(0, 1), sp: r.range(0.5, 1.0), sz: r.range(0.012, 0.03), b: r.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const Rm = clamp(p.radius, 0.3, 1.1);
    const fr = c.rngAt(c.frame * 73 + 5);
    const nr = Math.round(clamp(p.rings, 1, 4));
    const fade = 1 - t;
    // 中心余晖
    s.glow(0, 0, 0.12 + 0.3 * (1 - t), col, 0.5 * Math.pow(fade, 2), 2);
    // 多重光环：彼此错开相位
    for (let k = 0; k < nr; k++) {
      const u = clamp((t - k * 0.05) / (0.75 + k * 0.04));
      if (!(u > 0 && u < 1)) continue;
      const rr = 0.05 + ease.outCubic(u) * Rm * (1 - k * 0.12);
      const w = (0.06 - k * 0.01) * (1 - 0.4 * u) + 0.012;
      const al = Math.pow(1 - u, 2) * (0.8 - k * 0.15);
      s.ring(0, 0, rr, w, col, al, 0.7);
      s.ring(0, 0, rr, w * 0.45, core, al * 0.8, 0.7);
      // 环缘放射光刺
      const rayN = Math.round(clamp(p.rays, 0, 24));
      for (let i = 0; i < rayN; i++) {
        const a = (i / rayN) * TAU + k * 0.4 + t * TAU * 0.2;
        const len = w * 4 + 0.03 + 0.06 * (0.5 + 0.5 * fr.next());
        s.line(Math.cos(a) * rr, Math.sin(a) * rr, Math.cos(a) * (rr + len), Math.sin(a) * (rr + len), 0.014, i % 2 ? acc : col, al * 0.6, true, 0.8);
      }
    }
    // 中心星芒
    s.glint(0, 0, 0.16 * (0.4 + fade), core, fade * 0.9, t * TAU);
    // 飞散光屑
    const n = Math.round(clamp(p.sparks, 0, 30));
    for (let i = 0; i < n; i++) {
      const e = c.sparks[i];
      const u = (t * e.sp + e.ph) % 1;
      const rr = 0.04 + u * Rm * 1.05;
      const x = Math.cos(e.a) * rr, y = Math.sin(e.a) * rr;
      const al = Math.sin(u * Math.PI) * e.b * fade;
      if (al <= 0.02) continue;
      const x2 = Math.cos(e.a) * (rr - 0.05), y2 = Math.sin(e.a) * (rr - 0.05);
      s.line(x2, y2, x, y, e.sz * 0.7, mix(col, acc, 0.4), al * 0.6, true, 0.8);
      s.glow(x, y, e.sz * 1.4, col, al * 0.45, 2);
    }
  },
});

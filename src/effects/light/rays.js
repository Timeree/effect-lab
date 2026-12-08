import { defineEffect, TAU, spawn, clamp, mod, mix } from '../../core/index.js';

// 放射光芒：从中心向外的体积光束，长短不一并缓慢旋转
// 增强：噪声域扭曲让光束像火焰般摆动、每组光束逐帧明灭、火星碎屑与跳变的核心。

const tP = 2;

export default defineEffect({
  id: 'light.rays',
  name: '放射光芒',
  category: 'light',
  desc: '从中心射出的体积光束，被湍流扭曲、逐帧摇曳明灭，带飞散火星，可循环',
  loop: true,
  fps: 14,
  params: { color: '#ffd27a', core: '#ffffff', rays: 5, intensity: 1, length: 0.95, twist: 0.5, sparks: 10, turb: 0.6 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'rays', label: '光芒组数', type: 'range', min: 3, max: 7, step: 1 },
    { key: 'intensity', label: '强度', type: 'range', min: 0.2, max: 2, step: 0.01 },
    { key: 'length', label: '长度', type: 'range', min: 0.3, max: 1, step: 0.01 },
    { key: 'twist', label: '扭曲', type: 'range', min: 0, max: 2, step: 0.01 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 20, step: 1 },
    { key: 'turb', label: '湍流强度', type: 'range', min: 0, max: 1.2, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.7, bloom: 0.3 },
  init(c) {
    c.spark = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => ({
      a: r.angle(), w: r.int(1, 3), r0: r.range(0.22, 0.72), f: r.int(1, 2), ph: r.range(0, 1),
      size: r.range(0.007, 0.018), b: r.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame); // 每帧独立：每组光束/火星逐帧跳动
    const flick = 0.88 + 0.24 * fr.next();
    const turb = clamp(p.turb, 0, 1.2);
    const n = Math.min(7, Math.max(3, Math.round(p.rays)));
    const rot = (t * TAU) / n; // 每个循环转过一个对称周期 → 无缝
    const tw = p.twist * 0.35;
    const breath = 1 + 0.025 * Math.sin(TAU * 2 * t);
    const n2 = n * 2 + 1;
    const rot2 = -(t * TAU) / n2; // 快速反向内层
    const wing = new Array(n);
    for (let i = 0; i < n; i++) wing[i] = 0.5 + 0.85 * fr.next();
    const hx = (noise.n3(Math.cos(t * TAU) * 2.4 + 3.1, Math.sin(t * TAU) * 2.4 + 3.1, 5.3) - 0.5) * 0.04;
    const hy = (noise.n3(Math.cos(t * TAU) * 2.4 + 7.7, Math.sin(t * TAU) * 2.4 + 1.9, 2.6) - 0.5) * 0.04;

    s.each((x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > 1.02 || d < 0.01) return;
      // 湍流扭曲角度与半径：光束蠕动而非刚体旋转
      const w1 = noise.pfbm2(x * 2.8 + 9.3, y * 2.8 - t * tP, tP, 3) - 0.5;
      const w2 = noise.pfbm2(x * 2.8 + 2.7, y * 2.8 + t * tP, tP, 3) - 0.5;
      const dd = d + w2 * 0.08 * turb;
      const a = Math.atan2(y, x) + (w1 * 0.6 + w2 * 0.22) * turb + rot + tw * dd;
      // 在圆上取噪声 → 角度方向天然周期；乘 n 后以 2π/n 为周期
      const u = Math.cos(a * n) * 1.4 + 7, v = Math.sin(a * n) * 1.4 + 7;
      const ray = Math.pow(noise.n2(u, v), 3) * 3.2;
      const len = p.length * (0.3 + 0.7 * noise.n2(u + 11, v + 5));
      const gi = Math.floor(mod(a, TAU) / (TAU / n)) % n;
      const gk = wing[gi];
      const f = Math.max(0, 1 - dd / (len * breath));
      // 快速反向的内层细光束
      const inner = Math.pow(Math.max(0, Math.cos((a + rot2) * n2)), 16);
      const fi = Math.max(0, 1 - dd / (len * 0.6 * breath));
      const v2 = (ray * f * (0.35 + 0.65 * f) + inner * fi * fi * 0.3) * p.intensity * (0.82 + 0.18 * Math.sin(t * TAU * 2 + d * 9)) * gk * flick;
      if (v2 > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v2));
      const k = (f * f * f * Math.min(1, ray) * 0.5 + inner * fi * fi * fi * 0.18) * p.intensity * gk * flick;
      if (k > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, k));
    });

    // 飞散火星：径向伸缩 + 整数圈轨道 + 短拖尾 + 逐帧明灭
    for (const sp of c.spark) {
      const a = sp.a + t * TAU * sp.w;
      const rr = sp.r0 * (0.6 + 0.4 * Math.sin(TAU * (sp.f * t + sp.ph)));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const fl = 0.2 + 1.05 * fr.next();
      const c2 = mix(col, core, 0.5);
      s.line(x, y, Math.cos(a - 0.09 * sp.w) * rr, Math.sin(a - 0.09 * sp.w) * rr, sp.size, c2, clamp(sp.b * fl * 0.75, 0, 1), true, 0.6);
      if (fl > 0.95) s.glint(x, y, 0.026, core, 0.4 * fl, a);
    }

    // 跳动的核心
    s.glow(hx, hy, 0.22, core, 0.85 * p.intensity * flick, 2);
    s.glint(hx, hy, 0.09, core, (0.4 + 0.4 * fr.next()) * p.intensity, fr.angle());
  },
});

import { defineEffect, TAU, spawn, clamp, mod, mix } from '../../core/index.js';

// 脉冲光晕：呼吸式能量光球 + 缓慢旋转的放射光
// 增强：域扭曲让光球边缘蠕动、每帧随机的光束明灭与边缘高光、反向内层、绕行火花。

const tP = 2;

export default defineEffect({
  id: 'light.pulse',
  name: '脉冲光晕',
  category: 'light',
  desc: '呼吸式能量光球，带被湍流扭曲的放射光芒、逐帧跳动的光束与绕行火花，可循环',
  loop: true,
  fps: 16,
  params: { color: '#4dc8ff', core: '#ffffff', radius: 0.6, pulse: 0.4, rays: 8, ray: 0.7, sparks: 8, turb: 0.55 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.2, max: 0.8, step: 0.01 },
    { key: 'pulse', label: '脉动', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'rays', label: '光芒数', type: 'range', min: 0, max: 24, step: 1 },
    { key: 'ray', label: '光芒强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'sparks', label: '火花数', type: 'int', min: 0, max: 20, step: 1 },
    { key: 'turb', label: '湍流强度', type: 'range', min: 0, max: 1.2, step: 0.01 },
  ],
  post: { levels: 10, dither: 0.6, bloom: 0.3 },
  init(c) {
    c.spark = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => ({
      a: r.angle(), w: r.int(1, 3), r0: r.range(0.75, 1.2), f: r.int(1, 2), ph: r.range(0, 1),
      size: r.range(0.008, 0.02), b: r.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame); // 每帧独立：光束/高光逐帧跳动
    const flick = 0.86 + 0.3 * fr.next();
    const seed = c.rngAt(0);
    const beat = Math.sin(t * TAU + seed.next() * TAU);
    const R = p.radius * (1 + p.pulse * 0.16 * beat);
    const k = 1 + p.pulse * 0.3 * beat;
    const n = Math.max(0, Math.min(24, Math.round(p.rays)));
    const rot = seed.angle() + (n > 0 ? (t * TAU) / n : 0); // 一个循环只转一个对称周期 → 无缝
    const n2 = n * 2 + 3;
    const rot2 = n > 0 ? -(t * TAU) / n2 : 0;
    const turb = clamp(p.turb, 0, 1.2);
    const RR = R * 1.6;
    const hotA = fr.angle();
    // 每组光束的逐帧亮度（离散跳变）
    const wing = new Array(n);
    for (let i = 0; i < n; i++) wing[i] = 0.55 + 0.8 * fr.next();

    s.eachIn(0, 0, RR, (x, y, px, py) => {
      const w1 = noise.pfbm2(x * 2.6 + 1.1, y * 2.6 - t * tP, tP, 3) - 0.5;
      const w2 = noise.pfbm2(x * 2.6 + 6.3, y * 2.6 + t * tP, tP, 3) - 0.5;
      const xx = x + w1 * 0.18 * turb;
      const yy = y + w2 * 0.18 * turb;
      const d = Math.hypot(xx, yy);
      const a = Math.atan2(yy, xx);
      const f = Math.max(0, 1 - d / R);
      let v = f * f * k;
      if (n > 0) {
        const gi = Math.floor(mod(a + rot, TAU) / (TAU / n)) % n;
        const ray = Math.pow(Math.max(0, Math.cos((a + rot) * n)), 10);
        v += ray * p.ray * 0.55 * Math.max(0, 1 - d / RR) * (0.35 + 0.65 * f) * wing[gi];
        // 快速反向的内层细节
        const inner = Math.pow(Math.max(0, Math.cos((a + rot2) * n2)), 14);
        v += inner * p.ray * 0.16 * Math.max(0, 1 - d / (R * 0.75)) * (0.3 + 0.7 * f);
        // 逐帧跳变的边缘高光（弱化，由外侧弧段补强）
        const rim = Math.exp(-Math.pow((d - R) / 0.06, 2)) * Math.pow(0.5 + 0.5 * Math.cos(a - hotA), 6);
        v += rim * 0.16;
      }
      v *= flick;
      if (v > 0.004) s.addPx(px, py, col[0], col[1], col[2], v);
      const cc = f * f * f * f * k * flick;
      if (cc > 0.004) s.addPx(px, py, core[0], core[1], core[2], cc * 0.9);
    });

    // 逐帧跳变的边缘电弧：几段短弧随机换位/换长，让轮廓"噼啪"跳动
    if (n > 0) {
      const nArc = 2 + fr.int(0, 2);
      for (let i = 0; i < nArc; i++) {
        const a0 = fr.angle();
        const span = fr.range(0.25, 0.85);
        const al = (0.3 + 0.4 * fr.next()) * flick;
        const rr = R * (0.97 + 0.05 * fr.next());
        const wd = 0.018 + 0.016 * fr.next();
        s.arc(0, 0, rr, wd, a0, a0 + span, col, al, 0.55);
        s.arc(0, 0, rr, wd * 0.4, a0 + 0.03, a0 + span * 0.85, core, al * 0.65, 0.55);
      }
    }

    // 绕行火花：整数圈轨道 + 短拖尾 + 逐帧闪烁
    for (const sp of c.spark) {
      const a = sp.a + t * TAU * sp.w;
      const rr = R * sp.r0 + 0.03 * Math.sin(TAU * (sp.f * t + sp.ph));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const fl = 0.2 + 1.05 * fr.next();
      const c2 = mix(col, core, 0.55);
      s.line(x, y, Math.cos(a - 0.18 * sp.w) * rr, Math.sin(a - 0.18 * sp.w) * rr, sp.size, c2, clamp(sp.b * fl * 0.85, 0, 1), true, 0.6);
      if (fl > 0.92) s.glint(x, y, 0.032, core, 0.5 * fl, a);
    }
  },
});

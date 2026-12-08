import { defineEffect, TAU, spawn, clamp, mod, mix } from '../../core/index.js';

// GID-001 星核脉冲 —— 「脉冲光晕」(light.pulse) 的炫酷增强版：
// 保留呼吸光球与旋转光芒，叠加反向副色光芒、域扭曲、每帧随机爆闪的芒刺、
// 脉动冲击环、绕行/喷溅星屑与多层辉光核心。整周期旋转 + 整数噪声位移 → 循环无缝。

const tP = 2;

export default defineEffect({
  id: 'light.starpulse',
  name: '星核脉冲',
  category: 'light',
  desc: '增强版脉冲光晕：被湍流扭曲的双层反向光芒、逐帧爆闪芒刺、脉动冲击环与绕行星屑',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#4dc8ff', core: '#ffffff', accent: '#ff5ca8', radius: 0.52, pulse: 0.5, rays: 8, ray: 0.85, orbits: 3, rings: 2, sparks: 12, turb: 0.6 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'accent', label: '副色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.2, max: 0.8, step: 0.01 },
    { key: 'pulse', label: '脉动', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'rays', label: '光芒数', type: 'range', min: 0, max: 24, step: 1 },
    { key: 'ray', label: '光芒强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'orbits', label: '绕行星屑', type: 'int', min: 0, max: 6, step: 1 },
    { key: 'rings', label: '冲击环', type: 'int', min: 0, max: 4, step: 1 },
    { key: 'sparks', label: '喷溅星屑', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'turb', label: '湍流强度', type: 'range', min: 0, max: 1.2, step: 0.01 },
  ],
  post: { levels: 10, dither: 0.6, bloom: 0.35 },
  init(c) {
    c.spark = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => ({
      a: r.angle(), w: r.int(1, 4), r0: r.range(0.5, 1.05), f: r.int(1, 3), ph: r.range(0, 1),
      size: r.range(0.008, 0.022), b: r.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame); // 每帧独立：亮度/芒刺逐帧跳动
    const flick = 0.8 + 0.4 * fr.next();
    const turb = clamp(p.turb, 0, 1.2);
    const ph = c.rngAt(0).angle(); // 种子决定的相位
    const beat = Math.sin(t * TAU + ph);
    const R = p.radius * (1 + p.pulse * 0.16 * beat);
    const k = 1 + p.pulse * 0.3 * beat;
    const n = Math.max(0, Math.round(p.rays));
    const n2 = n * 2 + 4;
    const rot1 = n > 0 ? (t * TAU) / n : 0; // 一个循环恰好转过一个对称周期 → 无缝
    const rot2 = n > 0 ? -(t * TAU) / n2 : 0; // 反向旋转
    const RR = R * 1.9;
    const hotIdx = n > 0 ? fr.int(0, n - 1) : 0;
    const flareAng = n > 0 ? (hotIdx / n) * TAU - rot1 : 0;
    const cgx = (noise.n3(Math.cos(t * TAU) * 2.2 + 5.3, Math.sin(t * TAU) * 2.2 + 5.3, 2.1) - 0.5) * 0.03;
    const cgy = (noise.n3(Math.cos(t * TAU) * 2.2 + 1.9, Math.sin(t * TAU) * 2.2 + 8.3, 6.7) - 0.5) * 0.03;

    s.glow(cgx, cgy, R * 2.15, col, 0.11 * k * (0.7 + 0.3 * beat) * flick, 1.4);
    s.eachIn(0, 0, RR, (x, y, px, py) => {
      const w1 = noise.pfbm2(x * 2.4 + 3.1, y * 2.4 - t * tP, tP, 3) - 0.5;
      const w2 = noise.pfbm2(x * 2.4 + 8.7, y * 2.4 + t * tP, tP, 3) - 0.5;
      const xx = x + w1 * 0.14 * turb;
      const yy = y + w2 * 0.14 * turb;
      const d = Math.hypot(xx, yy);
      const f = Math.max(0, 1 - d / R);
      let v = f * f * 0.85 * k;
      let va = 0;
      if (n > 0) {
        const a = Math.atan2(yy, xx);
        const ray1 = Math.pow(Math.max(0, Math.cos((a + rot1) * n)), 8);
        const ray2 = Math.pow(Math.max(0, Math.cos((a + rot2) * n2)), 14);
        v += ray1 * p.ray * 0.68 * Math.max(0, 1 - d / RR) * (0.35 + 0.65 * f);
        va = ray2 * p.ray * 0.42 * Math.max(0, 1 - (d / RR) * 1.15) * (0.3 + 0.7 * f);
        // 逐帧随机选一根芒刺爆闪：边缘高光跳变
        const da = Math.abs(mod(a - flareAng + Math.PI, TAU) - Math.PI);
        const flare = Math.pow(Math.max(0, 1 - da / 0.3), 3);
        v += flare * p.ray * 0.62 * Math.max(0, 1 - d / RR) * (0.3 + 0.7 * f);
      }
      v *= flick;
      va *= flick;
      if (v > 0.004) s.addPx(px, py, col[0], col[1], col[2], v);
      if (va > 0.004) s.addPx(px, py, acc[0], acc[1], acc[2], va);
      const cc = f * f * f * f * f * k * flick;
      if (cc > 0.004) s.addPx(px, py, core[0], core[1], core[2], cc * 0.72);
    });
    // 多层核心辉光（轻微逐帧抖动，收紧避免糊成白团）
    s.glow(cgx, cgy, R * 0.5, col, 0.4 * k * flick, 2);
    s.glow(cgx, cgy, R * 0.24, core, 0.42 * k * flick, 2);
    s.glint(cgx, cgy, R * 0.3, core, 0.32 * flick, fr.angle());
    // 脉动冲击环：每个循环整数圈、两端淡入淡出；拆成逐帧随机的弧段（拒绝静态圆环）
    const rings = Math.max(0, Math.round(p.rings));
    for (let i = 0; i < rings; i++) {
      const u = (t * 2 + i / rings) % 1; // 每个循环扩散 2 圈
      const rr = R * (0.4 + 1.15 * u);
      const al = Math.pow(Math.sin(u * Math.PI), 1.5) * 0.45 * (0.7 + 0.35 * fr.next());
      const segs = 4 + fr.int(0, 2);
      const off = fr.angle();
      const baseW = 0.03 + 0.05 * u;
      for (let j = 0; j < segs; j++) {
        const a0 = off + (j / segs) * TAU + fr.range(-0.12, 0.12);
        const span = (TAU / segs) * fr.range(0.5, 0.95);
        const aj = al * fr.range(0.5, 1);
        s.arc(0, 0, rr, baseW, a0, a0 + span, col, aj, 0.7);
        s.arc(0, 0, rr, baseW * 0.35, a0 + 0.02, a0 + span * 0.9, core, aj * 0.75, 0.7);
      }
    }
    // 绕行星屑：整数圈轨道 + 周期伸缩 + 逐帧闪烁
    const orbits = Math.max(0, Math.round(p.orbits));
    for (let i = 0; i < orbits; i++) {
      const a = t * TAU + ph + (i / orbits) * TAU;
      const rr = R * 1.45 + 0.07 * Math.sin(t * TAU * 2 + i * 2.4);
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const fl = 0.55 + 0.55 * fr.next();
      s.glint(x, y, 0.075 * (0.8 + 0.4 * fl), core, clamp(0.9 * fl, 0, 1), a);
      s.glow(x, y, 0.09, acc, 0.5 * fl, 2);
    }
    // 喷溅星屑：快轨道 + 短拖尾 + 逐帧明灭
    for (const sp of c.spark) {
      const a = sp.a + t * TAU * sp.w;
      const rr = R * sp.r0 + 0.035 * Math.sin(TAU * (sp.f * t + sp.ph));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const fl = 0.2 + 1.1 * fr.next();
      const c2 = mix(acc, core, 0.45);
      s.line(x, y, Math.cos(a - 0.2 * sp.w) * rr, Math.sin(a - 0.2 * sp.w) * rr, sp.size, c2, clamp(sp.b * fl * 0.85, 0, 1), true, 0.6);
      if (fl > 0.98) s.glow(x, y, 0.028, acc, 0.4 * fl, 2);
    }
  },
});

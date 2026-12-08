import { defineEffect, TAU } from '../../core/index.js';

// GID-001 星核脉冲 —— 「脉冲光晕」(light.pulse) 的炫酷增强版：
// 保留呼吸光球与旋转光芒的可辨识特征,叠加第二层反向旋转的副色光芒、
// 周期性向外发射的脉动冲击环、绕行星屑与多层辉光核心
export default defineEffect({
  id: 'exp.001',
  name: 'GID-001 星核脉冲',
  category: 'experimental',
  desc: '增强版脉冲光晕：双层反向旋转光芒、脉动冲击环、绕行星屑与多层辉光核心',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#4dc8ff', core: '#ffffff', accent: '#ff5ca8', radius: 0.52, pulse: 0.5, rays: 8, ray: 0.85, orbits: 3, rings: 2 },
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
  ],
  post: { levels: 10, dither: 0.6, bloom: 0.35 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const ph = c.rngAt(0).angle(); // 种子决定的相位
    const beat = Math.sin(t * TAU + ph);
    const R = p.radius * (1 + p.pulse * 0.16 * beat);
    const k = 1 + p.pulse * 0.3 * beat;
    const n = Math.max(0, Math.round(p.rays));
    const n2 = n * 2 + 4; // 第二层光芒数（与主层错开）
    const rot1 = n > 0 ? (t * TAU) / n : 0; // 一个循环恰好转过一个对称周期 → 无缝
    const rot2 = n > 0 ? -(t * TAU) / n2 : 0; // 反向旋转
    const RR = R * 1.9;
    s.glow(0, 0, R * 2.4, col, 0.22 * k * (0.7 + 0.3 * beat), 1.4);
    s.eachIn(0, 0, RR, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      const f = Math.max(0, 1 - d / R);
      let v = f * f * k;
      let va = 0;
      if (n > 0) {
        const a = Math.atan2(y, x);
        const ray1 = Math.pow(Math.max(0, Math.cos((a + rot1) * n)), 10);
        const ray2 = Math.pow(Math.max(0, Math.cos((a + rot2) * n2)), 16);
        v += ray1 * p.ray * 0.5 * Math.max(0, 1 - d / RR) * (0.35 + 0.65 * f);
        va = ray2 * p.ray * 0.42 * Math.max(0, 1 - (d / RR) * 1.15) * (0.3 + 0.7 * f);
      }
      if (v > 0.004) s.addPx(px, py, col[0], col[1], col[2], v);
      if (va > 0.004) s.addPx(px, py, acc[0], acc[1], acc[2], va);
      const cc = f * f * f * f * k;
      if (cc > 0.004) s.addPx(px, py, core[0], core[1], core[2], cc * 0.95);
    });
    // 多层核心辉光
    s.glow(0, 0, R * 0.62, col, 0.55 * k, 2);
    s.glow(0, 0, R * 0.3, core, 0.6 * k, 2);
    // 脉动冲击环：每个循环整数圈、两端淡入淡出 → 首尾无缝
    const rings = Math.max(0, Math.round(p.rings));
    for (let i = 0; i < rings; i++) {
      const u = (t * 2 + i / rings) % 1; // 每个循环扩散 2 圈
      const rr = R * (0.4 + 1.15 * u);
      const al = Math.pow(Math.sin(u * Math.PI), 1.5) * 0.55;
      s.ring(0, 0, rr, 0.035 + 0.05 * u, col, al, 0.7);
      s.ring(0, 0, rr, 0.012, core, al * 0.8, 0.7);
    }
    // 绕行星屑：整数圈轨道 + 周期伸缩
    const orbits = Math.max(0, Math.round(p.orbits));
    for (let i = 0; i < orbits; i++) {
      const a = t * TAU + ph + (i / orbits) * TAU;
      const rr = R * 1.45 + 0.07 * Math.sin(t * TAU * 2 + i * 2.4);
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      s.glint(x, y, 0.075, core, 0.9, a);
      s.glow(x, y, 0.09, acc, 0.5, 2);
    }
  },
});

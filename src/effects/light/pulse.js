import { defineEffect, TAU } from '../../core/index.js';

// 脉冲光晕：呼吸式能量光球 + 缓慢旋转的放射光
export default defineEffect({
  id: 'light.pulse',
  name: '脉冲光晕',
  category: 'light',
  desc: '呼吸式能量光球，带缓慢旋转的放射光芒，可循环',
  loop: true,
  fps: 16,
  params: { color: '#4dc8ff', core: '#ffffff', radius: 0.6, pulse: 0.4, rays: 8, ray: 0.7 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.2, max: 0.8, step: 0.01 },
    { key: 'pulse', label: '脉动', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'rays', label: '光芒数', type: 'range', min: 0, max: 24, step: 1 },
    { key: 'ray', label: '光芒强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
  ],
  post: { levels: 10, dither: 0.6, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const seed = c.rngAt(0);
    const beat = Math.sin(t * TAU + seed.next() * TAU);
    const R = p.radius * (1 + p.pulse * 0.16 * beat);
    const k = 1 + p.pulse * 0.3 * beat;
    const rot = seed.angle() + (p.rays > 0 ? (t * TAU) / p.rays : 0); // 一个循环只转一个对称周期 → 无缝
    const RR = R * 1.6;
    s.eachIn(0, 0, RR, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      const f = Math.max(0, 1 - d / R);
      let v = f * f * k;
      if (p.rays > 0) {
        const ray = Math.pow(Math.max(0, Math.cos((Math.atan2(y, x) + rot) * p.rays)), 10);
        v += ray * p.ray * 0.55 * Math.max(0, 1 - d / RR) * (0.35 + 0.65 * f);
      }
      if (v > 0.004) s.addPx(px, py, col[0], col[1], col[2], v);
      const cc = f * f * f * f * k;
      if (cc > 0.004) s.addPx(px, py, core[0], core[1], core[2], cc * 0.9);
    });
  },
});

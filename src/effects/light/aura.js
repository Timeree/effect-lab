import { defineEffect, TAU, smoothstep, spawn } from '../../core/index.js';

// 能量环绕：环绕角色的流动能量焰，带环绕的星屑
export default defineEffect({
  id: 'light.aura',
  name: '能量环绕',
  category: 'light',
  desc: '环绕角色的流动能量焰，带环绕闪烁的星屑',
  loop: true,
  fps: 16,
  params: { color: '#7d5cff', core: '#efe6ff', radius: 0.5, width: 0.28, intensity: 1.1, sparks: 10, style: 'ring' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['ring', '环绕'], ['rise', '升腾']] },
    { key: 'radius', label: '环绕半径', type: 'range', min: 0.2, max: 0.8, step: 0.01 },
    { key: 'width', label: '焰宽', type: 'range', min: 0.08, max: 0.5, step: 0.01 },
    { key: 'intensity', label: '强度', type: 'range', min: 0.2, max: 2, step: 0.01 },
    { key: 'sparks', label: '星屑数', type: 'range', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.3 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), Math.round(c.p.sparks), (r) => ({
      a: r.angle(), turns: r.pick([1, 1, 2]) * r.sign(), rr: r.range(-0.1, 0.32), size: r.range(0.06, 0.12), ph: r.next(),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R0 = p.radius, P = 4; // 整数周期 → 首尾无缝
    const rise = p.style === 'rise';
    s.each((x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R0 + p.width || d < Math.max(0, R0 - p.width)) return;
      let n;
      if (rise) n = noise.pfbm2(x * 4 + 5, y * 3 + t * P, P, 3);
      else {
        const a = Math.atan2(y, x);
        n = noise.pfbm2(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + 5 - t * P, P, 3);
      }
      const band = d < R0 ? smoothstep(R0 - p.width, R0, d) : 1 - smoothstep(R0, R0 + p.width, d);
      const v = band * band * Math.pow(n, 1.6) * 2.6 * p.intensity;
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      const k = v * v * 0.55;
      if (k > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, k));
    });
    for (const sp of c.sparks) {
      const a = sp.a + sp.turns * t * TAU; // 整数圈 → 无缝
      const tw = 0.5 + 0.5 * Math.sin((t + sp.ph) * TAU);
      s.glint(Math.cos(a) * (R0 + sp.rr), Math.sin(a) * (R0 + sp.rr), sp.size * (0.4 + 0.6 * tw), core, 0.35 + 0.65 * tw, a);
    }
  },
});

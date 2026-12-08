import { defineEffect, TAU, fract, smoothstep, mix, hash2 } from '../../core/index.js';

// 子弹时间拉丝：放射状速度线从中心向外拉长，中心冻结着一颗亮核
export default defineEffect({
  id: 'exp.074',
  name: 'GID-074 子弹时间拉丝',
  category: 'experimental',
  desc: '中心亮核周围炸开放射状速度线，线条被拉长、错拍流动，形成子弹时间拖影',
  loop: true,
  fps: 18,
  frames: 16,
  bleed: true,
  params: { color: '#ffd36a', color2: '#ff8a3d', core: '#ffffff', count: 32 },
  schema: [
    { key: 'color', label: '速度线色', type: 'color' },
    { key: 'color2', label: '外圈色', type: 'color' },
    { key: 'core', label: '中心亮色', type: 'color' },
    { key: 'count', label: '拉丝数量', type: 'int', min: 10, max: 48, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.34 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), col2 = c.color('color2'), core = c.color('core');
    const N = Math.max(10, Math.min(48, Math.round(p.count)));
    const seed = c.rng.seed;
    // 背景速度线：每条有自己的相位，radial sawtooth 在首尾都淡到 0
    for (let i = 0; i < N; i++) {
      const h1 = hash2(i, 1, seed), h2 = hash2(i, 2, seed), h3 = hash2(i, 3, seed);
      const a = h1 * TAU + 0.08 * Math.sin(t * TAU + h2 * TAU);
      const u = fract(t + h2);
      const alpha = Math.pow(Math.sin(Math.PI * u), 0.8) * (0.3 + 0.62 * h3);
      if (alpha < 0.015) continue;
      const head = 0.06 + 1.28 * u;
      const len = 0.24 + 0.8 * h3;
      const inner = Math.max(0.02, head - len);
      const ca = Math.cos(a), sa = Math.sin(a) * 0.9;
      const tint = mix(col, col2, h3 * 0.6);
      s.line(ca * inner, sa * inner, ca * head, sa * head, 0.055, tint, alpha * 0.55, true, 0.92);
      s.line(ca * inner, sa * inner, ca * head, sa * head, 0.018, core, alpha * 0.45, true, 0.95);
      if (h3 > 0.45) s.glint(ca * head, sa * head, 0.035, core, alpha * 0.55, a);
    }
    // 外扩的冲击环（整数周期的相位错拍）
    for (let k = 0; k < 3; k++) {
      const u = fract(t + k / 3);
      const r = 0.08 + 1.05 * u;
      const al = Math.sin(Math.PI * u) * 0.14;
      s.ring(0, 0, r, 0.014, col2, al, 0.8);
    }
    // 中心冻结的亮核与镜头光斑
    s.glow(0, 0, 0.55, col, 0.34, 2);
    s.glow(0, 0, 0.18, core, 0.55, 2);
    s.disc(0, 0, 0.055, core, 0.95, 0.35, true);
    s.ring(0, 0, 0.1, 0.02, col2, 0.55, 0.5);
    s.glint(0, 0, 0.3, core, 0.75, t * TAU);
    // 贴身的横向速度拖影
    s.line(-0.75, 0, -0.12, 0, 0.02, col, 0.22, true, 0.95);
    s.line(0.12, 0, 0.75, 0, 0.02, col, 0.22, true, 0.75);
  },
});

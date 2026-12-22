import { defineEffect, TAU, spawn, mix, clamp } from '../../core/index.js';

const DEFAULT_FLAIR = 0.6;

// 能量炮弹：弹头朝上、居中悬停，炽亮尾焰向下拖曳，沿途洒落光屑
export default defineEffect({
  id: 'projectile.energyshell',
  name: '能量炮弹',
  category: 'projectile',
  desc: '弹头朝上的能量炮弹，炽亮尾焰向下拖曳，沿途洒落光屑',
  loop: true,
  fps: 14,
  frames: 12,
  params: { color: '#4db8ff', core: '#ffffff', accent: '#ff5ca8', bulk: 0.16, trail: 0.85, sparks: 16, flair: DEFAULT_FLAIR },
  schema: [
    { key: 'color', label: '能量色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '尾焰副色', type: 'color' },
    { key: 'bulk', label: '弹体大小', type: 'range', min: 0.08, max: 0.26, step: 0.01 },
    { key: 'trail', label: '尾焰长度', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'sparks', label: '光屑数', type: 'int', min: 0, max: 32, step: 1 },
    { key: 'flair', label: '闪烁', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.35 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 32, (r) => ({
      ph: r.range(0, 1), x: r.range(-0.32, 0.32), sz: r.range(0.01, 0.03), b: r.range(0.35, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const R = clamp(p.bulk, 0.06, 0.3);
    const T = clamp(p.trail, 0.15, 1.2) * 0.72;
    const cx = 0, tailY = R * 0.5, tipY = tailY - R * 2.9;
    const beat = 1 + 0.06 * Math.sin(t * TAU * 3);
    const fr = c.rngAt(c.frame * 41 + 5);
    // 围绕均值缩放亮度波动：关闭时取中值，默认档保留原来的随机采样。
    const amplitude = clamp(p.flair) / DEFAULT_FLAIR;
    const flicker = () => 0.5 + (fr.next() - 0.5) * amplitude;
    const P = 2;
    // 尾焰：从弹尾向下收细
    for (let i = 0; i < 24; i++) {
      const u = i / 23;
      const wob = (noise.pfbm2(u * 5 + 3, t * P, P, 2) - 0.5) * R * 0.6;
      const y = tailY + u * T;
      const rr = R * (1.05 - u * 0.82) * (0.8 + 0.35 * noise.pfbm2(u * 7, t * P * 2 + 1, P * 2, 2));
      const al = Math.pow(1 - u, 1.5) * (0.45 + 0.35 * flicker());
      s.glow(cx + wob, y, rr, mix(col, acc, u * 0.6), al * 0.5, 2);
      if (i % 6 === 0) s.glow(cx + wob, y, rr * 0.6, core, al * 0.35, 2.2);
    }
    // 弹体：从弹尾到弹尖的光团，向上收成锥尖
    for (let i = 0; i < 12; i++) {
      const u = i / 11;
      const y = tailY - u * (tailY - tipY);
      const rr = R * (0.85 - 0.55 * u * u) * beat;
      s.glow(cx, y, rr, mix(col, core, 0.25 + 0.5 * u), 0.42 + 0.25 * u, 2);
      s.disc(cx, y, rr * 0.48, mix(col, core, 0.5), 0.45 + 0.3 * u, 0.55, true);
    }
    // 左右尾翼（向斜下展开）
    s.line(cx - R * 0.45, tailY - R * 0.35, cx - R * 1.0, tailY + R * 0.45, R * 0.16, mix(col, acc, 0.35), 0.45, true, 0.7);
    s.line(cx + R * 0.45, tailY - R * 0.35, cx + R * 1.0, tailY + R * 0.45, R * 0.16, mix(col, acc, 0.35), 0.45, true, 0.7);
    // 弹尖亮点与外围辉光
    s.glint(cx, tipY - R * 0.1, R * 0.9, core, 0.7 + 0.5 * flicker(), 0);
    s.glow(cx, (tipY + tailY) * 0.4, R * 2.4, col, 0.16 + 0.12 * flicker(), 2);
    // 光屑：向下飘散
    const n = Math.round(clamp(p.sparks, 0, 32));
    for (let i = 0; i < n; i++) {
      const e = c.sparks[i];
      const u = (t + e.ph) % 1;
      const y = tailY + u * (T + R);
      const x = cx + e.x * (1 - u * 0.5) + Math.sin(u * TAU + e.ph * TAU) * 0.05;
      const al = Math.sin(u * Math.PI) * e.b * (0.5 + 0.5 * flicker());
      if (al <= 0.02) continue;
      s.line(x, y - 0.05, x, y, e.sz * 0.8, mix(col, acc, 0.4), al * 0.6, true, 0.8);
      s.glow(x, y, e.sz * 1.6, mix(col, core, 0.4), al * 0.5, 2);
    }
  },
});

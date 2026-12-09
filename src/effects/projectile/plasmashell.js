import { defineEffect, TAU, spawn, mix, clamp, boltPath, drawBolt } from '../../core/index.js';

// 等离子炮弹：弹头朝上，翻涌的等离子弹体缠绕电弧，向下甩出高热尾焰
export default defineEffect({
  id: 'projectile.plasmashell',
  name: '等离子炮弹',
  category: 'projectile',
  desc: '弹头朝上的等离子炮弹，弹体翻涌缠绕电弧，向下甩出高热尾焰',
  loop: true,
  fps: 14,
  frames: 12,
  params: { color: '#c86bff', core: '#ffffff', accent: '#5cff9d', bulk: 0.17, trail: 0.7, arcs: 4, turb: 0.6, sparks: 14 },
  schema: [
    { key: 'color', label: '等离子色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '电弧副色', type: 'color' },
    { key: 'bulk', label: '弹体大小', type: 'range', min: 0.08, max: 0.26, step: 0.01 },
    { key: 'trail', label: '拖尾长度', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'arcs', label: '电弧数', type: 'int', min: 0, max: 8, step: 1 },
    { key: 'turb', label: '湍流', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'sparks', label: '火花数', type: 'int', min: 0, max: 28, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.35 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 24, (r) => ({
      ph: r.range(0, 1), x: r.range(-0.34, 0.34), sz: r.range(0.01, 0.028), b: r.range(0.35, 1), sw: r.range(-1, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const R = clamp(p.bulk, 0.06, 0.3);
    const T = clamp(p.trail, 0.15, 1.2) * 0.72;
    const turb = clamp(p.turb);
    const cx = 0, tailY = R * 0.5, tipY = tailY - R * 2.9;
    const fr = c.rngAt(c.frame * 71 + 3);
    const P = 2;
    // 尾焰：被湍流撕扯的等离子流
    for (let i = 0; i < 26; i++) {
      const u = i / 25;
      const y = tailY + u * T;
      const wob = (noise.pfbm2(u * 6 + 4, t * P, P, 3) - 0.5) * R * (0.5 + turb);
      const rr = R * (1.0 - u * 0.78) * (0.65 + 0.55 * noise.pfbm2(u * 9, t * P * 2 + 3, P * 2, 2));
      const warm = mix(col, acc, (1 - u) * 0.35);
      s.glow(cx + wob, y, rr, warm, Math.pow(1 - u, 1.6) * (0.4 + 0.3 * fr.next()) * 0.55, 2);
    }
    // 弹体：多层翻涌光团，向上收尖
    for (let k = 0; k < 3; k++) {
      const rr = R * (1 - k * 0.26);
      const off = (noise.pfbm2(k * 5 + 1, t * P * 2, P * 2, 2) - 0.5) * R * 0.3 * turb;
      const colk = mix(col, k === 2 ? core : acc, k * 0.3);
      for (let i = 0; i < 10; i++) {
        const u = i / 9;
        const y = tailY - u * (tailY - tipY);
        s.glow(cx + off * 0.5, y, rr * (0.9 - 0.5 * u * u), colk, 0.36 + 0.2 * u, 2);
      }
    }
    // 环绕电弧：每帧换形，从弹体向外炸开
    const na = Math.round(clamp(p.arcs, 0, 8));
    const cy = (tipY + tailY) * 0.55;
    for (let i = 0; i < na; i++) {
      const r = c.rngAt(c.frame * 97 + i * 13);
      const a0 = r.range(0, TAU);
      const a1 = a0 + r.range(-1.2, 1.2);
      const d0 = R * 0.5, d1 = R * r.range(1.5, 2.4);
      const pts = boltPath(r, cx + Math.cos(a0) * d0, cy + Math.sin(a0) * d0, cx + Math.cos(a1) * d1, cy + Math.sin(a1) * d1, 0.12, 3);
      drawBolt(s, pts, 0.045, acc, core, 0.6 + 0.4 * r.next());
    }
    // 亮芯与弹尖
    s.glow(cx, cy, R * 1.6, core, 0.35 + 0.2 * fr.next(), 2.2);
    s.glint(cx, tipY - R * 0.1, R * 0.8, core, 0.7 * (0.5 + 0.5 * fr.next()), 0);
    // 火花：向下飘散
    const n = Math.round(clamp(p.sparks, 0, 28));
    for (let i = 0; i < n; i++) {
      const e = c.sparks[i];
      const u = (t + e.ph) % 1;
      const y = tailY + u * (T + R);
      const x = cx + e.x * (1 - u * 0.4) + Math.sin(u * TAU * 2 + e.ph * TAU) * 0.06 * e.sw;
      const al = Math.sin(u * Math.PI) * e.b * (0.5 + 0.5 * fr.next());
      if (al <= 0.02) continue;
      s.line(x, y - 0.05, x, y, e.sz * 0.8, mix(col, acc, 0.5), al * 0.6, true, 0.8);
      s.glow(x, y, e.sz * 1.5, mix(col, core, 0.4), al * 0.45, 2);
    }
  },
});

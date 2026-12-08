import { defineEffect, TAU, smoothstep, mix, hash2 } from '../../core/index.js';

// 像素溶解：身形被切成方块，按种子逐格剥落、飘散，再重新拼合
export default defineEffect({
  id: 'exp.069',
  name: 'GID-069 像素溶解',
  category: 'experimental',
  desc: '方块化的身形按种子逐格剥落、飞散，再从散射状态重新拼合；块状像素溶解',
  loop: true,
  fps: 14,
  frames: 14,
  params: { color: '#4fe3ff', core: '#ffffff', cell: 12, spread: 0.55 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'cell', label: '块数', type: 'int', min: 6, max: 16, step: 1 },
    { key: 'spread', label: '飞散距离', type: 'range', min: 0.1, max: 0.9, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.45, bloom: 0.28 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const N = Math.max(6, Math.min(16, Math.round(p.cell)));
    const cs = 1.16 / N;
    const seed = c.rng.seed;
    // 0 完整 → 1 全散 → 0 完整：用三角波让剥落过程占满前半程
    const d = Math.pow(1 - Math.abs(2 * t - 1), 1.15);
    // 人形轮廓（袖珍剪影，全部落在 ±0.58 的方格内）
    const body = (x, y) => {
      const head = ((x / 0.17) ** 2 + ((y + 0.36) / 0.18) ** 2) <= 1;
      const neck = Math.abs(x) < 0.09 && y > -0.22 && y < -0.12;
      const torso = ((x / 0.28) ** 2 + ((y + 0.02) / 0.28) ** 2) <= 1;
      const hip = ((x / 0.20) ** 2 + ((y - 0.18) / 0.12) ** 2) <= 1;
      const legL = (((x + 0.11) / 0.085) ** 2 + ((y - 0.38) / 0.17) ** 2) <= 1;
      const legR = (((x - 0.11) / 0.085) ** 2 + ((y - 0.38) / 0.17) ** 2) <= 1;
      const armL = (((x + 0.34) / 0.075) ** 2 + ((y + 0.01) / 0.20) ** 2) <= 1;
      const armR = (((x - 0.34) / 0.075) ** 2 + ((y + 0.01) / 0.20) ** 2) <= 1;
      return head || neck || torso || hip || legL || legR || armL || armR;
    };
    s.glow(0, 0.02, 0.78, col, 0.14 * (0.5 + 0.5 * (1 - d)), 2);
    // 大部分方块散尽时，中心残留一团能量雾，避免中段画面过空
    const aura = smoothstep(0.3, 0.62, d) * (1 - smoothstep(0.9, 1, d));
    if (aura > 0.01) {
      s.glow(0, 0.04, 0.34, col, aura * 0.24, 2);
      s.disc(0, 0.04, 0.032, core, aura * 0.45, 0.5, true);
      s.ring(0, 0.04, 0.11, 0.012, col, aura * 0.3, 0.7);
    }
    for (let gy = 0; gy < N; gy++) {
      for (let gx = 0; gx < N; gx++) {
        const x = -0.58 + (gx + 0.5) * cs;
        const y = -0.58 + (gy + 0.5) * cs;
        if (!body(x, y)) continue;
        const h1 = hash2(gx, gy, seed);
        const h2 = hash2(gx, gy, seed + 17);
        const th = 0.26 + 0.7 * h2;
        const cut = smoothstep(th - 0.18, th + 0.04, d);
        const a = (1 - cut) * (0.72 + 0.28 * h1);
        if (a < 0.012) continue;
        const ang = h1 * TAU;
        const rad = 0.4 + 0.6 * h2;
        const ox = Math.cos(ang) * p.spread * cut * rad;
        const oy = Math.sin(ang) * p.spread * cut * rad * 0.7 - p.spread * 0.55 * cut * (0.4 + h2);
        const size = Math.max(0.004, cs * (0.92 - 0.45 * cut));
        const tint = mix(col, core, 0.12 + 0.5 * (1 - Math.abs(y) / 0.85) * (0.4 + 0.6 * h1));
        s.rect(x + ox, y + oy + 0.02, size, size, tint, a, true);
        // 少量方块带一点亮芯，强调"像素块"
        if (h1 > 0.72 && cut < 0.5) s.rect(x + ox, y + oy + 0.02, size * 0.35, size * 0.35, core, a * 0.5, true);
      }
    }
    // 全散时留一点漂浮微光，避免画面完全空掉
    if (d > 0.55) {
      for (let i = 0; i < 7; i++) {
        const a = t * TAU * 2 + (i / 7) * TAU;
        const r = 0.18 + 0.42 * hash2(i, 3, seed);
        const x = Math.cos(a) * r, y = Math.sin(a) * r * 0.8;
        s.glow(x, y, 0.1, core, (d - 0.55) * 0.8, 2);
        s.glint(x, y, 0.05, core, (d - 0.55) * 0.9, a);
      }
    }
  },
});

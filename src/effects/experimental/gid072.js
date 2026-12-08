import { defineEffect, TAU, smoothstep, mix, hash2 } from '../../core/index.js';

// 冲刺残影：横向突进的剪影拖着多道错位半透明残影与速度线
export default defineEffect({
  id: 'exp.072',
  name: 'GID-072 冲刺残影',
  category: 'experimental',
  desc: '剪影高速横穿画面，身后留下多道错位、渐隐的半透明残影与速度线',
  loop: true,
  fps: 20,
  frames: 16,
  bleed: true,
  params: { color: '#62d8ff', core: '#ffffff', ghosts: 6, gap: 0.13 },
  schema: [
    { key: 'color', label: '残影色', type: 'color' },
    { key: 'core', label: '本体色', type: 'color' },
    { key: 'ghosts', label: '残影数', type: 'int', min: 3, max: 9, step: 1 },
    { key: 'gap', label: '错位间距', type: 'range', min: 0.05, max: 0.22, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const N = Math.max(3, Math.min(9, Math.round(p.ghosts)));
    const gap = Math.max(0.05, Math.min(0.22, p.gap));
    const seed = c.rng.seed;
    const u = t;
    // 从画面左侧外冲到右侧外，首尾淡入淡出，残影不会在循环点跳变
    const headX = -1.7 + 3.4 * u;
    const headY = 0.06 + 0.16 * Math.sin(u * TAU);
    const env = smoothstep(0, 0.1, u) * (1 - smoothstep(0.9, 1, u));
    // 速度线：跟随本体横向拖出
    for (let i = 0; i < 6; i++) {
      const h = hash2(i, 11, seed);
      const y = headY + (h - 0.5) * 0.7;
      const len = 0.5 + 0.5 * hash2(i, 12, seed);
      s.line(headX - 0.25 - len, y, headX - 0.12, y, 0.012, col, env * 0.16, true, 0.95);
    }
    // 被速度撕开的细碎火花与更远的速度拖丝
    for (let i = 0; i < 11; i++) {
      const h1 = hash2(i, 31, seed), h2 = hash2(i, 32, seed);
      const y = headY + (h1 - 0.5) * 0.9;
      const lag = 0.18 + h2 * 1.5;
      const x = headX - lag;
      const len = 0.1 + h1 * 0.32;
      s.line(x - len, y, x, y, 0.009, col, env * (0.1 + 0.16 * h2), true, 0.9);
      if (h2 > 0.58) {
        const tw = 0.5 + 0.5 * Math.sin((u * 3 + h1) * TAU);
        s.glint(x, y, 0.018 + 0.02 * h1, core, env * tw * 0.5, 0);
      }
    }
    // 残影：先画最旧的，再画本体，确保本体最亮
    for (let i = N - 1; i >= 0; i--) {
      const k = i / (N - 1 || 1);
      const x = headX - i * gap;
      const uy = Math.max(0, Math.min(1, u - i * 0.012));
      const y = 0.06 + 0.16 * Math.sin(uy * TAU) + (i ? (hash2(i, 51, seed) - 0.5) * 0.045 : 0);
      const alpha = env * Math.pow(1 - k * 0.88, 1.35) * (i === 0 ? 1 : 0.58);
      if (alpha < 0.015) continue;
      const tint = mix(col, core, i === 0 ? 0.55 : 0.12 + 0.12 * (1 - k));
      // 躯干 + 头 + 四肢：一个很小的跑动剪影
      s.line(x, y - 0.17, x + 0.03, y + 0.12, 0.12, tint, alpha * 0.55, true, 0.18);
      s.disc(x + 0.03, y - 0.23, 0.072, tint, alpha * 0.85, 0.5, true);
      s.line(x + 0.02, y + 0.06, x - 0.13, y + 0.27, 0.065, tint, alpha * 0.5, true, 0.25);
      s.line(x + 0.04, y + 0.06, x + 0.16, y + 0.24, 0.065, tint, alpha * 0.5, true, 0.25);
      s.line(x + 0.01, y - 0.08, x - 0.16, y + 0.03, 0.05, tint, alpha * 0.4, true, 0.35);
      s.line(x + 0.02, y - 0.08, x + 0.18, y + 0.01, 0.05, tint, alpha * 0.4, true, 0.35);
      if (i === 0) {
        s.glow(x, y - 0.23, 0.2, core, alpha * 0.5, 2);
        s.glint(x + 0.03, y - 0.23, 0.075, core, alpha * 0.8, 0);
      }
    }
  },
});

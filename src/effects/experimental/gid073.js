import { defineEffect, TAU, mod, fract, smoothstep, mix, hash2 } from '../../core/index.js';

// 剑光拖尾：一道弧形刀光绕圈扫过，尾部留下长长的高光残痕
export default defineEffect({
  id: 'exp.073',
  name: 'GID-073 剑光拖尾',
  category: 'experimental',
  desc: '弧形刀光连续扫过，尾端拖出长长的高光残痕与细碎光屑',
  loop: true,
  fps: 20,
  frames: 18,
  params: { color: '#8fe7ff', core: '#ffffff', radius: 0.64, thickness: 0.22, trail: 3.2 },
  schema: [
    { key: 'color', label: '刀光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.3, max: 0.85, step: 0.01 },
    { key: 'thickness', label: '厚度', type: 'range', min: 0.06, max: 0.4, step: 0.005 },
    { key: 'trail', label: '拖尾长度', type: 'range', min: 0.8, max: 5.6, step: 0.1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.32 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = Math.max(0.3, Math.min(0.85, p.radius));
    const TRAIL = Math.max(0.8, Math.min(5.6, p.trail));
    const TH = Math.max(0.06, Math.min(0.4, p.thickness));
    const head = t * TAU - 1.2; // 一个循环转满一圈
    const ph = hash2(3, 7, c.rng.seed) * TAU; // 每颗种子略微不同的刀痕
    s.glow(0, 0, R + 0.2, col, 0.1, 2);
    s.eachIn(0, 0, R + 0.28, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d < R - TH - 0.1 || d > R + TH + 0.12) return;
      const a = Math.atan2(y, x);
      const lag = mod(head - a, TAU);
      if (lag > TRAIL) return;
      const u = lag / TRAIL; // 0 = 刀头，1 = 尾端
      // 弧形轨迹的轻微起伏（整数周期，保证循环无缝）
      const rr = R + 0.055 * (1 - u) * Math.sin(a * 5 - t * TAU * 2 + ph) - 0.02 * u;
      const th = TH * (0.14 + 0.86 * Math.pow(1 - u, 0.7));
      const k = Math.max(0, 1 - Math.abs(d - rr) / Math.max(th, 0.001));
      if (k <= 0) return;
      const tail = Math.pow(1 - u, 1.25);
      const grain = 0.72 + 0.28 * Math.sin(a * 18 + t * TAU * 3 + ph); // 刀光里的细纹
      const v = k * tail * grain;
      s.addPx(px, py, col[0], col[1], col[2], v * 0.95);
      const hot = k * k * k * tail * tail * (0.5 + 0.5 * smoothstep(0.3, 0, u));
      if (hot > 0.012) s.addPx(px, py, core[0], core[1], core[2], hot);
    });
    // 刀头的高亮弧 + 星芒
    const hx = Math.cos(head) * R, hy = Math.sin(head) * R;
    s.arc(0, 0, R, 0.055, head - 0.5, head, core, 0.75, 0.6);
    s.glow(hx, hy, 0.18, mix(col, core, 0.5), 0.55, 2);
    s.glint(hx, hy, 0.16, core, 0.9, head + Math.PI / 2);
    // 拖尾上的光屑（位置固定滞后角，整数圈旋转 → 无缝）
    for (let i = 0; i < 6; i++) {
      const lag = 0.35 + i * 0.62;
      if (lag > TRAIL) continue;
      const a = head - lag;
      const gx = Math.cos(a) * (R + 0.02), gy = Math.sin(a) * (R + 0.02);
      const al = Math.pow(1 - lag / TRAIL, 1.7) * (0.5 + 0.5 * Math.sin(i * 2.1 + t * TAU * 2));
      s.glint(gx, gy, 0.045, core, al * 0.8, a);
    }
    // 从刀锋甩出的细碎光屑，沿切线向外飘散
    for (let i = 0; i < 10; i++) {
      const h1 = hash2(i, 61, c.rng.seed), h2 = hash2(i, 62, c.rng.seed), h3 = hash2(i, 63, c.rng.seed);
      const u = fract(t * 2 + h1);
      const lag = h2 * TRAIL * 0.82;
      const a = head - lag;
      const out = 0.12 + 0.55 * u;
      const al = Math.sin(u * Math.PI) * Math.pow(1 - lag / TRAIL, 1.3) * (0.35 + 0.35 * h3);
      if (al < 0.02) continue;
      const x = Math.cos(a) * (R + out), y = Math.sin(a) * (R + out);
      const x0 = Math.cos(a) * (R + out * 0.35), y0 = Math.sin(a) * (R + out * 0.35);
      s.line(x0, y0, x, y, 0.011, col, al * 0.65, true, 0.85);
      s.glint(x, y, 0.018 + 0.022 * h3, core, al * 0.8, a);
    }
  },
});

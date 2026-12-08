import { defineEffect, TAU, clamp, ease, smoothstep, ramp, mix, scale, hash2, hash1 } from '../../core/index.js';

// 像素方块爆炸：整个爆炸由平涂的方形格子组成，格子按热度着色并向外迸散
export default defineEffect({
  id: 'explosion.pixel',
  name: '像素方块爆炸',
  category: 'explosion',
  desc: '方块/体素风爆炸：平涂的方形格子按热度着色并向外迸散',
  fps: 14,
  frames: 14,
  params: { color: '#ff7a3c', core: '#fff1b8', cell: 0.125, radius: 0.8, scatter: 0.5, style: 'scatter' },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['scatter', '迸散'], ['grow', '扩散']] },
    { key: 'cell', label: '格子大小', type: 'range', min: 0.06, max: 0.3, step: 0.005 },
    { key: 'radius', label: '大小', type: 'range', min: 0.3, max: 1, step: 0.01 },
    { key: 'scatter', label: '迸散距离', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.3, bloom: 0.1 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const n = Math.max(4, Math.round(2 / p.cell)), cs = 2 / n;
    const out = ease.outCubic(t), fade = 1 - smoothstep(0.55, 1, t);
    const R = p.radius * (0.25 + 0.75 * out);
    const fire = ramp([[0, scale(col, 0.3), 0], [0.2, scale(col, 0.65), 0.9], [0.45, col, 1], [0.75, mix(col, core, 0.6), 1], [1, core, 1]]);
    const seed = c.rng.seed, scatter = p.style === 'scatter';
    const fr = hash1(c.frame, seed); // 逐帧抖动
    const c4 = [0, 0, 0, 0];
    for (let gy = 0; gy < n; gy++) {
      for (let gx = 0; gx < n; gx++) {
        const cx = -1 + (gx + 0.5) * cs, cy = -1 + (gy + 0.5) * cs;
        const d = Math.hypot(cx, cy);
        const r1 = hash2(gx, gy, seed), r2 = hash2(gx, gy, seed + 17);
        let x = cx, y = cy, size = cs;
        if (scatter) {
          // 每格沿径向以随机速度外移，并逐渐缩小
          const k = out * p.scatter * (0.25 + 0.75 * r1);
          x += (cx / (d + 1e-3)) * k * 0.55;
          y += (cy / (d + 1e-3)) * k * 0.55;
          size = cs * (1 - 0.5 * t * r2);
        }
        // 热度：离中心越近越热，随时间冷却；随机扰动让边缘参差
        const base = 1 - d / R;
        if (base < -0.3) continue;
        let heat = base * (1.15 - t) + (r2 - 0.5) * 0.45 + (fr - 0.5) * 0.16;
        if (!scatter) heat -= smoothstep(0.35, 1, t) * Math.max(0, base + 0.2) * 0.9;
        if (heat <= 0.03) continue;
        fire(clamp(heat * 1.15), c4);
        s.rect(x, y, size, size, c4, c4[3] * fade);
      }
    }
    // 迸散的方块余烬：爆炸后期从中心飘出、逐块冷却熄灭
    const ne = 16;
    for (let i = 0; i < ne; i++) {
      const ea = hash2(i, 11, seed) * TAU;
      const sp = 0.35 + hash2(i, 12, seed) * 0.85;
      const delay = 0.18 + hash2(i, 13, seed) * 0.45;
      const age = clamp((t - delay) / (1 - delay));
      if (age <= 0 || age >= 1) continue;
      const d2 = R * sp * ease.outQuad(age) * 1.25;
      const x = Math.cos(ea) * d2, y = Math.sin(ea) * d2;
      const sz = cs * (0.4 + 0.5 * hash2(i, 14, seed)) * (1 - 0.45 * age);
      const hv = (1 - age) * (0.45 + 0.55 * hash2(i, 15, seed));
      const tw = 0.5 + 0.5 * Math.sin(age * 13 + i * 2.1);
      fire(clamp(hv), c4);
      s.rect(x, y, sz, sz, c4, c4[3] * fade * tw * 0.9);
    }
  },
});

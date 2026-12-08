import { defineEffect, mod, energyRamp, spawn } from '../../core/index.js';

const METAL = [0.78, 0.8, 0.86], DARK = [0.38, 0.41, 0.48], TIP = [0.9, 0.3, 0.28];

// 火箭弹：弹头朝上居中悬停，尾焰向下喷，烟团边下沉边消散
export default defineEffect({
  id: 'projectile.rocket',
  name: '火箭弹',
  category: 'projectile',
  desc: '弹头朝上、居中悬停的火箭弹，尾焰向下喷出，烟团缓缓下沉消散；尖头弹、圆头弹、飞翼弹三种样式',
  loop: true,
  fps: 9,
  frames: 8,
  params: { color: '#ff8a2a', core: '#fff1c0', smoke: '#b4b9c4', trail: 0.9, style: 'dart' },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '焰心色', type: 'color' },
    { key: 'smoke', label: '烟色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['dart', '尖头弹'], ['bomb', '圆头弹'], ['wing', '飞翼弹']] },
    { key: 'trail', label: '烟迹长度', type: 'range', min: 0.2, max: 1.2, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.25 },
  init(c) {
    c.puffs = spawn(c.fork('puffs'), 16, (r, i) => ({
      delay: (i + r.next()) / 16, x: r.range(-0.05, 0.05), vx: r.range(-0.22, 0.22), w: r.range(0.12, 0.19), seed: r.range(0, 9),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), smoke = c.color('smoke');
    const fat = p.style === 'bomb', wing = p.style === 'wing';
    const BL = fat ? 0.36 : 0.5, BW = fat ? 0.26 : 0.18; // 弹体长 / 宽
    const FL = 0.3 + 0.28 * p.trail, P = 4; // 尾焰长度；噪声整数周期 → 无缝
    const tipY = -0.66, tailY = tipY + BL, nozzleY = tailY + 0.01; // 弹尖朝上
    const life = 0.85; // 烟团寿命（占循环比例）
    const drift = 0.22 + p.trail * 0.5; // 烟团下沉距离
    // 烟团：从喷口生出，向下漂、变大、消散
    for (const q of c.puffs) {
      const age = mod(t - q.delay, 1);
      if (age > life) continue;
      const k = age / life;
      const a = Math.min(1, k / 0.12) * Math.pow(1 - k, 1.3) * 0.9;
      s.puff(q.x + q.vx * k * 0.5, nozzleY + drift * k, q.w * (0.55 + 1.9 * k), smoke, a, 0.45, q.seed, 0.3);
    }
    // 尾焰
    s.each((x, y, px, py) => {
      const al = y - nozzleY; // 喷口下方
      if (al < -0.03 || al > FL) return;
      const u = Math.max(0, al) / FL;
      const n = noise.pfbm2(al * 5 - t * P, x * 8 + 3, P, 2);
      const e = Math.abs(x) / (BW * 0.95 * (0.55 + 0.75 * u) * Math.sqrt(1 - u) * (0.75 + 0.6 * n) + 1e-4);
      if (e >= 1) return;
      const h = Math.pow(1 - e, 1.1) * (0.6 + 0.8 * n) * 1.5;
      if (h > 0.03) s.heatPx(px, py, h);
    });
    s.emit(energyRamp(col, core));
    // 弹体
    if (fat) {
      s.rect(0, tailY - 0.01, BW * 1.5, 0.06, DARK, 1, false); // 尾翼
      s.disc(0, tipY + BL * 0.5, BW * 0.6, METAL, 1, 0.1, false);
      s.disc(-BW * 0.2, tipY + BL * 0.35, BW * 0.26, [0.96, 0.97, 1], 1, 0.4, false); // 高光
      s.disc(0, tipY + 0.01, BW * 0.22, TIP, 1, 0.2, false); // 引信
    } else if (wing) {
      s.line(0, tipY + BL * 0.5, -BW * 1.5, tipY + BL * 1.15, 0.06, DARK, 1, false); // 后掠翼
      s.line(0, tipY + BL * 0.5, BW * 1.5, tipY + BL * 1.15, 0.06, DARK, 1, false);
      s.line(0, tailY, 0, tipY + 0.03, BW * 0.9, METAL, 1, false);
      s.line(0, tipY + 0.06, 0, tipY - 0.01, BW * 0.5, TIP, 1, false);
    } else {
      s.line(-BW * 0.45, tailY, -BW * 1.05, tailY + 0.05, 0.05, DARK, 1, false); // 尾翼
      s.line(BW * 0.45, tailY, BW * 1.05, tailY + 0.05, 0.05, DARK, 1, false);
      s.line(0, tailY, 0, tipY + 0.05, BW, METAL, 1, false);
      s.line(-BW * 0.25, tailY - 0.02, -BW * 0.25, tipY + 0.06, BW * 0.3, [0.96, 0.97, 1], 1, false); // 高光
      s.line(0, tipY + 0.06, 0, tipY - 0.01, BW * 0.55, TIP, 1, false); // 弹头
    }
    s.glow(0, nozzleY, BW * 2.2, col, 0.45, 2); // 喷口的光
  },
});

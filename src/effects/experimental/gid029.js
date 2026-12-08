import { defineEffect, TAU, clamp, smoothstep, pulse, ease, mix } from '../../core/index.js';

// GID-029 光子鱼雷：画面外加速突进 → 长尾 + 引信脉冲环 → 中心引爆 → 冲击波与放射火花
// 单次特效；bleed 声明跳过自动取景（鱼雷从画面外进场）。

export default defineEffect({
  id: 'exp.029',
  name: 'GID-029 光子鱼雷',
  category: 'experimental',
  desc: '光子鱼雷自画面外加速突进，拖曳长尾与引信脉冲，至画面中心引爆（单次）',
  frames: 18,
  fps: 20,
  bleed: true,
  params: { color: '#66e3ff', core: '#ffffff', angle: -35, trail: 0.55, weave: 1 },
  schema: [
    { key: 'color', label: '鱼雷色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'angle', label: '来袭方向(度)', type: 'range', min: -180, max: 180, step: 1 },
    { key: 'trail', label: '尾迹长度', type: 'range', min: 0.15, max: 0.8, step: 0.01 },
    { key: 'weave', label: '蛇行幅度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.25 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const d = c.angle('angle');
    const dx = Math.cos(d), dy = Math.sin(d);
    const px = -dy, py = dx; // 垂直方向（蛇行用）
    const p0x = -1.18 * dx, p0y = -1.18 * dy;
    const wv = p.weave * 0.055;
    const pos = (tt) => {
      const e = Math.pow(clamp(tt / 0.78), 1.18);
      const w = wv * Math.sin(TAU * 2.5 * tt) * (1 - clamp(tt / 0.8));
      return [p0x - p0x * e + px * w, p0y - p0y * e + py * w];
    };

    // 发射闪光
    const lf = pulse(0, 0.02, 0.09, 0.2);
    if (lf > 0.01) {
      s.glow(p0x, p0y, 0.3, col, 0.8 * lf, 2);
      s.glint(p0x, p0y, 0.25 * lf, core, lf, d);
    }

    // 飞行段：长尾 + 鱼雷头 + 引信脉冲环 + 脱落火花
    if (t < 0.78) {
      const [hx, hy] = pos(t);
      const eng = 0.7 + 0.3 * Math.sin(TAU * 6 * t);
      const [tx, ty] = pos(Math.max(0, t - p.trail * 0.55));
      s.line(hx, hy, tx, ty, 0.075, col, 0.4, true, 0.9);
      s.line(hx, hy, tx, ty, 0.028, core, 0.8, true, 0.85);
      s.glow(hx, hy, 0.07, col, 0.9, 2.4);
      s.glow(hx, hy, 0.03, core, 1.2, 2.6);
      s.glint(hx, hy, 0.075, core, 0.75, d);
      for (let k = 1; k <= 3; k++) {
        const tb = t - 0.08 * k;
        if (tb <= 0) continue;
        const age = (t - tb) / 0.3;
        if (age >= 1) continue;
        const [rx, ry] = pos(tb);
        s.ring(rx, ry, 0.015 + 0.09 * age, 0.012, col, (1 - age) * 0.4 * eng, 0.7);
      }
      for (let k = 0; k < 16; k++) {
        const rzT = c.rngAt(7);
        const side = rzT.sign();
        const v = 0.15 + 0.45 * rzT.next();
        const tb = 0.08 + (k / 16) * 0.58;
        if (t <= tb) continue;
        const age = (t - tb) / 0.32;
        if (age >= 1) continue;
        const [bx, by] = pos(tb);
        const sx = bx + px * side * v * age - dx * 0.12 * age;
        const sy = by + py * side * v * age - dy * 0.12 * age;
        s.line(sx, sy, sx - px * side * 0.02, sy - py * side * 0.02, 0.01, mix(col, core, 0.4), (1 - age) * 0.6, true, 0.5);
      }
    }

    // 引爆：白闪 + 双重冲击波 + 放射火花
    const flash = pulse(0.77, 0.79, 0.835, 0.93);
    if (flash > 0.01) {
      s.glow(0, 0, 0.36, core, flash, 2.2);
      s.glow(0, 0, 0.16, col, flash, 2.4);
      s.glint(0, 0, 0.42 * flash, core, flash);
    }
    const ageS = clamp((t - 0.78) / 0.22);
    if (ageS > 0 && ageS < 1) {
      s.ring(0, 0, 0.04 + 0.5 * ease.outCubic(ageS), 0.035 - 0.015 * ageS, col, Math.pow(1 - ageS, 1.5) * 0.7, 0.5);
      s.ring(0, 0, 0.03 + 0.38 * ease.outCubic(ageS), 0.014, core, Math.pow(1 - ageS, 2) * 0.45, 0.6);
      for (let k = 0; k < 22; k++) {
        const rzI = c.rngAt(8);
        const a = (k / 22) * TAU + rzI.range(-0.25, 0.25);
        const len = (0.12 + 0.4 * rzI.next()) * ease.outCubic(ageS);
        s.line(Math.cos(a) * 0.03, Math.sin(a) * 0.03, Math.cos(a) * (0.03 + len), Math.sin(a) * (0.03 + len), 0.02, mix(core, col, 0.4), (1 - ageS) * 0.85, true, 0.6);
      }
    }
    // 余晖
    if (t > 0.86) {
      s.glow(0, 0, 0.1, col, 0.35 * (1 - smoothstep(0.86, 1, t)), 2);
    }
  },
});

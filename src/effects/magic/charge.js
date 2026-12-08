import { defineEffect, TAU, clamp, ease, smoothstep, spawn } from '../../core/index.js';

// 蓄力：粒子螺旋向内汇聚，核心光球变大，约 t=0.8 时迸出一圈脉冲环
const T = 0.8; // 迸发时刻

export default defineEffect({
  id: 'magic.charge',
  name: '蓄力',
  category: 'magic',
  desc: '粒子螺旋向内汇聚，核心光球逐渐变大，最后迸出一圈脉冲环',
  fps: 16,
  frames: 18,
  params: { color: '#ffd166', core: '#ffffff', radius: 0.78, particles: 16 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'radius', label: '汇聚半径', type: 'range', min: 0.4, max: 0.92, step: 0.01 },
    { key: 'particles', label: '粒子数', type: 'int', min: 4, max: 40, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const n = Math.max(1, Math.round(c.p.particles));
    c.pts = spawn(c.fork('pts'), n, (r, i) => ({
      a: (i / n) * TAU + r.range(-0.2, 0.2), delay: r.range(0, 0.3), life: r.range(0.4, 0.55),
      turns: r.range(0.7, 1.3) * r.sign(), rr: r.range(0.7, 1), size: r.range(0.06, 0.1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius;
    const gather = ease.inQuad(clamp(t / T));
    const out = 1 - smoothstep(0.9, 1, t); // 末帧完全消散
    if (out <= 0.004) return;
    const flash = smoothstep(T, T + 0.07, t);
    // 核心光球：逐渐变大，迸发瞬间闪白
    const orb = (0.09 + 0.24 * gather) * (1 + 0.45 * flash);
    s.glow(0, 0, orb * 3, col, (0.4 + 0.5 * gather) * out, 2.2);
    s.disc(0, 0, orb, col, (0.45 + 0.5 * gather) * out, 0.5, true);
    s.disc(0, 0, orb * 0.6, core, (0.4 + 0.6 * gather) * out, 0.5, true);
    if (flash > 0) s.glint(0, 0, 0.2 + 0.4 * flash, core, flash * out);
    // 粒子：螺旋向内收拢，带短拖尾
    const pos = (pt, age) => {
      const r = R * pt.rr * (1 - ease.inQuad(clamp(age))), an = pt.a + age * pt.turns * TAU;
      return [Math.cos(an) * r, Math.sin(an) * r];
    };
    for (const pt of c.pts) {
      const age = (t - pt.delay) / pt.life;
      if (!(age >= 0 && age < 1)) continue;
      const al = Math.min(1, age * 5) * out;
      for (let j = 0; j < 3; j++) { // 沿螺旋轨迹的短拖尾
        const [xa, ya] = pos(pt, age - j * 0.05), [xb, yb] = pos(pt, age - (j + 1) * 0.05);
        s.line(xa, ya, xb, yb, 0.06 - j * 0.014, col, al * (1 - j / 3), true);
      }
      const [x, y] = pos(pt, age);
      s.glint(x, y, pt.size, core, al);
    }
    // 脉冲环
    if (t > T) {
      const b = clamp((t - T) / (1 - T));
      const rr = 0.16 + b * R * 1.02, al = (1 - b * b) * out;
      s.ring(0, 0, rr, 0.1 * (1 - 0.4 * b), col, al, 0.6);
      s.ring(0, 0, rr, 0.035, core, al, 0.6);
    }
  },
});

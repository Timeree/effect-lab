import { defineEffect, TAU, clamp, mix } from '../../core/index.js';

export default defineEffect({
  id: 'magic.gravitywell',
  name: '引力涡井',
  category: 'magic',
  desc: '星屑沿弯曲轨道坠入发光奇点，外缘涟漪与吸积环持续流转',
  loop: true,
  fps: 13,
  frames: 16,
  params: { color: '#8d72ff', core: '#b9f8ff', radius: 0.72, arms: 4, stars: 28, pull: 2 },
  schema: [
    { key: 'color', label: '星云色', type: 'color' },
    { key: 'core', label: '奇点色', type: 'color' },
    { key: 'radius', label: '影响半径', type: 'range', min: 0.35, max: 0.88, step: 0.01 },
    { key: 'arms', label: '旋臂数量', type: 'int', min: 2, max: 7, step: 1 },
    { key: 'stars', label: '星尘数量', type: 'int', min: 8, max: 48, step: 1 },
    { key: 'pull', label: '旋臂扭曲', type: 'range', min: 0.5, max: 3.5, step: 0.1 },
  ],
  post: { levels: 8, dither: 0.6, bloom: 0.42 },
  init(c) {
    const rng = c.fork('stars');
    c.stars = Array.from({ length: 48 }, () => ({
      a: rng.angle(), r: Math.sqrt(rng.range(0.06, 1)), size: rng.range(0.008, 0.025),
      speed: rng.int(1, 3), phase: rng.next(), brightness: rng.range(0.35, 1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const color = c.color('color'), core = c.color('core');
    const R = clamp(p.radius, 0.3, 0.9), arms = Math.max(2, Math.round(p.arms));
    const pull = clamp(p.pull, 0.5, 3.5);
    s.glow(0, 0, 0.27, color, 0.42, 1.4);
    // 两个同心脉冲的相位整数化，循环首尾相接。
    for (let k = 0; k < 2; k++) {
      const u = (t + k / 2) % 1;
      const rr = 0.23 + 0.7 * u;
      s.ring(0, 0, rr, 0.018, mix(color, core, 1 - u), Math.sin(Math.PI * u) ** 2 * 0.46, 0.8);
    }
    s.ellipse(0, 0, 0.16, 0.075, core, 0.75, 0.85, true, t * TAU);
    s.disc(0, 0, 0.095, '#080711', 0.98, 0.15, false);
    s.ring(0, 0, 0.115, 0.018, core, 0.95, 0.5);
    for (let i = 0; i < arms; i++) {
      const a0 = (i / arms) * TAU;
      let px = 0, py = 0;
      for (let j = 0; j <= 36; j++) {
        const u = j / 36;
        const r = 0.16 + u * R;
        const a = a0 + t * TAU + (1 - u) * pull * TAU * 0.72;
        const x = Math.cos(a) * r, y = Math.sin(a) * r;
        const alpha = 0.18 + 0.68 * Math.sin(Math.PI * u) ** 0.6;
        if (j) {
          s.line(px, py, x, y, 0.024 * (0.4 + u), color, alpha, true, 0.25);
          if (j % 6 === 0) s.glow(x, y, 0.045 * (0.5 + u), core, alpha * 0.52, 2);
        }
        px = x; py = y;
      }
    }
    const n = Math.min(c.stars.length, Math.max(0, Math.round(p.stars)));
    for (let i = 0; i < n; i++) {
      const q = c.stars[i];
      const u = (t * q.speed + q.phase) % 1;
      const r = 0.12 + (q.r * R) * (1 - u * 0.68);
      const a = q.a + t * TAU * q.speed + (1 - u) * pull * 2;
      const x = Math.cos(a) * r, y = Math.sin(a) * r;
      const alpha = q.brightness * Math.sin(Math.PI * u) ** 2;
      s.glow(x, y, q.size * 2.5, i % 4 === 0 ? core : color, alpha * 0.5, 2);
      s.disc(x, y, q.size, core, alpha, 0.3, true);
    }
  },
});

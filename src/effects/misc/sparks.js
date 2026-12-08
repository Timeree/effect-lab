import { defineEffect, TAU, mix, scale, spawn } from '../../core/index.js';

// 电火花：从一点迸出的明亮条状火花，带阻力与轻微下坠，由炽热逐渐冷却
// 叠加：起爆冲击环、缓慢下坠的余烬与闪烁星芒
export default defineEffect({
  id: 'misc.sparks',
  name: '电火花',
  category: 'misc',
  desc: '从一点迸出的条状火花：带阻力与轻微下坠，由炽热逐渐冷却',
  fps: 18,
  frames: 14,
  params: { color: '#ffb03a', core: '#fff4d0', count: 26, velocity: 1.5, gravity: 0.25, spread: 360 },
  schema: [
    { key: 'color', label: '火花色', type: 'color' },
    { key: 'core', label: '炽热色', type: 'color' },
    { key: 'count', label: '数量', type: 'range', min: 4, max: 60, step: 1 },
    { key: 'velocity', label: '初速', type: 'range', min: 0.3, max: 1.6, step: 0.01 },
    { key: 'gravity', label: '下坠', type: 'range', min: 0, max: 0.5, step: 0.01 },
    { key: 'spread', label: '飞散角度', type: 'range', min: 20, max: 360, step: 5 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const half = ((c.p.spread * Math.PI) / 180) / 2;
    c.sp = spawn(c.fork('sparks'), Math.round(c.p.count), (r) => {
      const delay = r.range(0, 0.1);
      const a = -Math.PI / 2 + (r.next() - 0.5) * 2 * half; // 以正上方为轴展开
      const v = c.p.velocity * r.range(0.5, 1);
      return {
        delay, life: r.range(0.5, 1 - delay),
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        drag: 0.5 + 0.3 * c.p.velocity, g: c.p.gravity,
        w: r.range(0.05, 0.085), lag: r.range(0.25, 0.5),
      };
    });
    // 慢速余烬：初速小、下坠更明显，最后闪烁熄灭
    c.embers = spawn(c.fork('embers'), Math.max(6, Math.round(c.p.count * 0.55)), (r) => {
      const delay = r.range(0, 0.3);
      const a = -Math.PI / 2 + (r.next() - 0.5) * 2 * half;
      const v = c.p.velocity * r.range(0.12, 0.42);
      return {
        delay, life: r.range(0.55, 1 - delay), vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        g: c.p.gravity * 1.5 + 0.06, drag: 0.9, w: r.range(0.012, 0.03), tw: r.int(1, 3), ph: r.next(),
      };
    });
  },
  render(c) {
    const { s, t } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame * 17 + 3);
    const f0 = Math.max(0, 1 - t / 0.22); // 起爆闪光
    if (f0 > 0) {
      s.disc(0, 0, 0.3 * (0.5 + 0.5 * f0), col, f0, 1, true);
      s.disc(0, 0, 0.15 * (0.5 + 0.5 * f0), core, f0, 1, true);
      s.glow(0, 0, 0.42 * (0.6 + 0.4 * f0), col, f0 * 0.4, 2);
    }
    // 起爆后向外扩散的薄冲击环
    if (t < 0.42) {
      const g = 1 - Math.pow(1 - Math.min(1, t / 0.42), 2);
      s.ring(0, 0, 0.05 + 0.34 * g, 0.025, col, (1 - t / 0.42) * 0.5, 0.7, true);
    }
    // 余烬：慢速下坠、闪烁
    for (const e of c.embers) {
      const age = (t - e.delay) / e.life;
      if (!(age >= 0 && age < 1)) continue;
      const k = (1 - Math.exp(-e.drag * age)) / e.drag;
      const x = e.vx * k, y = e.vy * k + e.g * age * age;
      const fade = Math.pow(1 - age, 0.9);
      const tw = 0.55 + 0.45 * Math.sin(age * TAU * e.tw + e.ph * TAU);
      s.glow(x, y, e.w * 1.8, mix(col, core, 0.4), fade * tw * 0.5, 2);
      if (e.w > 0.019) s.glint(x, y, e.w * 1.4, core, fade * tw * 0.5, e.ph * 3 + t * TAU);
    }
    // 主火花条：带阻力和下坠，逐渐冷却
    for (const sp of c.sp) {
      const age = (t - sp.delay) / sp.life;
      if (!(age >= 0 && age < 1)) continue;
      const pos = (a) => {
        const k = (1 - Math.exp(-sp.drag * a)) / sp.drag;
        return [sp.vx * k, sp.vy * k + sp.g * a * a];
      };
      const head = pos(age), tail = pos(Math.max(0, age - sp.lag));
      const fade = Math.pow(1 - age, 0.45);
      const heat = 1 - age; // 1 = 炽热，0 = 冷却
      const cc = heat > 0.5 ? mix(col, core, (heat - 0.5) * 2) : scale(col, 0.75 + heat * 0.5);
      const w = sp.w * (0.6 + 0.4 * heat);
      s.line(head[0], head[1], tail[0], tail[1], w, cc, fade, true, 0.85);
      if (heat > 0.5) {
        const mid = pos(Math.max(0, age - sp.lag * 0.45));
        s.line(head[0], head[1], mid[0], mid[1], w * 0.5, core, fade, true, 0.5);
      }
      // 刚迸出时头部的小星芒
      if (age < 0.18 && fr.next() < 0.6) {
        const a = 0.35 + 0.4 * fr.next();
        s.glint(head[0], head[1], w * 1.6, core, a, fr.next() * Math.PI);
      }
    }
  },
});

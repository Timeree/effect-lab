import { defineEffect, TAU, ease, scale, spawn } from '../../core/index.js';

// 尘土：落地 / 踏步扬起的一圈小尘团
// 叠加：细小的沙砾、被踢起又落回的碎块、双环冲击与逐帧明暗扰动
export default defineEffect({
  id: 'misc.dust',
  name: '尘土',
  category: 'misc',
  desc: '落地、踏步时扬起的一圈小尘团，向外扩散后消散',
  fps: 16,
  frames: 14,
  params: { color: '#d9c7a3', count: 12, radius: 0.6 },
  schema: [
    { key: 'color', label: '尘土色', type: 'color' },
    { key: 'count', label: '尘团数', type: 'range', min: 3, max: 30, step: 1 },
    { key: 'radius', label: '扩散半径', type: 'range', min: 0.2, max: 0.9, step: 0.01 },
  ],
  post: { levels: 7, dither: 0.5, bloom: 0 },
  init(c) {
    const n = Math.round(c.p.count);
    c.puffs = spawn(c.fork('dust'), n, (r, i) => {
      const delay = r.range(0, 0.12);
      return {
        a: (i / n) * TAU + r.range(-0.2, 0.2), delay, life: r.range(0.55, 1 - delay),
        d: r.range(0.7, 1), size: r.range(0.12, 0.2), seed: r.next() * 10, tone: r.range(0.85, 1.15),
      };
    });
    // 细沙砾：飞得更远、更小，快速淡出
    c.grit = spawn(c.fork('grit'), Math.round(n * 2), (r) => {
      const delay = r.range(0, 0.14);
      return {
        a: r.angle(), delay, life: r.range(0.45, 1 - delay), d: r.range(0.3, 1.15),
        sz: r.range(0.01, 0.03), tone: r.range(0.7, 1.12), lift: r.range(0.08, 0.5),
      };
    });
    // 被踢起又受重力落回的碎块
    c.chunks = spawn(c.fork('chunks'), Math.max(3, Math.round(n * 0.35)), (r) => {
      const delay = r.range(0, 0.1);
      return {
        a: r.angle(), delay, life: r.range(0.5, 1 - delay), d: r.range(0.2, 0.85),
        sz: r.range(0.018, 0.04), g: r.range(0.25, 0.7),
      };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color');
    const fade = 1 - t;
    const fr = c.rngAt(c.frame * 13 + 5); // 逐帧明暗
    // 贴地的尘环：主环 + 稍晚的内环
    s.ring(0, 0, p.radius * 0.55 * ease.outCubic(t), 0.07, col, 0.3 * fade * fade, 1, false);
    const rg = Math.max(0, t - 0.12) / 0.88;
    s.ring(0, 0, p.radius * 0.3 * ease.outCubic(rg), 0.04, col, 0.16 * (1 - rg) * fade, 1, false);
    for (const pf of c.puffs) {
      const age = (t - pf.delay) / pf.life;
      if (!(age >= 0 && age < 1)) continue;
      const out = ease.outCubic(age);
      const dist = p.radius * pf.d * out;
      // 一边扩散一边被扰动，轮廓更松散
      const wob = Math.sin(age * 6 + pf.seed) * 0.03 * out;
      const x = Math.cos(pf.a) * dist + wob;
      const y = Math.sin(pf.a) * dist + Math.cos(age * 5 + pf.seed * 1.3) * 0.02 * out;
      const r = pf.size * (0.55 + 0.9 * out) * (1 - 0.3 * age);
      const a = Math.min(1, age / 0.1) * Math.pow(1 - age, 0.7) * (0.85 + 0.25 * fr.next());
      const cc = scale(col, pf.tone);
      s.puff(x, y + r * 0.2, r, scale(cc, 0.7), a, 0.4, pf.seed, 0.2); // 暗面
      s.puff(x, y, r * 0.85, cc, a, 0.4, pf.seed + 2, 0.2); // 亮面
      // 外缘一小团碎云，让尘团有层次
      s.puff(x + Math.cos(pf.a) * r * 0.4, y + Math.sin(pf.a) * r * 0.3, r * 0.5, cc, a * 0.5, 0.5, pf.seed + 6, 0.3);
    }
    // 细沙砾
    for (const g of c.grit) {
      const age = (t - g.delay) / g.life;
      if (!(age >= 0 && age < 1)) continue;
      const out = ease.outCubic(age);
      const dist = p.radius * g.d * out;
      const x = Math.cos(g.a) * dist, y = Math.sin(g.a) * dist - g.lift * Math.sin(Math.PI * age) * 0.35;
      const a = Math.min(1, age / 0.08) * Math.pow(1 - age, 1.2);
      s.disc(x, y, g.sz * (0.6 + 0.6 * age), scale(col, g.tone), a * 0.7, 0.7, false);
      if (g.tone > 1.02) s.add(x, y, scale(col, 1.15), a * 0.5);
    }
    // 碎块：抛物线落地
    for (const ch of c.chunks) {
      const age = (t - ch.delay) / ch.life;
      if (!(age >= 0 && age < 1)) continue;
      const dist = p.radius * ch.d * ease.outCubic(age);
      const x = Math.cos(ch.a) * dist, y = Math.sin(ch.a) * dist + ch.g * age * age;
      const a = Math.min(1, age / 0.08) * Math.pow(1 - age, 1.1);
      s.disc(x, y, ch.sz, scale(col, 0.72), a * 0.9, 0.5, false);
      s.line(x, y - ch.sz, x, y + ch.sz, 0.01, scale(col, 0.85), a * 0.6, false); // 小阴影
    }
  },
});

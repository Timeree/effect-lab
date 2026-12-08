import { defineEffect, TAU, mix, spawn, energyRamp } from '../../core/index.js';

// 火焰燃烧：一片燃烧的火焰（俯视的篝火 / 地面火），用滚动噪声做出跳动的火舌
// 叠加：上升的火星余烬、上方袅袅的烟、逐帧明灭与更细的高频火舌
export default defineEffect({
  id: 'misc.fire',
  name: '火焰燃烧',
  category: 'misc',
  desc: '一片燃烧的火焰：滚动噪声做出跳动的火舌，火焰、蓝火、绿火三种样式',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#ff6a1f', core: '#fff0a8', radius: 0.6, intensity: 1, style: 'flame' },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '焰心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['flame', '火焰'], ['blue', '蓝火'], ['green', '绿火']] },
    { key: 'radius', label: '范围', type: 'range', min: 0.2, max: 0.8, step: 0.01 },
    { key: 'intensity', label: '强度', type: 'range', min: 0.4, max: 2, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.3 },
  init(c) {
    // 上升的火星（整 2 圈 → 无缝）
    c.embers = spawn(c.fork('embers'), 26, (r) => ({
      ph: r.next(), x: r.range(-0.7, 0.7), rise: r.range(0.4, 1), sz: r.range(0.01, 0.03),
      b: r.range(0.3, 0.9), sw: r.range(-0.08, 0.08), f: r.int(2, 4),
    }));
    // 火焰上方袅袅的烟
    c.smoke = spawn(c.fork('smoke'), 8, (r) => ({
      ph: r.next(), x: r.range(-0.35, 0.35), rise: r.range(0.32, 0.72),
      sz: r.range(0.1, 0.2), b: r.range(0.4, 1), drift: r.range(-0.08, 0.08),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    let col = c.color('color'), core = c.color('core');
    if (p.style === 'blue') { col = mix(col, [0.16, 0.45, 1], 0.9); core = mix(core, [0.88, 0.96, 1], 0.7); }
    else if (p.style === 'green') { col = mix(col, [0.22, 1, 0.32], 0.9); core = mix(core, [0.94, 1, 0.82], 0.7); }
    const R = p.radius, P = 4, oy = 0.32; // 整数周期 → 无缝
    const ramp = energyRamp(col, core, 0.3);
    // 逐帧独立随机：火焰整体明灭
    const fr = c.rngAt(c.frame * 37 + 5);
    const gain = 0.86 + 0.28 * fr.next();
    // 上方飘起的烟（先画，被火压住底部）
    for (const sm of c.smoke) {
      const u = (t * 2 + sm.ph) % 1; // 整 2 次循环 → 无缝
      const y = oy - 0.25 - u * sm.rise;
      const x = sm.x * (1 + 0.5 * u) + sm.drift * u * 4;
      const a = Math.sin(Math.PI * u) * 0.12 * sm.b;
      if (a <= 0.01) continue;
      s.puff(x, y, sm.sz * (0.5 + 0.9 * u), mix(col, [0.42, 0.42, 0.48], 0.75), a, 0.5, sm.ph * 9, 0.35);
    }
    s.disc(0, oy, R * 1.6, col, 0.2 * p.intensity * gain, 1, true); // 地面辉光
    s.each((x, y, px, py) => {
      const yy = y - oy;
      const d = Math.hypot(x / (R * (yy < 0 ? 0.9 : 1.15)), yy / (R * (yy < 0 ? 1.55 : 0.7))); // 上长下短的火形
      const base = 1.15 - d;
      if (base <= 0) return;
      const n = noise.pfbm2(x * 3.2 + 5, yy * 2.2 + t * P, P, 3); // 整体翻滚
      const st = noise.pfbm2(x * 7 + 11, yy * 1.4 + t * P * 2, P, 2); // 竖向火舌
      const ft = noise.pfbm2(x * 11 + 7, yy * 7 + t * P * 3, P * 3, 2); // 高频抖动的细火舌
      const h = (base * 0.85 + ((n - 0.5) * 1.5 + (st - 0.5) * 0.9 + (ft - 0.5) * 0.4) * Math.min(1, base * 2.2)) * gain;
      if (h > 0.02) s.heatPx(px, py, h * p.intensity);
    });
    s.emit(ramp, false, 1);
    // 井喷的火星：向上飘、闪烁后熄灭
    for (const e of c.embers) {
      const u = (t * 2 + e.ph) % 1; // 整 2 次循环 → 无缝
      const y = oy - 0.18 - u * e.rise;
      const x = e.x * (0.55 + 0.45 * u) + e.sw * Math.sin(u * TAU * e.f + e.ph * TAU);
      const tw = 0.55 + 0.45 * Math.sin((t * e.f + e.ph) * TAU);
      const a = Math.sin(Math.PI * u) * e.b * tw * (0.7 + 0.4 * fr.next());
      const c2 = mix(col, core, 0.45);
      s.line(x, y, x, y + e.sz * (1.2 + u), e.sz * 0.7, c2, a * 0.75, true, 0.85);
      s.glow(x, y, e.sz * 2, e.sz > 0.02 ? core : col, a * 0.45, 2);
    }
  },
});

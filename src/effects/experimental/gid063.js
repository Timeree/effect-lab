import { defineEffect, TAU, fract, clamp, spawn } from '../../core/index.js';

// GID-063 冻结：体内悬浮并缓慢旋转的冰晶，外层冷雾、边缘冰棱与飘落的霜屑
export default defineEffect({
  id: 'exp.063',
  name: 'GID-063 冻结',
  category: 'experimental',
  desc: '角色被寒冰封住：体内悬浮着缓慢自转的冰晶，外侧冷雾流动、边缘结出冰棱，霜屑缓缓飘落',
  loop: true,
  fps: 14,
  frames: 18,
  params: { color: '#4fd4ff', core: '#eaffff', crystals: 7, radius: 0.6, flecks: 14, motes: 10 },
  schema: [
    { key: 'color', label: '冰色', type: 'color' },
    { key: 'core', label: '霜芯色', type: 'color' },
    { key: 'crystals', label: '冰晶数', type: 'int', min: 3, max: 14, step: 1 },
    { key: 'radius', label: '冰封范围', type: 'range', min: 0.35, max: 0.8, step: 0.01 },
    { key: 'flecks', label: '霜屑数', type: 'range', min: 0, max: 30, step: 1 },
    { key: 'motes', label: '寒气微尘', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.28 },
  init(c) {
    const r = c.fork('crystals');
    c.crystals = spawn(r, Math.round(c.p.crystals), (rg) => {
      const a = rg.angle(), rr = Math.sqrt(rg.next()) * 0.66;
      return {
        x: Math.cos(a) * rr, y: Math.sin(a) * rr * 1.15,
        rot: rg.angle(), spin: rg.pick([1, 1, 2, -1]),
        size: rg.range(0.13, 0.24), tw: rg.next(),
      };
    });
    c.flecks = spawn(c.fork('flecks'), Math.round(c.p.flecks), (rg) => ({
      ph: rg.next(), x: rg.range(-0.72, 0.72), fall: rg.range(1.2, 1.8),
      amp: rg.range(0.02, 0.08), size: rg.range(0.014, 0.032), tw: rg.next(),
    }));
    const rim = c.fork('rim');
    c.rim = [];
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * TAU + rim.range(-0.12, 0.12);
      c.rim.push({ a, len: rim.range(0.03, 0.1), w: rim.range(0.015, 0.03), ph: rim.next() });
    }
    // 冰壳内悬浮的寒气微尘：缓慢上浮并明灭
    c.motes = spawn(c.fork('motes'), Math.round(c.p.motes), (rg) => ({
      ph: rg.next(), x: rg.range(-0.62, 0.62), y0: rg.range(-0.55, 0.6),
      rise: rg.range(0.22, 0.55), amp: rg.range(0.02, 0.07),
      size: rg.range(0.012, 0.028), tw: rg.next(),
    }));
    // 底部升起的淡冷雾
    c.vapor = spawn(c.fork('vapor'), 6, (rg) => ({
      ph: rg.next(), x: rg.range(-0.42, 0.42), y0: rg.range(0.5, 0.76),
      rise: rg.range(0.3, 0.6), size: rg.range(0.09, 0.17), tw: rg.next(),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = clamp(p.radius, 0.3, 0.85);
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    // 逐帧微弱的冰面反光，让边缘冰棱有细碎的明灭
    const shimmer = 0.86 + 0.14 * c.rngAt((c.frame | 0) * 13 + 5).next();
    // 冰封本体：椭圆冰壳，内部偏暗、边缘结霜
    s.eachIn(0, 0, R * 1.4, (x, y, px, py) => {
      const ex = x / R, ey = y / (R * 1.15);
      const d = Math.hypot(ex, ey);
      if (d >= 1.02) return;
      const n = noise.pfbm2(x * 3 + 5, y * 3 + 5 - t * 4, 4, 3);
      const inner = Math.pow(Math.max(0, 1 - d), 1.5);
      const rim = Math.max(0, 1 - Math.abs(d - 0.95) / 0.09);
      const v = (0.1 + inner * 0.3 + rim * 0.6) * (0.55 + 0.55 * n);
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v * 0.8));
      const k = (rim * 0.8 + inner * 0.25) * n * 0.6;
      if (k > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(0.7, k));
      // 冰壳上缓缓游走的霜裂纹：旋转采样让噪声首尾闭合
      const ang = Math.atan2(ey, ex) + t * TAU;
      const crack = noise.ridged(Math.cos(ang) * 3.2 + 2, Math.sin(ang) * 3.2 + 5 + d * 1.2, 3);
      const cl = Math.pow(crack, 6) * Math.max(0, 1 - Math.abs(d - 0.62) / 0.52) * shimmer;
      if (cl > 0.012) s.addPx(px, py, core[0], core[1], core[2], Math.min(0.55, cl * 0.5));
    });
    // 边缘冰棱：一圈长短不一的尖刺
    for (const sp of c.rim) {
      const tw = (0.65 + 0.35 * Math.sin((t + sp.ph) * TAU * 2)) * shimmer;
      const r0 = R * 0.98, r1 = R * 0.98 + sp.len;
      const x0 = Math.cos(sp.a) * r0, y0 = Math.sin(sp.a) * r0 * 1.15;
      const x1 = Math.cos(sp.a) * r1, y1 = Math.sin(sp.a) * r1 * 1.15;
      s.line(x0, y0, x1, y1, sp.w, col, 0.65 * tw, true, 0.85, 0.7);
      s.line(x0, y0, x0 + (x1 - x0) * 0.55, y0 + (y1 - y0) * 0.55, sp.w * 0.4, core, 0.5 * tw, true, 0.8, 0.7);
    }
    // 冰晶：六向针状晶体 + 六边形轮廓，整体按整数圈自转
    for (const cr of c.crystals) {
      const a0 = cr.rot + cr.spin * t * TAU;
      const tw = 0.65 + 0.35 * Math.sin((t + cr.tw) * TAU * 2);
      const sz = cr.size * (0.9 + 0.1 * tw);
      s.glow(cr.x, cr.y, sz * 1.5, col, 0.3 * tw, 1.7);
      for (let k = 0; k < 3; k++) {
        const a = a0 + (k * Math.PI) / 3;
        const dx = Math.cos(a) * sz, dy = Math.sin(a) * sz;
        const w = 0.02 + sz * 0.055;
        s.line(cr.x - dx, cr.y - dy, cr.x, cr.y, w, col, 0.65 * tw, true, 0.8, 0.7);
        s.line(cr.x, cr.y, cr.x + dx, cr.y + dy, w, col, 0.95 * tw, true, 0.8, 0.7);
        s.line(cr.x, cr.y, cr.x + dx * 0.6, cr.y + dy * 0.6, w * 0.5, core, 0.7 * tw, true, 0.75, 0.7);
      }
      // 六边形冰晶轮廓
      const hr = sz * 0.52;
      for (let k = 0; k < 6; k++) {
        const a = a0 + (k * TAU) / 6;
        const b = a0 + ((k + 1) * TAU) / 6;
        s.line(cr.x + Math.cos(a) * hr, cr.y + Math.sin(a) * hr,
          cr.x + Math.cos(b) * hr, cr.y + Math.sin(b) * hr,
          0.02, col, 0.5 * tw, true, 0, 0.7);
      }
      s.glint(cr.x, cr.y, sz * 0.65, core, 0.85 * tw, a0, 0.16);
      // 绕冰晶漂浮的细小碎冰，强化晶体的层次
      for (let k = 0; k < 3; k++) {
        const oa = a0 * 0.5 + k * (TAU / 3) + t * TAU * 2;
        const orb = sz * (1.15 + 0.18 * Math.sin((t + cr.tw + k * 0.2) * TAU * 2));
        const sx = cr.x + Math.cos(oa) * orb;
        const sy = cr.y + Math.sin(oa) * orb * 0.9;
        s.line(sx - 0.012, sy, sx + 0.012, sy, 0.008, col, 0.4 * tw, true, 0.7);
        s.line(sx, sy - 0.012, sx, sy + 0.012, 0.008, col, 0.4 * tw, true, 0.7);
        s.add(sx, sy, core, 0.45 * tw);
      }
    }
    // 霜屑：每循环从上方飘落一次，横向摇摆整数周期
    for (const f of c.flecks) {
      const u = fract(t + f.ph);
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const x = f.x + Math.sin((u * 2 + f.ph) * TAU) * f.amp;
      const y = -0.95 + u * f.fall * 1.5;
      const a = fade * (0.55 + 0.45 * Math.sin((u * 2 + f.tw) * TAU));
      s.glow(x, y, f.size * 2.4, col, a * 0.45, 1.7);
      s.add(x, y, core, a * 0.9);
    }
    // 寒气微尘：冰壳内缓缓上浮的细小晶点
    for (const m of c.motes) {
      const u = fract(t + m.ph);
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const x = m.x + Math.sin((u * 2 + m.tw) * TAU) * m.amp;
      const y = m.y0 - u * m.rise;
      const tw = 0.45 + 0.55 * Math.sin((u * 3 + m.tw * 2) * TAU);
      s.glow(x, y, m.size * 2.6, col, fade * tw * 0.34, 1.8);
      s.add(x, y, core, fade * tw * 0.7);
    }
    // 底部冷雾：缓慢升腾又消散的淡色气团
    for (const v of c.vapor) {
      const u = fract(t + v.ph);
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const x = v.x + Math.sin((u * 2 + v.tw) * TAU) * 0.06;
      const y = v.y0 - u * v.rise;
      s.puff(x, y, v.size * (0.8 + 0.5 * u), col, fade * 0.1, 0.6, v.tw * 7, 0.85);
    }
  },
});

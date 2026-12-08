import { defineEffect, TAU, clamp, ease, smoothstep, spawn } from '../../core/index.js';

// 冰霜新星：从中心放射出的冰晶尖刺、霜环与雪花粒子
// 增强：双层霜环、尖刺端点星芒、次级细冰射线、漂浮冰尘与冰晶碎屑。
export default defineEffect({
  id: 'magic.frost',
  name: '冰霜新星',
  category: 'magic',
  desc: '从中心放射出锐利的冰晶尖刺，伴随霜环与飘散的雪花',
  fps: 16,
  frames: 16,
  params: { color: '#7fd8ff', core: '#ffffff', shards: 8, radius: 0.8, chips: 14 },
  schema: [
    { key: 'color', label: '冰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'shards', label: '冰刺数', type: 'int', min: 3, max: 16, step: 1 },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.92, step: 0.01 },
    { key: 'chips', label: '冰晶碎屑', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.25 },
  init(c) {
    const n = Math.max(1, Math.round(c.p.shards)), r = c.fork('shards');
    // 长短相间的冰刺
    c.sh = Array.from({ length: n }, (_, i) => ({
      a: (i / n) * TAU + r.range(-0.08, 0.08), len: i % 2 === 0 ? r.range(0.85, 1) : r.range(0.5, 0.7), w: r.range(0.08, 0.11),
    }));
    c.flakes = spawn(c.fork('flakes'), 14, (r2) => ({
      a: r2.angle(), rr: r2.range(0.25, 1), delay: r2.range(0.05, 0.4), life: r2.range(0.35, 0.55),
      size: r2.range(0.05, 0.09), spin: r2.range(-1.5, 1.5),
    }));
    // 向外飞散的冰晶碎屑
    c.chips = spawn(c.fork('chips'), Math.max(0, Math.round(c.p.chips)), (r2) => ({
      a: r2.angle(), rr: r2.range(0.35, 1.05), delay: r2.range(0.04, 0.5), life: r2.range(0.3, 0.52),
      size: r2.range(0.022, 0.055), spin: r2.range(-2.4, 2.4), b: r2.range(0.4, 1), drift: r2.range(-0.08, 0.08),
    }));
    // 漂浮冰尘
    c.motes = spawn(c.fork('motes'), 20, (r2) => ({
      a: r2.angle(), rr: r2.range(0.15, 0.9), ph: r2.range(0, 1), tw: r2.range(0.4, 1.2), size: r2.range(0.012, 0.03),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, n = c.sh.length;
    const out = 1 - smoothstep(0.55, 1, t); // 末帧完全消散
    if (out <= 0.004) return;
    const grow = ease.outCubic(clamp(t / 0.3));
    const fr = c.rngAt(c.frame * 61 + 17);
    // 冰晶尖刺：根部宽、尖端锐利，由冰色渐变到白
    s.eachIn(0, 0, R + 0.04, (x, y, px, py) => {
      for (const sh of c.sh) {
        const ca = Math.cos(sh.a), sa = Math.sin(sh.a);
        const u = x * ca + y * sa, v = Math.abs(y * ca - x * sa);
        const len = R * sh.len * grow;
        if (u < 0 || u > len) continue;
        const k = u / len, w = R * sh.w * (1 - k) + 0.012;
        if (v > w) continue;
        const e = 1 - v / w, m = clamp(0.05 + 0.55 * k);
        s.addPx(px, py, col[0] + (core[0] - col[0]) * m, col[1] + (core[1] - col[1]) * m, col[2] + (core[2] - col[2]) * m, out * (0.55 + 0.45 * e));
        if (e > 0.6) s.addPx(px, py, core[0], core[1], core[2], out * 0.55 * (e - 0.6) * 2.5);
      }
    });
    // 次级细冰射线：填补主冰刺之间的空隙
    for (let i = 0; i < n; i++) {
      const sh = c.sh[i], a = sh.a + Math.PI / n, len = R * sh.len * 0.55 * grow;
      const ca = Math.cos(a), sa = Math.sin(a);
      s.line(0, 0, ca * len, sa * len, 0.028, col, out * 0.4 * (0.5 + 0.5 * fr.next()), true, 0.4);
      s.glow(ca * len, sa * len, 0.035, core, out * 0.3, 2);
    }
    // 霜环：向外扩张，边缘被噪声打毛
    const rr = R * (0.2 + 0.72 * ease.outCubic(clamp(t / 0.55)));
    s.eachIn(0, 0, rr + 0.1, (x, y, px, py) => {
      const k = 1 - Math.abs(Math.hypot(x, y) - rr) / 0.07;
      if (k <= 0) return;
      const a = Math.atan2(y, x);
      const n2 = noise.fbm2(Math.cos(a) * 3 + 5, Math.sin(a) * 3 + 5, 2);
      const v = k * (0.3 + 1.0 * n2) * out;
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      if (k > 0.55) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, v * 0.6));
    });
    // 第二道稀疏霜环：旋转的弧段
    const rr2 = R * (0.34 + 0.58 * ease.outCubic(clamp(t / 0.5)));
    for (let i = 0; i < 12; i++) {
      if (i % 3 === 0) continue;
      const a0 = t * TAU * 0.5 + (i / 12) * TAU;
      s.arc(0, 0, rr2, 0.03, a0, a0 + 0.3, i % 2 ? col : core, out * 0.32 * (0.5 + 0.5 * fr.next()), 0.6);
    }
    // 尖刺端点星芒：逐帧闪烁
    for (let i = 0; i < n; i++) {
      const sh = c.sh[i], len = R * sh.len * grow;
      if (len <= 0.02) continue;
      const gf = 0.45 + 0.7 * c.rngAt(c.frame * 83 + i * 19).next();
      s.glint(Math.cos(sh.a) * len, Math.sin(sh.a) * len, 0.09, core, out * 0.7 * gf, sh.a);
    }
    // 中心旋转冰晶星
    const rotC = t * TAU * 0.5;
    for (let i = 0; i < 6; i++) {
      const a = rotC + (i / 6) * TAU;
      const len = R * 0.34 * grow;
      s.line(Math.cos(a) * 0.02, Math.sin(a) * 0.02, Math.cos(a) * len, Math.sin(a) * len, 0.02, core, out * (0.3 + 0.25 * (1 - t)), true, 0.5);
    }
    s.glow(0, 0, R * 0.5, core, out * (1 - t) * 0.5, 1.8);
    s.glint(0, 0, 0.1, core, out * 0.8);
    // 雪花粒子：六角小星，边飘边转
    for (const f of c.flakes) {
      const age = (t - f.delay) / f.life;
      if (!(age >= 0 && age < 1)) continue;
      const r = R * f.rr * (0.3 + 0.7 * ease.outCubic(age));
      const x = Math.cos(f.a) * r, y = Math.sin(f.a) * r, al = Math.sin(age * Math.PI) * out;
      // 径向拖尾
      s.line(x * 0.92, y * 0.92, x, y, 0.02, col, al * 0.35, true, 0.8);
      for (let j = 0; j < 3; j++) {
        const ang = f.spin * age + (j / 3) * Math.PI, ca = Math.cos(ang) * f.size, sa = Math.sin(ang) * f.size;
        s.line(x - ca, y - sa, x + ca, y + sa, 0.04, core, al, true);
        s.line(x - ca, y - sa, x + ca, y + sa, 0.018, col, al * 0.6, true);
      }
    }
    // 冰晶碎屑：小块菱形，带自转与拖尾
    for (const q of c.chips) {
      const age = (t - q.delay) / q.life;
      if (!(age >= 0 && age < 1)) continue;
      const r = R * q.rr * (0.22 + 0.78 * ease.outCubic(age));
      const a = q.a + q.spin * age * 0.25;
      const x = Math.cos(a) * r + q.drift * age, y = Math.sin(a) * r;
      const al = Math.sin(age * Math.PI) * q.b * out;
      if (al <= 0.02) continue;
      const ca = Math.cos(q.spin * age) * q.size, sa = Math.sin(q.spin * age) * q.size;
      s.line(x - ca, y - sa, x + ca, y + sa, 0.03, col, al, true);
      s.line(x - ca, y + sa, x + ca, y - sa, 0.02, core, al * 0.7, true);
      s.glow(x, y, q.size * 1.3, col, al * 0.4, 2);
    }
    // 漂浮冰尘：缓慢旋转、逐帧明灭
    for (const m of c.motes) {
      const a = m.a + t * TAU * 0.4;
      const rr3 = m.rr * R * (1 + 0.03 * Math.sin(TAU * (t + m.ph)));
      const tw = 0.4 + 0.6 * Math.sin(TAU * (t * 2 + m.ph));
      const al = Math.max(0, tw) * m.tw * 0.25 * out;
      if (al <= 0.02) continue;
      s.glow(Math.cos(a) * rr3, Math.sin(a) * rr3, m.size * 1.8, col, al, 2);
      if (m.size > 0.024) s.glint(Math.cos(a) * rr3, Math.sin(a) * rr3, m.size * 0.8, core, al * 0.8, a);
    }
  },
});

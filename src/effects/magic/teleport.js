import { defineEffect, TAU, clamp, ease, mix, pulse, smoothstep, spawn } from '../../core/index.js';

// 传送：竖直光柱一闪、圆环向内收拢、残留星屑
// 增强：环上旋转刻度与星芒、地面扩散冲击环、光柱内流光丝、上升离子微粒。
export default defineEffect({
  id: 'magic.teleport',
  name: '传送',
  category: 'magic',
  desc: '竖直光柱一闪，圆环向内收拢，残留星屑缓缓飘散',
  fps: 16,
  frames: 14,
  params: { color: '#7fe8ff', core: '#ffffff', height: 1.2, style: 'out', runes: 12, motes: 18 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['out', '离开'], ['in', '到达']] },
    { key: 'height', label: '光柱高度', type: 'range', min: 0.5, max: 1.4, step: 0.01 },
    { key: 'runes', label: '环上刻度', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'motes', label: '残留微粒', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.dust = spawn(c.fork('dust'), Math.max(0, Math.round(c.p.motes)), (r) => ({
      a: r.angle(), rr: r.range(0.1, 0.72), delay: r.range(0.25, 0.58), life: r.range(0.28, 0.44),
      size: r.range(0.05, 0.09), drift: r.range(-0.12, 0.12), b: r.range(0.5, 1),
    }));
    // 光柱附近上升/下落的离子微粒
    c.sparks = spawn(c.fork('sparks'), 20, (r) => ({
      x: r.range(-0.24, 0.24), delay: r.range(0.03, 0.62), life: r.range(0.24, 0.42),
      size: r.range(0.02, 0.05), drift: r.range(-0.1, 0.1), b: r.range(0.4, 0.95), ph: r.range(0, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const by = 0.45, sq = 0.36; // 地面高度与纵向压扁（伪 3D 俯视）
    const arrive = p.style === 'in';
    const t0 = arrive ? 0.04 : 0.28; // 光柱闪现时刻
    const fl = pulse(t, t0, t0 + 0.08, t0 + 0.2, t0 + 0.42);
    const out = 1 - smoothstep(0.85, 1, t); // 末帧完全消散
    const fr = c.rngAt(c.frame * 41 + 9);
    // 椭圆环线段
    const seg = (r, a0, a1, w, color, al, n = 10) => {
      let px = 0, py = 0;
      for (let i = 0; i <= n; i++) {
        const ang = a0 + ((a1 - a0) * i) / n;
        const x = Math.cos(ang) * r, y = by + Math.sin(ang) * r * sq;
        if (i > 0) s.line(px, py, x, y, w, color, al, true);
        px = x; py = y;
      }
    };
    // 地面法阵刻度：外圈短径向笔画，逐帧明灭
    const nRune = Math.round(p.runes);
    const runeRot = t * TAU * 0.55;
    s.glow(0, by, 0.62, col, 0.26 * out, 1.6);
    for (let i = 0; i < nRune; i++) {
      const ang = runeRot + (i / nRune) * TAU;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const rr = 0.84;
      const flk = 0.3 + 0.75 * fr.next();
      s.line(ca * rr, by + sa * rr * sq, ca * (rr + 0.065), by + sa * (rr + 0.065) * sq, 0.026, i % 3 === 0 ? core : col, out * 0.8 * flk, true);
    }
    // 圆环向内收拢（三道环依次错开）
    for (let i = 0; i < 3; i++) {
      const k = clamp((t - i * 0.13) / 0.45);
      if (k >= 1) continue;
      const al = (0.4 + 0.6 * smoothstep(0, 0.15, k)) * (1 - smoothstep(0.8, 1, k));
      const r = 0.82 * (1 - ease.inQuad(k)) + 0.04;
      seg(r, 0, TAU, 0.055, col, al, 32);
      seg(r, 0, TAU, 0.014, core, al * 0.25, 32);
      // 环上旋转虚线弧 + 刻度
      for (let m = 0; m < 8; m++) {
        const a0 = t * TAU * 1.5 + (m / 8) * TAU;
        seg(r, a0, a0 + 0.32, 0.04, m % 2 ? core : col, al * 0.75 * (0.4 + 0.6 * fr.next()), 6);
      }
      for (let m = 0; m < 8; m++) {
        const ang = -t * TAU + (m / 8) * TAU;
        const ca = Math.cos(ang), sa = Math.sin(ang);
        s.line(ca * (r - 0.04), by + sa * (r - 0.04) * sq, ca * (r + 0.075), by + sa * (r + 0.075) * sq, 0.028, core, al * 0.9, true);
      }
      // 环上星芒
      for (let m = 0; m < 3; m++) {
        const ang = t * TAU * 1.5 + m * (TAU / 3) + i * 0.8;
        s.glint(Math.cos(ang) * r, by + Math.sin(ang) * r * sq, 0.065, core, al * 0.85 * (0.5 + 0.5 * fr.next()), ang);
      }
    }
    // 地面冲击环：光柱落点向外扩散
    const g = clamp((t - t0) / 0.32);
    if (g > 0 && g < 1) {
      const rr = 0.12 + 0.62 * ease.outCubic(g);
      seg(rr, 0, TAU, 0.04 * (1 - 0.4 * g), mix(col, core, 0.35), (1 - g) * (1 - g) * out * 0.8, 30);
      s.glow(0, by, 0.3 + 0.4 * g, col, (1 - g) * out * 0.35, 1.6);
    }
    // 竖直光柱
    if (fl > 0) {
      const H = p.height, w = 0.28;
      s.eachIn(0, by - H / 2, Math.max(H / 2, w) + 0.05, (x, y, px, py) => {
        if (y > by || y < by - H) return;
        const u = (by - y) / H; // 0 底部 → 1 顶部
        const f = Math.max(0, 1 - Math.abs(x) / w) * (1 - smoothstep(0.7, 1, u)); // 顶部收尖
        const n = noise.fbm2(x * 6 + 3, y * 3 + t * 10, 2);
        const v = Math.pow(f, 1.4) * (0.6 + 0.6 * n) * fl;
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
        const k = Math.pow(f, 4) * fl;
        if (k > 0.02) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, k));
      });
      // 光柱内向上流动的光丝
      for (let i = -2; i <= 2; i++) {
        const xb = i * w * 0.34;
        for (let j = 0; j < 4; j++) {
          const u0 = j / 4, u1 = (j + 1) / 4;
          const x0 = xb * (1 - u0) + Math.sin(u0 * 6 + t * 12 + i) * 0.025;
          const x1 = xb * (1 - u1) + Math.sin(u1 * 6 + t * 12 + i) * 0.025;
          s.line(x0, by - H * u0, x1, by - H * u1, 0.013, core, fl * 0.55 * (1 - u0), true, 0.7);
        }
      }
      s.glow(0, by, 0.55, col, fl * 0.9, 1.6);
      s.glow(0, by, 0.22, core, fl * 1.3, 2);
      s.glint(0, by, 0.4, core, fl);
    }
    // 残留星屑：离开时下落，到达时上升
    for (const d of c.dust) {
      const age = (t - d.delay) / d.life;
      if (!(age >= 0 && age < 1)) continue;
      const x = Math.cos(d.a) * d.rr + d.drift * age;
      const y = by + Math.sin(d.a) * d.rr * sq + (arrive ? -0.5 : 0.45) * age;
      const al = Math.sin(age * Math.PI) * out * d.b;
      if (al <= 0.02) continue;
      s.line(x, y - (arrive ? -0.05 : 0.05), x, y, d.size * 0.5, col, al * 0.4, true, 0.8);
      s.glow(x, y, d.size * 1.6, col, al * 0.6, 2);
      s.glint(x, y, d.size, core, al, d.a);
    }
    // 光柱附近的离子微粒：随光柱消散而淡出
    for (const q of c.sparks) {
      const age = (t - q.delay) / q.life;
      if (!(age >= 0 && age < 1)) continue;
      const x = q.x + q.drift * age + Math.sin((age * 2 + q.ph) * TAU) * 0.02;
      const y = by - (arrive ? 1 : -1) * age * 0.95 - (arrive ? 0.1 : 0);
      const al = Math.sin(age * Math.PI) * q.b * out * (0.35 + 0.65 * smoothstep(t0, t0 + 0.15, t));
      if (al <= 0.02) continue;
      s.glow(x, y, q.size * 1.5, mix(col, core, 0.3), al * 0.55, 2);
      if (q.size > 0.04) s.glint(x, y, q.size, core, al * 0.7, age * 3);
    }
  },
});

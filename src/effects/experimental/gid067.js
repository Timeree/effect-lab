import { defineEffect, TAU, clamp, fract, smoothstep, spawn } from '../../core/index.js';

// GID-067 AOE 预警：旋转危险边界 + 向内收拢的旋纹波 + 逼近的收缩环
export default defineEffect({
  id: 'exp.067',
  name: 'GID-067 落点预警',
  category: 'experimental',
  desc: '脚下的红色危险区：外圈旋转警戒刻度，内部旋纹持续转动，一圈圈波纹不断向内逼近',
  loop: true,
  fps: 16,
  frames: 18,
  params: { color: '#ff3b30', core: '#ffd0a8', radius: 0.82, arms: 3, rings: 2 },
  schema: [
    { key: 'color', label: '警戒色', type: 'color' },
    { key: 'core', label: '亮纹色', type: 'color' },
    { key: 'radius', label: '预警半径', type: 'range', min: 0.5, max: 0.95, step: 0.01 },
    { key: 'arms', label: '旋纹数', type: 'int', min: 1, max: 6, step: 1 },
    { key: 'rings', label: '波纹数', type: 'int', min: 1, max: 4, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    // 向圆心收拢的危险尘屑
    c.embers = spawn(c.fork('embers'), 10, (r) => ({
      a: r.angle(), ph: r.next(), size: r.range(0.012, 0.03),
      spin: r.pick([1, -1]), tw: r.next(),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = clamp(p.radius, 0.45, 0.98);
    const k = Math.max(1, Math.round(p.arms));
    const nr = Math.max(1, Math.round(p.rings));
    const beat = 0.5 + 0.5 * Math.sin(t * TAU * 2);
    const spin = -t * TAU * 2;
    const off = c.rngAt(41).next() * TAU;
    // 危险区内部：脉冲底色 + 旋转旋纹
    s.eachIn(0, 0, R + 0.12, (x, y, px, py) => {
      const d = Math.hypot(x, y) / R;
      if (d > 1.07) return;
      if (d < 1) {
        const fill = Math.pow(1 - d, 2.2) * (0.05 + 0.08 * beat);
        if (fill > 0.01) s.addPx(px, py, col[0], col[1], col[2], fill);
      }
      const th = Math.atan2(y, x);
      const sp = Math.pow(Math.max(0, Math.cos(k * th + d * 9 + spin)), 8);
      const env = smoothstep(1.02, 0.55, d) * smoothstep(0.08, 0.25, d) * (0.3 + 0.7 * d);
      const v = sp * env * 0.6;
      if (v > 0.01) {
        s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
        const vc = sp * sp * env * 0.35;
        if (vc > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(0.7, vc));
      }
    });
    // 外圈：旋转的警戒刻段（整圈无缝）
    const seg = 12, stepA = TAU / seg;
    for (let i = 0; i < seg; i++) {
      const a0 = i * stepA + off + t * TAU;
      s.arc(0, 0, R, 0.05, a0, a0 + stepA * 0.55, col, 0.65 + 0.25 * beat, 0.7, true);
      s.arc(0, 0, R, 0.018, a0 + stepA * 0.08, a0 + stepA * 0.42, core, 0.35 + 0.25 * beat, 0.7, true);
    }
    // 内圈固定细环
    s.ring(0, 0, R * 0.58, 0.018, col, 0.16 + 0.1 * beat, 0.8, true);
    // 逼近的收缩波纹：u 从 0 → 1，半径从外向内收，两端淡出
    for (let i = 0; i < nr; i++) {
      const u = fract(t * 2 + i / nr);
      const rr = R * (1 - 0.74 * u);
      const a = Math.sin(u * Math.PI);
      if (a <= 0.02) continue;
      s.ring(0, 0, rr, 0.05 * (1 - 0.4 * u), col, a * 0.55, 0.8, true);
      s.ring(0, 0, rr * 0.992, 0.016, core, a * 0.32, 0.8, true);
    }
    // 最外侧放射刻度，随边界缓慢旋转
    for (let i = 0; i < seg; i++) {
      const a = i * stepA + off * 0.5 - t * TAU;
      const r0 = R * 1.02, r1 = R * 1.09;
      s.line(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1,
        0.025, col, 0.4 + 0.2 * beat, true, 0.5, 0.7);
    }
    // 旋转的扫描亮弧：提示危险区正在锁定
    const sweep = t * TAU - Math.PI * 0.5;
    s.arc(0, 0, R * 0.9, 0.045, sweep - 0.55, sweep, col, 0.22 + 0.12 * beat, 0.9, true);
    s.arc(0, 0, R * 0.58, 0.02, -sweep - 0.4, -sweep, core, 0.14 + 0.1 * beat, 0.9, true);
    // 圆心准星
    s.ring(0, 0, R * 0.12, 0.012, core, 0.18 + 0.18 * beat, 0.85, true);
    for (let i = 0; i < 4; i++) {
      const a = t * TAU + i * (TAU / 4);
      const r0 = R * 0.16, r1 = R * 0.24;
      s.line(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1,
        0.016, core, 0.18 + 0.16 * beat, true, 0.4);
    }
    // 向心汇聚的尘屑：两端淡入淡出，补充危险区的吸入感
    for (const e of c.embers) {
      const u = fract(t * 2 + e.ph);
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const a = e.a + e.spin * t * TAU;
      const rr = R * (1.0 - 0.8 * u);
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const r2 = rr + 0.055;
      const tw = 0.55 + 0.45 * Math.sin((u * 3 + e.tw) * TAU);
      s.line(Math.cos(a) * r2, Math.sin(a) * r2, x, y, e.size * 0.7, col, fade * 0.35, true, 0.85);
      s.add(x, y, core, fade * tw * 0.6);
    }
  },
});

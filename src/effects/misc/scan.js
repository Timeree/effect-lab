import { defineEffect, TAU, mod, mix } from '../../core/index.js';

// 扫描：圆内旋转的扫描线 + 渐隐的扇形余辉 + 外环 + 网格
export default defineEffect({
  id: 'misc.scan',
  name: '扫描',
  category: 'misc',
  desc: '雷达扫描：旋转的扫描线、渐隐的扇形余辉、外环与网格',
  loop: true,
  fps: 16,
  frames: 24,
  params: { color: '#4dffb0', radius: 0.72, trail: 0.5, grid: 0.5 },
  schema: [
    { key: 'color', label: '扫描色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.3, max: 0.75, step: 0.01 },
    { key: 'trail', label: '余辉长度', type: 'range', min: 0.05, max: 1, step: 0.01 },
    { key: 'grid', label: '网格亮度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.25 },
  init(c) {
    const r = c.fork('blips');
    c.blips = [0, 1, 2].map(() => {
      const a = r.angle(), d = r.range(0.3, 0.8);
      return [Math.cos(a) * d, Math.sin(a) * d];
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = mix(col, [1, 1, 1], 0.75);
    const R = p.radius, a0 = t * TAU - Math.PI / 2; // 一个循环转一整圈 → 无缝
    const tr = Math.max(0.05, p.trail);
    const fr = c.rngAt(c.frame * 11 + 3); // 逐帧轻微闪烁
    s.eachIn(0, 0, R, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R) return;
      const ang = Math.atan2(y, x);
      const dd = mod(a0 - ang, TAU);
      const k = Math.max(0, 1 - dd / TAU / tr); // 0 = 扫描线，越大越旧
      const nz = c.noise.pfbm2(x * 9 + 4, y * 9 - t * 4, 4, 2); // 可以平铺的干扰噪点
      let v = k * k * 0.55 * (0.55 + 0.45 * (d / R)) * (0.82 + 0.36 * nz); // 扇形余辉
      const edge = Math.max(0, 1 - dd / 0.16); // 扫描线正前方的亮边
      v += edge * edge * 0.16;
      if (p.grid > 0) {
        const gr = Math.abs(mod((d / R) * 3 + 0.5, 1) - 0.5) * (R / 3) < 0.02; // 同心环
        const gs = Math.abs(mod((ang / TAU) * 12 + 0.5, 1) - 0.5) * (TAU / 12) * d < 0.02; // 辐条
        if (gr || gs) v = Math.max(v, 0.24 * p.grid);
      }
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], v);
    });
    for (const [bx, by] of c.blips) {
      const since = mod(a0 - Math.atan2(by, bx), TAU) / TAU; // 被扫过后的时间
      const k = Math.pow(1 - since, 3); // 扫过后逐渐熄灭
      if (k < 0.03) continue;
      s.disc(bx, by, 0.1, col, k, 1, true);
      s.disc(bx, by, 0.03, core, k, 0.3, true);
      // 被扫过时扩散的回波环
      s.ring(bx, by, 0.03 + 0.14 * since, 0.012, col, k * 0.5, 0.6);
    }
    const cx = Math.cos(a0) * R, cy = Math.sin(a0) * R;
    s.ring(0, 0, R, 0.05, col, 0.85 + 0.12 * fr.next(), 0.5);
    s.ring(0, 0, R, 0.02, core, 0.8, 0.5);
    // 外环内侧的刻度
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * TAU, r0 = R * 0.92;
      s.line(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * R, Math.sin(a) * R, 0.012, col, i % 6 ? 0.22 : 0.4, true);
    }
    s.line(0, 0, cx, cy, 0.045, col, 1, true);
    s.line(0, 0, cx, cy, 0.02, core, 1, true);
    s.glint(cx, cy, 0.12, core, 1, a0);
    // 中心的十字准星
    s.line(-0.04, 0, 0.04, 0, 0.012, core, 0.4, true);
    s.line(0, -0.04, 0, 0.04, 0.012, core, 0.4, true);
    s.disc(0, 0, 0.04, core, 1, 0.3, true);
  },
});

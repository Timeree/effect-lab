import { defineEffect, TAU, smoothstep, mix, spawn } from '../../core/index.js';

// 现身汇聚：粒子从四周螺旋收拢成形，身形亮起后再缓缓散回外圈
export default defineEffect({
  id: 'exp.070',
  name: 'GID-070 现身汇聚',
  category: 'experimental',
  desc: '发光粒子从四周螺旋向中心收拢，聚成半透明身形，随后又散回外圈',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#7cf0ff', core: '#ffffff', count: 54, radius: 0.95 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'count', label: '粒子数', type: 'int', min: 16, max: 96, step: 1 },
    { key: 'radius', label: '汇聚半径', type: 'range', min: 0.5, max: 1.1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const r = c.fork('motes');
    const n = Math.max(16, Math.min(96, Math.round(c.p.count)));
    c.motes = spawn(r, n, (q) => ({
      a: q.angle(),
      r0: q.range(0.7, 1.12),
      turn: q.chance(0.5) ? 1 : -1,
      size: q.range(0.012, 0.04),
      phase: q.angle(),
      warm: q.next(),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = Math.max(0.5, Math.min(1.1, p.radius));
    const conv = 0.5 - 0.5 * Math.cos(t * TAU); // 0 外圈 → 1 中心 → 0 外圈
    const reveal = smoothstep(0.52, 0.97, conv);
    const spin = t * TAU; // 一圈刚好回到原点
    // 身形轮廓：头 + 躯干 + 四肢的椭圆并集
    const ell = (x, y, cx, cy, rx, ry) => Math.hypot((x - cx) / rx, (y - cy) / ry) - 1;
    const bodySd = (x, y) => Math.min(
      ell(x, y, 0, -0.34, 0.17, 0.18),
      ell(x, y, 0, -0.12, 0.10, 0.14),
      ell(x, y, 0, 0.04, 0.27, 0.27),
      ell(x, y, 0, 0.22, 0.18, 0.12),
      ell(x, y, -0.11, 0.40, 0.085, 0.16),
      ell(x, y, 0.11, 0.40, 0.085, 0.16),
      ell(x, y, -0.32, 0.02, 0.075, 0.19),
      ell(x, y, 0.32, 0.02, 0.075, 0.19),
    );
    s.glow(0, 0, 0.72, col, 0.08 + reveal * 0.24, 2);
    // 身形：在粒子收拢到中心时浮现
    s.eachIn(0, 0, 0.68, (x, y, px, py) => {
      const sd = bodySd(x, y);
      if (sd > 0.45) return;
      const edge = Math.exp(-Math.pow(sd / 0.2, 2)) * reveal;
      const fill = (1 - smoothstep(0, 0.35, sd)) * reveal;
      const tint = mix(col, core, 0.16 + edge * 0.48);
      const v = fill * 0.06 + edge * 0.32;
      if (v > 0.008) s.addPx(px, py, tint[0], tint[1], tint[2], Math.min(1, v));
    });
    // 收拢的粒子：带径向拖尾
    for (const m of c.motes) {
      const a = m.a + m.turn * spin + 0.32 * Math.sin(t * TAU + m.phase) * (1 - conv);
      const rr = (m.r0 * R) * (1 - 0.84 * conv);
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr * 0.92;
      const twinkle = 0.58 + 0.42 * Math.sin(t * TAU * 2 + m.phase);
      const al = (0.16 + 0.84 * conv) * twinkle;
      const dr = 0.08 + 0.26 * (1 - conv);
      const tx = Math.cos(a) * (rr + dr), ty = Math.sin(a) * (rr + dr) * 0.92;
      const tint = mix(col, core, 0.35 + 0.45 * m.warm);
      s.line(tx, ty, x, y, m.size * 1.25, tint, al * 0.55, true, 0.85);
      s.glow(x, y, m.size * 4.2, tint, al * 0.42, 2);
      s.disc(x, y, m.size * 0.62, core, al * 0.8, 0.4, true);
    }
    // 汇聚瞬间的中心闪点
    const peak = smoothstep(0.8, 0.98, conv);
    if (peak > 0.01) s.glint(0, 0, 0.18 + 0.12 * peak, core, peak, t * TAU);
  },
});

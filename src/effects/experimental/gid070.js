import { defineEffect, TAU, smoothstep, mix, spawn } from '../../core/index.js';

// 现身汇聚：粒子从四周螺旋收拢成能量核，随即又散回外圈
export default defineEffect({
  id: 'exp.070',
  name: 'GID-070 现身汇聚',
  category: 'experimental',
  desc: '发光粒子从四周螺旋向中心收拢，聚成明亮能量核，随后又散回外圈',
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
    // 汇聚时的能量核（无固定形状，随粒子收拢而亮起）
    s.glow(0, 0, 0.72, col, 0.06 + reveal * 0.16, 2);
    if (reveal > 0.01) {
      const rc = 0.08 + 0.18 * reveal;
      s.glow(0, 0, rc * 2.6, col, reveal * 0.3, 2);
      s.glow(0, 0, rc * 0.95, core, reveal * 0.5, 2);
      // 绕核旋转的能量弧
      for (let k = 0; k < 3; k++) {
        const ar = rc * (1.15 + 0.16 * k);
        const a0 = t * TAU * 2 + k * (TAU / 3);
        s.arc(0, 0, ar, 0.012, a0, a0 + 1.3, col, reveal * 0.38, 0.75, true);
        s.arc(0, 0, ar, 0.006, a0 + 0.18, a0 + 1.05, core, reveal * 0.32, 0.75, true);
      }
      // 向外的能量细丝
      for (let k = 0; k < 5; k++) {
        const a = -t * TAU + k * (TAU / 5);
        const r0 = 0.05 + 0.1 * reveal;
        const r1 = r0 + 0.06 + 0.14 * reveal;
        s.line(Math.cos(a) * r0, Math.sin(a) * r0, Math.cos(a) * r1, Math.sin(a) * r1,
          0.01, col, reveal * 0.24, true, 0.85);
      }
    }
    // 收拢的粒子：带径向拖尾
    for (const m of c.motes) {
      const a = m.a + m.turn * spin + 0.32 * Math.sin(t * TAU + m.phase) * (1 - conv);
      const rr = (m.r0 * R) * (1 - 0.84 * conv) + 0.012;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr * 0.92;
      const twinkle = 0.58 + 0.42 * Math.sin(t * TAU * 2 + m.phase);
      const al = (0.16 + 0.84 * conv) * twinkle;
      const dr = 0.08 + 0.26 * (1 - conv);
      const tx = Math.cos(a) * (rr + dr), ty = Math.sin(a) * (rr + dr) * 0.92;
      const tint = mix(col, core, 0.35 + 0.45 * m.warm);
      s.line(tx, ty, x, y, m.size * 1.25, tint, al * 0.45, true, 0.85);
      s.glow(x, y, m.size * 3.6, tint, al * 0.3, 2);
      s.disc(x, y, m.size * 0.55, core, al * 0.62, 0.4, true);
    }
    // 汇聚瞬间的中心闪点
    const peak = smoothstep(0.8, 0.98, conv);
    if (peak > 0.01) s.glint(0, 0, 0.18 + 0.12 * peak, core, peak, t * TAU);
  },
});

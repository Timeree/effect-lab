import { defineEffect, TAU, boltPath, drawBolt, spawn } from '../../core/index.js';

// 电弧：中心周围 3 个节点之间噼啪作响的电弧，每 2 帧重新随机
export default defineEffect({
  id: 'misc.electric',
  name: '电弧',
  category: 'misc',
  desc: '中心周围 2–3 个节点之间噼啪作响的电弧，每 2 帧重新随机',
  loop: true,
  fps: 16,
  frames: 12,
  params: { color: '#5cd8ff', core: '#ffffff', arcs: 3, radius: 0.55 },
  schema: [
    { key: 'color', label: '电弧色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'arcs', label: '电弧数', type: 'range', min: 1, max: 6, step: 1 },
    { key: 'radius', label: '节点半径', type: 'range', min: 0.2, max: 0.75, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.35 },
  init(c) {
    c.nodes = [0, 1, 2].map((i) => {
      const a = -Math.PI / 2 + (i / 3) * TAU;
      return [Math.cos(a), Math.sin(a)];
    });
    // 节点之间飘移的带电微尘
    c.motes = spawn(c.fork('motes'), 12, (r) => ({
      a: r.angle(), d: r.range(0.18, 0.92), ph: r.next(), spin: r.sign(),
      w: r.int(1, 2), sz: r.range(0.008, 0.022), b: r.range(0.3, 0.85),
    }));
  },
  render(c) {
    const { s, p, t } = c;
    const col = c.color('color'), core = c.color('core');
    const rng = c.rngAt(Math.floor(c.frame / 2)); // 每 2 帧换一次形状
    const fr = c.rngAt(c.frame * 13 + 5); // 逐帧闪烁
    const R = p.radius, n = Math.round(p.arcs);
    const pts = c.nodes.map(([cx, cy]) => [cx * R + rng.range(-0.07, 0.07), cy * R + rng.range(-0.07, 0.07)]);
    const flick = 0.65 + 0.35 * rng.next();
    s.glow(0, 0, R * 1.5, col, 0.1 * flick, 2); // 外围电场辉光
    s.disc(0, 0, R * 0.6, col, 0.2 * flick, 1, true);
    // 游离的带电微尘：缓慢绕行 + 明灭（整圈 → 无缝）
    for (const m of c.motes) {
      const a = m.a + t * TAU * m.w * m.spin;
      const rr = R * m.d * (1 + 0.06 * Math.sin(t * TAU * 2 + m.ph * TAU));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const al = m.b * (0.4 + 0.6 * Math.sin(t * TAU + m.ph * TAU));
      if (al <= 0.02) continue;
      s.glow(x, y, m.sz * 2.2, col, al * 0.5, 2);
      s.add(x, y, core, al * 0.6);
    }
    for (let i = 0; i < n; i++) {
      const a = pts[i % 3], b = i < 3 ? pts[(i + 1) % 3] : [0, 0]; // 前 3 条围成一圈，多出来的连到中心
      const path = boltPath(rng, a[0], a[1], b[0], b[1], 0.3, 4);
      drawBolt(s, path, 0.05, col, core, 0.75 + 0.25 * rng.next());
      const m = path[rng.int(5, 11)]; // 中途分叉
      drawBolt(s, boltPath(rng, m[0], m[1], m[0] + rng.range(-0.22, 0.22), m[1] + rng.range(-0.22, 0.22), 0.3, 2), 0.03, col, core, 0.6);
    }
    for (const [x, y] of pts) {
      const nf = 0.7 + 0.3 * fr.next();
      s.disc(x, y, 0.16, col, 0.85 * flick * nf, 1, true);
      s.disc(x, y, 0.045, core, 1, 0.3, true);
      // 节点电晕：逐帧大小/亮度抖动
      s.ring(x, y, 0.09 + 0.07 * fr.next(), 0.012, col, 0.3 * fr.next(), 0.6);
      s.glint(x, y, 0.1 + 0.12 * fr.next(), core, 0.5 * fr.next(), 0);
    }
    // 电弧边缘随机迸出的细小电火花
    for (let k = 0; k < 3; k++) {
      const a = fr.angle(), rr = R * (0.35 + 0.6 * fr.next());
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      s.glint(x, y, 0.03 + 0.05 * fr.next(), k % 2 ? core : col, 0.25 + 0.4 * fr.next(), a);
    }
  },
});

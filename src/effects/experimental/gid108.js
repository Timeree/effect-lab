import { defineEffect, TAU, spawn, mix, clamp, boltPath, drawBolt, ease, smoothstep } from '../../core/index.js';

// 链式电弧：电弧在数个节点间逐段跳跃炸开，随后迅速消散
export default defineEffect({
  id: 'exp.108',
  name: 'GID-108 链式电弧',
  category: 'experimental',
  desc: '电弧在数个节点之间逐段跳跃炸开，伴随节点爆闪与飞溅火花',
  loop: false,
  fps: 18,
  frames: 12,
  params: { color: '#7cf0ff', core: '#ffffff', accent: '#ff5ca8', nodes: 4, branches: 2, sparks: 18 },
  schema: [
    { key: 'color', label: '弧光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '节点副色', type: 'color' },
    { key: 'nodes', label: '节点数', type: 'int', min: 2, max: 6, step: 1 },
    { key: 'branches', label: '分叉数', type: 'int', min: 0, max: 5, step: 1 },
    { key: 'sparks', label: '飞溅火花', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.32 },
  init(c) {
    const r = c.fork('nodes');
    const n = Math.max(2, Math.min(6, Math.round(c.p.nodes)));
    c.pts = Array.from({ length: n }, (_, i) => [
      -0.66 + (i / (n - 1)) * 1.32 + r.range(-0.05, 0.05),
      (i % 2 ? 1 : -1) * r.range(0.12, 0.38),
    ]);
    c.sparks = spawn(c.fork('sparks'), 30, (r2) => {
      const a = r2.angle(), v = r2.range(0.2, 0.7);
      return { delay: r2.range(0, 0.3), life: r2.range(0.25, 0.5), x: r2.range(-0.2, 0.2), y: r2.range(-0.2, 0.2), vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3, g: 0.3, size: r2.range(0.012, 0.03), dir: a };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fade = 1 - smoothstep(0.5, 1, t);
    if (fade <= 0) return;
    const rng = c.rngAt(Math.floor(c.frame / 2));
    const buzz = c.rngAt(c.frame * 911 + 7);
    const a = fade * (0.75 + 0.25 * rng.next());
    const pts = c.pts;
    const br = Math.round(clamp(p.branches, 0, 5));
    const bolt = (x0, y0, x1, y1, w, sway, mul = 1) => {
      const bp = boltPath(rng, x0, y0, x1, y1, sway, 4);
      drawBolt(s, bp, w, col, core, a * mul);
      drawBolt(s, boltPath(buzz, x0, y0, x1, y1, sway * 0.55, 3), w * 0.36, col, core, a * mul * 0.35);
      for (let i = 0; i < br; i++) {
        const j = rng.int(2, bp.length - 3);
        const ang = Math.atan2(bp[j + 1][1] - bp[j - 1][1], bp[j + 1][0] - bp[j - 1][0]) + rng.sign() * rng.range(0.5, 1.1);
        const len = rng.range(0.14, 0.3);
        const ex = clamp(bp[j][0] + Math.cos(ang) * len, -0.94, 0.94), ey = clamp(bp[j][1] + Math.sin(ang) * len, -0.94, 0.94);
        drawBolt(s, boltPath(rng, bp[j][0], bp[j][1], ex, ey, 0.25, 3), w * 0.55, acc, core, a * mul * 0.7);
      }
    };
    for (let i = 1; i < pts.length; i++) bolt(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], 0.07, 0.18);
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i];
      s.glow(x, y, 0.14, col, a * 0.8, 1.8);
      s.glow(x, y, 0.06, core, a * 1.1, 2);
      s.glint(x, y, 0.08, core, a);
      const u = clamp((t - i * 0.05) / 0.35);
      if (u > 0 && u < 1) s.ring(x, y, 0.03 + 0.17 * ease.outCubic(u), 0.02, acc, a * Math.pow(1 - u, 2) * 0.6, 0.7);
    }
    // 飞溅火花
    const n = Math.round(clamp(p.sparks, 0, 30));
    for (let i = 0; i < n; i++) {
      const q = c.sparks[i];
      const age = clamp((t - q.delay) / q.life);
      if (age <= 0 || age >= 1) continue;
      const x = q.x + q.vx * age * (1 - q.drag * age * 0.35);
      const y = q.y + q.vy * age + q.g * age * age;
      const al = Math.pow(1 - age, 1.6) * fade;
      if (al <= 0.02) continue;
      s.line(x - Math.cos(q.dir) * 0.05, y - Math.sin(q.dir) * 0.05, x, y, q.size * 0.55, col, al * 0.55, true);
      s.glow(x, y, q.size * 1.5, col, al * 0.5, 2);
      if (al > 0.25) s.glint(x, y, q.size * 0.9, core, al * 0.7, q.dir);
    }
  },
});

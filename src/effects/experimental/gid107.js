import { defineEffect, TAU, spawn, mix, clamp, boltPath, drawBolt } from '../../core/index.js';

// 等离子电弧：两端电极之间持续放电，多股弧束扭动、等离子辉光与飞溅火花
export default defineEffect({
  id: 'exp.107',
  name: 'GID-107 等离子电弧',
  category: 'experimental',
  desc: '两端电极之间持续放电的多股等离子弧束，伴随辉光与飞溅火花',
  loop: true,
  fps: 18,
  frames: 12,
  params: { color: '#ff5ca8', core: '#ffffff', accent: '#7cf0ff', strands: 4, sway: 0.5, sparks: 16 },
  schema: [
    { key: 'color', label: '弧光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '副色', type: 'color' },
    { key: 'strands', label: '弧束数', type: 'int', min: 1, max: 7, step: 1 },
    { key: 'sway', label: '扭动幅度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'sparks', label: '飞溅火花', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.32 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 30, (r) => ({
      ph: r.range(0, 1), u: r.range(0.1, 0.9), y: r.range(-0.5, 0.5), sz: r.range(0.01, 0.026), b: r.range(0.4, 1), vx: r.range(-0.2, 0.2),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const sway = clamp(p.sway);
    const x0 = -0.72, x1 = 0.72, cy = 0;
    const beat = 0.7 + 0.3 * Math.sin(t * TAU * 2);
    const fr = c.rngAt(c.frame * 83 + 5);
    // 电极
    for (const ex of [x0, x1]) {
      s.glow(ex, cy, 0.16, col, 0.5 * beat, 2);
      s.glow(ex, cy, 0.07, core, 0.8 * beat, 2.2);
      s.ring(ex, cy, 0.1, 0.02, acc, 0.5, 0.6);
    }
    // 主弧束：每帧重新折线，多股叠加
    const ns = Math.round(clamp(p.strands, 1, 7));
    for (let i = 0; i < ns; i++) {
      const r = c.rngAt(c.frame * 149 + i * 23);
      const y1 = cy + r.range(-0.32, 0.32) * (0.4 + sway);
      const ya = cy + r.range(-0.1, 0.1);
      const pts = boltPath(r, x0 + 0.06, ya, x1 - 0.06, y1, 0.22 + sway * 0.5, 4);
      drawBolt(s, pts, 0.06, col, core, 0.7 + 0.3 * r.next());
      // 沿弧的等离子辉光
      for (let j = 1; j < pts.length; j += 2) {
        s.glow(pts[j][0], pts[j][1], 0.05 * (0.6 + r.next()), mix(col, acc, 0.3), 0.35 * beat, 2);
      }
      // 少量分叉
      if (i % 2 === 0) {
        const j = r.int(2, pts.length - 3);
        const ay = pts[j][1] + r.sign() * r.range(0.12, 0.26);
        drawBolt(s, boltPath(r, pts[j][0], pts[j][1], pts[j][0] + r.range(-0.12, 0.12), ay, 0.12, 3), 0.03, acc, core, 0.6);
      }
    }
    // 飞溅火花
    const n = Math.round(clamp(p.sparks, 0, 30));
    for (let i = 0; i < n; i++) {
      const e = c.sparks[i];
      const u = (t + e.ph) % 1;
      const x = x0 + (x1 - x0) * e.u + e.vx * u;
      const y = cy + e.y * Math.sin(u * Math.PI) * (0.5 + sway);
      const al = Math.sin(u * Math.PI) * e.b * (0.5 + 0.5 * fr.next());
      if (al <= 0.02) continue;
      s.glow(x, y, e.sz * 1.5, col, al * 0.55, 2);
      s.line(x + e.vx * 0.4, y - e.y * 0.05, x, y, e.sz * 0.6, core, al * 0.6, true);
    }
  },
});

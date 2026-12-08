import { defineEffect, clamp, smoothstep, ease, sdHex, spawn, hash1, boltPath, drawBolt, mix } from '../../core/index.js';

// 六边形网格（平顶）：格子中心 + 到边线的归一化距离（0 = 中心，1 = 边线）
const hexAt = (x, y, size, o) => {
  const q = (2 / 3) * x / size, r = (y / Math.sqrt(3) - x / 3) / size;
  let rx = Math.round(q), rz = Math.round(r);
  const ry = -rx - rz, dx = Math.abs(rx - q), dy = Math.abs(ry + q + rz), dz = Math.abs(rz - r);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy <= dz) rz = -rx - ry;
  o.cx = size * 1.5 * rx;
  o.cy = size * Math.sqrt(3) * (rz + rx / 2);
  o.edge = sdHex(x - o.cx, y - o.cy) / (size * 0.8660254);
  return o;
};

// 护盾受击：六边形护盾上，从落点向外传播的涟漪环，落点附近的格子先闪白再褪去
export default defineEffect({
  id: 'shield.hit',
  name: '护盾受击',
  category: 'shield',
  desc: '六边形护盾受击：从落点向外传播的涟漪环，附近的格子先闪白再褪去',
  fps: 18,
  frames: 14,
  interactive: { hint: '移动鼠标选择受击落点' },
  params: { color: '#4de8c2', core: '#ffffff', radius: 0.82, cell: 0.16, x: 0.25, y: -0.2, ripple: 0.6, sparks: 10, cracks: 5 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.92, step: 0.01 },
    { key: 'cell', label: '格子大小', type: 'range', min: 0.1, max: 0.4, step: 0.01 },
    { key: 'x', label: '落点 X', type: 'range', min: -0.7, max: 0.7, step: 0.01 },
    { key: 'y', label: '落点 Y', type: 'range', min: -0.7, max: 0.7, step: 0.01 },
    { key: 'ripple', label: '涟漪范围', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'sparks', label: '飞溅火花', type: 'int', min: 0, max: 20, step: 1 },
    { key: 'cracks', label: '表面裂纹', type: 'int', min: 0, max: 10, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    // 向盾外飞溅的火花（相对落点的极坐标）
    c.sparks = spawn(c.fork('sparks'), clamp(Math.round(c.p.sparks), 0, 20), (r, i) => ({
      a: r.angle(), speed: r.range(0.35, 1.1), delay: r.range(0, 0.18), size: r.range(0.012, 0.03), i,
    }));
    // 从落点沿盾面蔓延的裂纹（局部坐标，绘制时平移到落点）
    c.cracks = [];
    const r2 = c.fork('cracks'), nc = clamp(Math.round(c.p.cracks), 0, 10);
    for (let i = 0; i < nc; i++) {
      const a = r2.angle(), L = r2.range(0.14, 0.5);
      c.cracks.push({ pts: boltPath(r2, 0, 0, Math.cos(a) * L, Math.sin(a) * L, 0.12, 3), a });
    }
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius;
    let [ix, iy] = c.point('x', 'y');
    const il = Math.hypot(ix, iy);
    if (il > R * 0.75) { ix *= (R * 0.75) / il; iy *= (R * 0.75) / il; } // 落点收在盾内
    const base = 1 - smoothstep(0.55, 1, t); // 末尾护盾整体淡出
    const front = p.ripple * ease.outCubic(t); // 涟漪前沿到落点的距离
    const fr = c.rngAt(c.frame);
    const gl = 0.9 + 0.16 * fr.next(); // 逐帧明暗抖动
    const hc = {};
    s.eachIn(0, 0, R + 0.04, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R) return;
      hexAt(x, y, p.cell, hc);
      const line = smoothstep(0.8, 0.93, hc.edge);
      const cd = Math.hypot(hc.cx - ix, hc.cy - iy); // 格子中心到落点的距离
      const crest = clamp(1 - Math.abs(cd - front) / 0.16); // 波峰：前沿扫过时最亮
      const wake = cd < front ? Math.pow(1 - (front - cd) / (p.ripple * 0.9), 2) : 0; // 波后余辉
      const flash = Math.max(crest, wake * 0.6) * (1 - t);
      const rim = smoothstep(R - 0.05, R, d);
      // 每格每帧独立爆闪：波峰扫过处格子像被电流点亮
      const cid = ((hc.cx * 1000) | 0) ^ ((hc.cy * 1000) | 0);
      const g = hash1(cid ^ ((c.frame * 0x9e3779b1) | 0), c.noise.seed);
      const strobe = (g > 0.93 ? (g - 0.93) * 9 : 0) * Math.min(1, flash * 2.4);
      const v = (line * (0.7 + flash * 1.6) + flash * 0.35 + rim * 0.9 + 0.04 + strobe * (0.4 + line)) * gl;
      s.addPx(px, py, col[0], col[1], col[2], Math.min(1.4, v * base));
      const h = (line * 0.25 + flash * (0.3 + 0.7 * line) + rim * 0.5 + strobe * 0.7) * base;
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
    // 表面裂纹：从落点沿盾面蔓延、逐帧抖闪的折线
    const cr = (1 - smoothstep(0.12, 0.65, t)) * gl;
    if (cr > 0.01) {
      for (let i = 0; i < c.cracks.length; i++) {
        const ck = c.cracks[i];
        const f = c.rngAt(c.frame * 43 + i * 173 + 7).next();
        const pts = ck.pts.map(([x, y]) => [ix + x, iy + y]);
        drawBolt(s, pts, 0.036, col, core, cr * (0.6 + 0.6 * f));
      }
    }
    // 飞溅火花：落点周围向外迸出的亮点，逐帧明灭
    for (const sp of c.sparks) {
      const age = t - sp.delay;
      if (age <= 0) continue;
      const dist = sp.speed * age * R * 1.4;
      const x = ix + Math.cos(sp.a) * dist, y = iy + Math.sin(sp.a) * dist;
      const f = c.rngAt(c.frame * 61 + sp.i * 233 + 5).next();
      const al = (1 - smoothstep(0.18, 0.58, age)) * (0.45 + 0.55 * f) * base;
      if (al <= 0.01) continue;
      const bx = ix + Math.cos(sp.a) * dist * 0.82, by = iy + Math.sin(sp.a) * dist * 0.82;
      s.line(bx, by, x, y, sp.size * 0.8, col, al * 0.85, true, 0.7);
      s.glow(x, y, sp.size * 2.2, mix(col, core, 0.4), al * 1.1, 2);
    }
    // 落点闪光
    const fl = 1 - smoothstep(0, 0.4, t);
    if (fl > 0.01) {
      s.glow(ix, iy, 0.32, col, fl * 1.2, 1.5);
      s.glow(ix, iy, 0.17, core, fl * 1.4, 2);
      s.glint(ix, iy, 0.26, core, fl, 0.4);
    }
  },
});

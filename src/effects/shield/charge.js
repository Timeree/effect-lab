import { defineEffect, TAU, clamp, fract, lerp, smoothstep, ease, pulse, sdHex, spawn, hash1, boltPath, drawBolt, mix } from '../../core/index.js';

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

// 护盾充能：格子逐步点亮（自下而上或由中心向外），伴随向内收拢的环，完成时整体闪亮
export default defineEffect({
  id: 'shield.charge',
  name: '护盾充能',
  category: 'shield',
  desc: '格子逐步点亮，伴随向内收拢的环，完成时整体闪亮',
  fps: 16,
  frames: 18,
  params: { color: '#4de8c2', core: '#ffffff', radius: 0.82, cell: 0.16, style: 'rise', motes: 12, sparks: 2 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['rise', '自下而上'], ['radial', '由中心向外']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.92, step: 0.01 },
    { key: 'cell', label: '格子大小', type: 'range', min: 0.1, max: 0.4, step: 0.01 },
    { key: 'motes', label: '吸能微粒', type: 'range', min: 0, max: 24, step: 1 },
    { key: 'sparks', label: '边缘电弧', type: 'int', min: 0, max: 4, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    // 被护盾吸拢的能量微粒（从外圈向内收）
    c.motes = spawn(c.fork('motes'), clamp(Math.round(c.p.motes), 0, 24), (r, i) => ({
      a: r.angle(), start: r.range(0.35, 1.05), delay: r.range(0, 0.55), size: r.range(0.012, 0.032),
      drift: r.range(-0.25, 0.25), i,
    }));
    // 充能时沿盾沿跳动的电弧锚点
    c.arcs = spawn(c.fork('arcs'), 6, (r) => ({ a: r.angle(), len: r.range(0.1, 0.26) }));
  },
  render(c) {
    const { s, t, p, frame } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, rise = p.style === 'rise';
    const prog = ease.inOutQuad(clamp(t / 0.8));
    const flash = pulse(t, 0.78, 0.85, 0.87, 0.96); // 充能完成时整体闪亮
    const front = rise ? lerp(R + 0.15, -R - 0.15, prog) : prog * (R + 0.15); // 点亮前沿
    const ringK = 1 - smoothstep(0.78, 0.95, t);
    const fr = c.rngAt(frame);
    const gl = 0.9 + 0.16 * fr.next(); // 逐帧明暗抖动
    const hc = {};
    s.eachIn(0, 0, R + 0.04, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R) return;
      hexAt(x, y, p.cell, hc);
      const line = smoothstep(0.8, 0.93, hc.edge);
      const q = rise ? y : d; // 与点亮前沿比较的量
      const lit = smoothstep(front - 0.02, front + 0.1, q);
      const ignite = clamp(1 - Math.abs(q - front) / 0.085); // 刚被点亮的一圈更亮
      let rings = 0; // 向内收拢的环
      for (let i = 0; i < 3; i++) {
        const ph = fract(t * 2.4 + i / 3);
        const k = 1 - Math.abs(d - R * (1 - ph)) / 0.035;
        if (k > 0) rings = Math.max(rings, k * smoothstep(0, 0.15, ph) * (1 - 0.6 * ph));
      }
      const rim = smoothstep(R - 0.05, R, d);
      // 已点亮格子的逐帧电流爆闪
      const cid = ((hc.cx * 1000) | 0) ^ ((hc.cy * 1000) | 0);
      const g = hash1(cid ^ ((frame * 0x9e3779b1) | 0), c.noise.seed);
      const strobe = (g > 0.9 ? (g - 0.9) * 10 : 0) * lit * (1 - 0.5 * t);
      const v = ((line * (0.2 + 0.8 * lit) + 0.05 * lit + Math.pow(d / R, 3) * 0.28 * lit + rim * (0.2 + 0.8 * lit))
        * (1 + ignite * 0.45) + rings * ringK * 0.9 + strobe * line * 0.6) * gl;
      s.addPx(px, py, col[0], col[1], col[2], Math.min(1.4, v));
      const h = (line * 0.3 * lit + ignite * (0.16 + 0.38 * line) + flash * (0.1 + 0.45 * line) + rings * ringK * 0.5 + strobe * 0.35) * gl;
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
    // 吸能微粒：从外圈向盾面收拢、逐帧闪烁
    for (const m of c.motes) {
      const age = t - m.delay;
      if (age <= 0) continue;
      const k = clamp(age * 2.4);
      const rr = R * m.start * (1 - 0.78 * k);
      if (rr < 0.02) continue;
      const a = m.a + m.drift * age * 2;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const fade = smoothstep(0, 0.1, age) * (1 - smoothstep(0.5, 0.85, age));
      const f = c.rngAt(frame * 53 + m.i * 311 + 9).next();
      const al = fade * (0.4 + 0.5 * f);
      if (al <= 0.01) continue;
      s.glow(x, y, m.size * (1.4 + 0.6 * k), col, al * 0.8, 2);
      s.glint(x, y, m.size * (1.1 + 0.4 * k), mix(col, core, 0.5), al, a);
      // 向内拖出一小段吸能尾迹
      const a0 = a - m.drift * 0.4, r0 = rr + 0.03;
      s.line(Math.cos(a0) * r0, Math.sin(a0) * r0, x, y, m.size * 0.5, col, al * 0.5, true, 0.8);
    }
    // 充能时的边缘电弧：接近满充时沿盾沿劈啪跳动
    const ns = clamp(Math.round(p.sparks), 0, 4);
    const near = smoothstep(0.3, 0.6, t) * (1 - smoothstep(0.95, 1, t));
    if (ns > 0 && near > 0.01) {
      for (let i = 0; i < ns; i++) {
        const base = c.arcs[i % c.arcs.length];
        const r = c.rngAt(frame * 197 + i * 811 + 13);
        const a0 = base.a + r.range(-0.3, 0.3);
        const a1 = a0 + base.len * r.range(0.7, 1.3) * r.sign();
        const rr0 = R * r.range(0.97, 1.02), rr1 = R * r.range(0.9, 1.0);
        drawBolt(s, boltPath(r, Math.cos(a0) * rr0, Math.sin(a0) * rr0, Math.cos(a1) * rr1, Math.sin(a1) * rr1, 0.15, 3), 0.026, col, core, near * (0.45 + 0.4 * gl));
      }
    }
    if (flash > 0.01) s.glow(0, 0, R, col, flash * 0.35, 1.5);
  },
});

import { defineEffect, TAU, smoothstep, sdHex, hash1, spawn, boltPath, drawBolt, clamp } from '../../core/index.js';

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
  o.id = rx * 73856093 ^ rz * 19349663;
  return o;
};

// 六边形护盾：圆形区域内的六边形网格，格线发光，一道微光带周期性扫过。
// 叠加：逐帧格线爆闪、湍流扭曲让格线蠕动、高频细网格层、沿护盾面流动的微粒与边缘电弧。
export default defineEffect({
  id: 'shield.hex',
  name: '六边形护盾',
  category: 'shield',
  desc: '圆形区域内的六边形网格，格线发光、逐帧爆闪，微光带扫过，带湍流起伏、细网格与流动微粒',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#4de8c2', core: '#eafff8', radius: 0.82, cell: 0.16, sweep: 0.8, fill: 0.12, style: 'dome', turb: 0.6, motes: 14, arcs: 2 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['dome', '穹顶'], ['grid', '仅格线']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.92, step: 0.01 },
    { key: 'cell', label: '格子大小', type: 'range', min: 0.1, max: 0.4, step: 0.01 },
    { key: 'sweep', label: '扫光强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'fill', label: '内部填充', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'turb', label: '湍流强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'motes', label: '能量微粒', type: 'range', min: 0, max: 24, step: 1 },
    { key: 'arcs', label: '边缘电弧', type: 'int', min: 0, max: 4, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    const nm = clamp(Math.round(c.p.motes), 0, 24);
    c.motes = spawn(c.fork('motes'), nm, (r) => ({
      a: r.angle(), rr: r.range(0.12, 0.98), spin: r.pick([1, -1]) * r.int(1, 2),
      ph: r.next(), size: r.range(0.02, 0.045),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, dome = p.style === 'dome';
    const turb = clamp(p.turb, 0, 1.5), P = 3; // 噪声沿 y 流动 P 个周期/循环 → 首尾无缝
    const fr = c.rngAt(c.frame);
    const gl = 0.72 + 0.5 * fr.next(); // 整帧明暗抖动
    const bp = -0.3 + 1.6 * t + (fr.next() - 0.5) * 0.03; // 扫光带位置（首尾都在盾外）
    const hc = {}, hf = {};
    s.eachIn(0, 0, R + 0.05, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R) return;
      const a = Math.atan2(y, x);
      // 湍流位移：低频让格线轻微蠕动，叠加高频起伏做表面法线扰动
      const n1 = noise.pfbm2(x * 3.2 + 5.1, y * 3.2 - t * P, P, 3) - 0.5;
      const n2 = noise.pfbm2(x * 3.2 - 9.7, y * 3.2 - t * P, P, 3) - 0.5;
      const wx = x + n1 * 0.05 * turb, wy = y + n2 * 0.05 * turb;
      hexAt(wx, wy, p.cell, hc);
      const line = smoothstep(0.8, 0.93, hc.edge); // 格线
      // 高频细网格层：双倍频率、低强度
      hexAt(wx, wy, p.cell * 0.5, hf);
      const fine = smoothstep(0.86, 0.97, hf.edge) * 0.16 * (0.6 + 0.4 * gl);
      const u = (x * 0.6 + y * 0.8) / (2 * R) + 0.5;
      const band = Math.max(0, 1 - Math.abs(u - bp) / 0.17) * p.sweep * (0.82 + 0.18 * Math.sin(a * 4 - t * TAU));
      const tw = 0.7 + 0.3 * Math.sin((t + hash1(hc.id, c.noise.seed)) * TAU); // 每格柔和闪烁
      // 每格每帧独立爆闪（离散帧间变化）
      const gate = hash1(hc.id ^ (c.frame * 0x9e3779b1), c.noise.seed);
      const strobe = gate > 0.9 ? (gate - 0.9) * 7 : 0;
      let v = line * (0.75 + 0.25 * tw) * (1 + band * 0.9) * gl + fine + line * strobe * 1.3;
      let h = line * (0.3 + band * 0.8) * gl + fine * 0.7 + line * strobe * 0.9;
      const flow = (n1 + n2) * 0.55 * turb; // 表面能量起伏
      v *= 1 + flow;
      h += Math.max(0, flow) * 0.3;
      if (dome) {
        const fres = Math.pow(d / R, 3); // 菲涅尔：越靠边越亮
        v += p.fill * (0.35 + 0.65 * fres) * (1 + band * 0.8) + fres * 0.28 + smoothstep(R - 0.05, R, d) * 1.1;
        h += smoothstep(R - 0.04, R, d) * 0.7;
      } else {
        v += smoothstep(R - 0.025, R, d) * 0.9; // 外框
        h += smoothstep(R - 0.02, R, d) * 0.4;
      }
      s.addPx(px, py, col[0], col[1], col[2], Math.min(1.4, v));
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
    // 能量微粒：沿护盾面绕行、逐帧明灭
    for (const m of c.motes) {
      const a = m.a + m.spin * t * TAU; // 整数圈 → 无缝
      const rr = (0.12 + m.rr * (R - 0.12)) * (1 + 0.02 * Math.sin((t + m.ph) * TAU * 2));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const tw = 0.5 + 0.5 * Math.sin((t + m.ph) * TAU * 2);
      const f = hash1((m.ph * 4096) | 0, (c.frame * 29 + c.noise.seed) | 0);
      const flash = f > 0.86 ? (f - 0.86) * 4 : 0;
      s.glow(x, y, m.size * (1.3 + 0.7 * tw), col, (0.2 + 0.3 * tw + 0.35 * flash) * gl, 2);
      s.glint(x, y, m.size * (1.2 + 0.6 * tw), core, (0.35 + 0.5 * tw + 0.5 * flash) * gl, a);
    }
    // 边缘电弧：每帧重新随机，沿盾沿劈啪跳动
    const na = clamp(Math.round(p.arcs), 0, 4);
    for (let i = 0; i < na; i++) {
      const r = c.rngAt(c.frame * 131 + i * 977 + 17);
      const a0 = r.angle(), span = r.range(0.2, 0.7) * r.sign();
      const rr0 = R * r.range(0.99, 1.04), rr1 = R * r.range(0.92, 1.02);
      drawBolt(s, boltPath(r, Math.cos(a0) * rr0, Math.sin(a0) * rr0, Math.cos(a0 + span) * rr1, Math.sin(a0 + span) * rr1, 0.18, 3), 0.026, col, core, 0.45 + 0.35 * gl);
    }
  },
});

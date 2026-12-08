import { defineEffect, TAU, smoothstep, sdHex, hash1, hueShift } from '../../core/index.js';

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

// GID-006 棱镜护盾 —— 「六边形护盾」(shield.hex) 的炫酷增强版：
// 保留六边形网格 + 周期扫光带 + 发亮边缘的特征,叠加棱镜虹彩流动、
// 第二道反向扫光带、周期性冲击涟漪、绕行光点与双层外环
export default defineEffect({
  id: 'exp.006',
  name: 'GID-006 棱镜护盾',
  category: 'experimental',
  desc: '增强版六边形护盾：棱镜虹彩流动、双向扫光带、冲击涟漪与绕行光点',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#4de8c2', core: '#eafff8', style: 'dome', radius: 0.82, cell: 0.16, sweep: 0.8, fill: 0.12, ripples: 2, orbits: 3 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['dome', '穹顶'], ['grid', '仅格线']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.92, step: 0.01 },
    { key: 'cell', label: '格子大小', type: 'range', min: 0.1, max: 0.4, step: 0.01 },
    { key: 'sweep', label: '扫光强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'fill', label: '内部填充', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'ripples', label: '冲击涟漪', type: 'int', min: 0, max: 3, step: 1 },
    { key: 'orbits', label: '绕行光点', type: 'int', min: 0, max: 4, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, dome = p.style === 'dome';
    // 棱镜色板：8 档色相偏移（避免逐像素做 HSL 变换）
    const pal = [];
    for (let i = 0; i < 8; i++) pal.push(hueShift(col, (i / 8) * 90 - 45));
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    const bp = -0.3 + 1.6 * t; // 扫光带位置：首尾都在盾外 → 循环无缝
    const bp2 = 1.3 - 1.6 * t; // 第二道反向扫光带
    // 周期性冲击涟漪：相位错开,两端淡入淡出 → 无缝
    const rip = [];
    const nr = Math.max(0, Math.round(p.ripples));
    const ra = c.rngAt(0); // 种子决定的涟漪落点
    for (let i = 0; i < nr; i++) {
      const u = (t + i / nr) % 1;
      const th = ra.range(-0.75 * Math.PI, 0.75 * Math.PI);
      rip.push([Math.cos(th) * R * 0.55, Math.sin(th) * R * 0.55, 0.05 + 0.32 * u, Math.sin(u * Math.PI) * 0.55]);
    }
    const hc = {};
    s.eachIn(0, 0, R + 0.05, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R) return;
      hexAt(x, y, p.cell, hc);
      const line = smoothstep(0.8, 0.93, hc.edge); // 格线
      const a = Math.atan2(y, x);
      // 棱镜虹彩：色相随角度与时间流动（整数倍角 → 环绕连续）
      const sheen = Math.sin(a * 3 - t * TAU);
      const pc = pal[Math.min(7, Math.max(0, ((sheen + 1) * 3.999) | 0))];
      const u = (x * 0.6 + y * 0.8) / (2 * R) + 0.5;
      const band = Math.max(0, 1 - Math.abs(u - bp) / 0.17) * p.sweep;
      const band2 = Math.max(0, 1 - Math.abs(u - bp2) / 0.12) * p.sweep * 0.6;
      const tw = 0.7 + 0.3 * Math.sin((t + hash1(hc.id, c.noise.seed)) * TAU); // 每格微微闪烁（相位随种子）
      let v = line * (0.75 + 0.25 * tw) * (1 + band * 0.9 + band2 * 0.6);
      let h = line * (0.3 + band * 0.8 + band2 * 0.4);
      // 冲击涟漪
      let rv = 0;
      for (let i = 0; i < rip.length; i++) {
        const rp = rip[i];
        const dd = Math.hypot(x - rp[0], y - rp[1]);
        rv += Math.max(0, 1 - Math.abs(dd - rp[2]) / 0.035) * rp[3];
      }
      v += rv * 0.9;
      h += rv * 0.5;
      if (dome) {
        const fres = Math.pow(d / R, 3); // 菲涅尔：越靠边越亮
        v += p.fill * (0.35 + 0.65 * fres) * (1 + band * 0.8) + fres * 0.28 + smoothstep(R - 0.05, R, d) * 1.1;
        h += smoothstep(R - 0.04, R, d) * 0.7;
      } else {
        v += smoothstep(R - 0.025, R, d) * 0.9; // 外框
        h += smoothstep(R - 0.02, R, d) * 0.4;
      }
      s.addPx(px, py, pc[0], pc[1], pc[2], Math.min(1.4, v));
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
    // 内部脉动辉光 + 双层外环
    s.glow(0, 0, R * 0.85, col, 0.16 * (0.6 + 0.4 * beat), 1.5);
    s.ring(0, 0, R + 0.025, 0.02, col, 0.35 + 0.2 * beat, 0.7);
    s.ring(0, 0, R - 0.03, 0.012, core, 0.2 + 0.15 * beat, 0.7);
    // 绕行光点（整数圈 → 无缝）
    const no = Math.max(0, Math.round(p.orbits));
    for (let i = 0; i < no; i++) {
      const a = t * TAU + (i / no) * TAU;
      const x = Math.cos(a) * R, y = Math.sin(a) * R;
      s.glint(x, y, 0.07, core, 0.9, a);
      s.arc(0, 0, R, 0.035, a - 0.6, a, col, 0.6, 0.5);
    }
  },
});

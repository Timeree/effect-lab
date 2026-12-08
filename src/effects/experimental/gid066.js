import { defineEffect, TAU, fract, clamp, spawn } from '../../core/index.js';

// GID-066 选中高亮：脚下旋转的虚线光圈 + 呼吸辉光 + 向上飘的选中星屑
export default defineEffect({
  id: 'exp.066',
  name: 'GID-066 选中高亮',
  category: 'experimental',
  desc: '角色脚下的椭圆选中圈持续旋转，虚线光段与呼吸辉光交替明暗，并飘起细小星屑',
  loop: true,
  fps: 14,
  frames: 18,
  params: { color: '#28dce8', core: '#eaffff', dashes: 6, radius: 0.62, sparkles: 8 },
  schema: [
    { key: 'color', label: '选中色', type: 'color' },
    { key: 'core', label: '亮边色', type: 'color' },
    { key: 'dashes', label: '虚线段数', type: 'int', min: 3, max: 12, step: 1 },
    { key: 'radius', label: '选中圈半径', type: 'range', min: 0.4, max: 0.85, step: 0.01 },
    { key: 'sparkles', label: '星屑数', type: 'range', min: 0, max: 20, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.sparkles = spawn(c.fork('sparkles'), Math.round(c.p.sparkles), (r) => ({
      a: r.angle(), ph: r.next(), rise: r.range(0.12, 0.35),
      size: r.range(0.03, 0.06), tw: r.next(),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const R = clamp(p.radius, 0.35, 0.9);
    const n = Math.max(1, Math.round(p.dashes));
    const oy = 0.46, ry = R * 0.38;
    const breath = 0.5 + 0.5 * Math.sin(t * TAU);
    // 地面椭圆圈：主环旋转虚线 + 内环反向虚线 + 呼吸填充
    s.eachIn(0, oy, R + 0.12, (x, y, px, py) => {
      const ex = x / R, ey = (y - oy) / ry;
      const d = Math.hypot(ex, ey);
      if (d > 1.3) return;
      const th = Math.atan2(ey, ex);
      const nz = noise.pfbm2(x * 3 + 5, y * 3 - t * 4, 4, 2);
      const fill = Math.pow(Math.max(0, 1 - d), 2.6) * (0.05 + 0.04 * breath) * (0.6 + 0.7 * nz);
      if (fill > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(0.35, fill));
      // 用近似有符号距离，让椭圆环在屏幕上保持等宽
      const g = Math.hypot(ex / R, ey / ry) / Math.max(d, 1e-4);
      const e = (d - 1) / Math.max(g, 1e-4);
      const ring = Math.max(0, 1 - Math.abs(e) / 0.045);
      if (ring > 0.01) {
        const dash = Math.pow(Math.max(0, Math.cos(n * (th - t * TAU))), 1.6);
        const v = ring * (0.06 + 1.3 * dash) * (0.65 + 0.35 * breath);
        s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
        const vc = ring * dash * dash * 0.85 * (0.55 + 0.45 * breath);
        if (vc > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(0.95, vc));
      }
      const outer = Math.max(0, 1 - Math.abs(e - 0.075) / 0.022);
      if (outer > 0.01) {
        s.addPx(px, py, col[0], col[1], col[2], Math.min(0.5, outer * (0.18 + 0.16 * breath)));
      }
      const ring2 = Math.max(0, 1 - Math.abs(e + 0.12) / 0.035);
      if (ring2 > 0.01) {
        const dash2 = Math.pow(Math.max(0, Math.cos((n + 2) * (th + t * TAU))), 3);
        const v2 = ring2 * dash2 * 0.7 * (0.5 + 0.5 * breath);
        if (v2 > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(0.75, v2));
      }
    });
    // 呼吸辉光：贴地的一层柔和光晕
    s.glow(0, oy, R * 0.9, col, 0.06 + 0.09 * breath, 1.9);
    // 从圈心缓慢扩散的地面涟漪
    for (let i = 0; i < 2; i++) {
      const u = fract(t + i * 0.5);
      const rr = R * (0.22 + 0.82 * u);
      const aa = Math.sin(u * Math.PI) * (0.14 + 0.1 * breath);
      if (aa <= 0.01) continue;
      let ox = 0, oy0 = 0;
      for (let k = 0; k <= 32; k++) {
        const a = (k / 32) * TAU;
        const x = Math.cos(a) * rr, y = oy + Math.sin(a) * rr * 0.38;
        if (k > 0) s.line(ox, oy0, x, y, 0.014, col, aa, true, 0);
        ox = x; oy0 = y;
      }
    }
    // 沿圈游走的高亮刻点 + 四向刻度，让选中圈更"活"
    const ha = -t * TAU;
    const hx = Math.cos(ha) * R, hy = oy + Math.sin(ha) * ry;
    s.glow(hx, hy, 0.045, col, 0.4 * (0.5 + 0.5 * breath), 1.8);
    s.glint(hx, hy, 0.055, core, (0.5 + 0.3 * breath), ha * 0.5, 0.16);
    for (let i = 0; i < 4; i++) {
      const a = t * TAU + i * (TAU / 4);
      const c0 = Math.cos(a), s0 = Math.sin(a);
      const x0 = c0 * R, y0 = oy + s0 * ry;
      const x1 = c0 * R * 1.1, y1 = oy + s0 * ry * 1.12;
      s.line(x0, y0, x1, y1, 0.022, core, 0.35 + 0.3 * breath, true, 0.4);
      s.glow(x1, y1, 0.025, col, 0.25 * (0.5 + 0.5 * breath), 1.8);
    }
    // 选中星屑：沿圈浮起并闪烁
    for (const sp of c.sparkles) {
      const u = fract(t + sp.ph);
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const a = sp.a + t * TAU * 0.5;
      const x = Math.cos(a) * R * (0.98 - 0.1 * u);
      const y = oy + Math.sin(a) * ry - u * sp.rise;
      const tw = 0.55 + 0.45 * Math.sin((u * 2 + sp.tw) * TAU);
      s.glow(x, y, sp.size * 2.2, col, fade * tw * 0.35, 1.7);
      s.glint(x, y, sp.size * (0.6 + 0.4 * tw), core, fade * tw * 0.8, a, 0.18);
    }
  },
});

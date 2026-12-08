import { defineEffect, TAU, clamp, smoothstep, ramp, scale } from '../../core/index.js';

// 空间扭曲门：椭圆环被噪声拧出波纹，内部螺旋向中心旋转，边缘环绕光点
export default defineEffect({
  id: 'exp.071',
  name: 'GID-071 空间扭曲门',
  category: 'experimental',
  desc: '被噪声拧弯的椭圆空间门：波纹环、向内旋转的螺旋时空与环绕光点',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#8a5cff', color2: '#ff4fd8', core: '#ffffff', radius: 0.72, warp: 1.2, arms: 5 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'color2', label: '旋涡色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.45, max: 0.9, step: 0.01 },
    { key: 'warp', label: '扭曲', type: 'range', min: 0, max: 2.5, step: 0.05 },
    { key: 'arms', label: '旋臂数', type: 'int', min: 2, max: 8, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.3 },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), col2 = c.color('color2'), core = c.color('core');
    const R = clamp(p.radius, 0.45, 0.9);
    const arms = Math.max(2, Math.min(8, Math.round(p.arms)));
    const warp = Math.max(0, Math.min(2.5, p.warp));
    const sq = 0.72; // 纵向压扁，形成立着的门
    const rf = ramp([
      [0, scale(col2, 0.12), 0],
      [0.28, col2, 0.65],
      [0.6, col, 1],
      [1, core, 1],
    ]);
    // 时空主体：环带 + 向内扭的旋臂
    s.eachIn(0, 0, R * 1.18, (x, y, px, py) => {
      const yy = y / sq;
      const d = Math.hypot(x, yy);
      if (d > R * 1.18) return;
      const a = Math.atan2(yy, x);
      const u = d / R;
      const wob = 0.032 * Math.sin(arms * a - t * TAU) + 0.018 * Math.sin(arms * 2 * a + t * TAU * 2);
      const rim = Math.exp(-Math.pow((d - (R + wob)) / 0.05, 2));
      let h = rim * 2.2;
      if (u < 1.06) {
        const inner = 1 - smoothstep(0.06, 1.02, u);
        const spiral = Math.pow(0.5 + 0.5 * Math.cos(arms * (a + warp * (1 - u) * 2.2) - t * TAU), 3);
        const n = noise.pfbm2(Math.cos(a) * 2 + 4, Math.sin(a) * 2 + 4 + u * 2 + t * 4, 4, 3);
        const fil = Math.pow(0.5 + 0.5 * Math.cos(a * arms * 3 + t * TAU * 2), 10) * inner * 0.38;
        h += inner * spiral * (0.22 + 1.1 * n) + fil;
      }
      if (u < 0.22) h *= u / 0.22; // 中心留出暗孔
      if (h > 0.012) s.heatPx(px, py, h);
    });
    s.emit(rf);
    // 椭圆亮边（带同样的波纹）
    const STEPS = 72;
    let prev = null;
    for (let i = 0; i <= STEPS; i++) {
      const a = (i / STEPS) * TAU;
      const rr = R + 0.032 * Math.sin(arms * a - t * TAU) + 0.018 * Math.sin(arms * 2 * a + t * TAU * 2);
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr * sq;
      if (prev) {
        const seg = 0.55 + 0.45 * Math.sin(a * 5 + t * TAU * 2);
        s.line(prev[0], prev[1], x, y, 0.03, col, 0.5 * seg, true);
        s.line(prev[0], prev[1], x, y, 0.011, core, 0.45 * seg, true);
      }
      prev = [x, y];
    }
    // 3 个环绕光点（整数圈）
    for (let i = 0; i < 3; i++) {
      const a = t * TAU + (i / 3) * TAU;
      const x = Math.cos(a) * (R - 0.02), y = Math.sin(a) * (R - 0.02) * sq;
      s.glow(x, y, 0.12, col2, 0.55, 2);
      s.glint(x, y, 0.085, core, 0.85, a);
    }
    s.glint(0, 0, 0.12, core, 0.45, -t * TAU);
  },
});

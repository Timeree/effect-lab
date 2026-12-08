import { defineEffect, TAU, smoothstep, ramp, scale } from '../../core/index.js';

// 传送门：圆盘内由噪声生成的旋臂、亮边与较暗的中心
export default defineEffect({
  id: 'magic.portal',
  name: '传送门',
  category: 'magic',
  desc: '循环的旋涡传送门：噪声旋臂、亮边与较暗的中心',
  loop: true,
  fps: 14,
  frames: 12,
  params: { color: '#6a5cff', core: '#ffffff', color2: '#ff5cf0', radius: 0.8, arms: 3, swirl: 1.2 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'color2', label: '旋臂色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.88, step: 0.01 },
    { key: 'arms', label: '旋臂数', type: 'int', min: 1, max: 8, step: 1 },
    { key: 'swirl', label: '扭曲', type: 'range', min: 0, max: 3, step: 0.05 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.25 },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), col2 = c.color('color2');
    const R = p.radius, arms = Math.max(1, Math.round(p.arms)), P = 4;
    const rf = ramp([[0, scale(col2, 0.3), 0], [0.3, col2, 0.8], [0.62, col, 1], [1, core, 1]]);
    s.eachIn(0, 0, R, (x, y, px, py) => {
      const u = Math.hypot(x, y) / R;
      if (u >= 1) return;
      const tw = Math.atan2(y, x) + p.swirl * (1 - u) * 1.5; // 越靠中心扭得越多
      const arm = Math.pow(0.5 + 0.5 * Math.cos(arms * tw - t * TAU), 2); // 整数个对称周期 → 无缝
      const n = noise.pfbm2(Math.cos(tw) * 2 + 5, Math.sin(tw) * 2 + 5 + u * 3 + t * P, P, 3);
      const rim = smoothstep(0.91, 0.99, u); // 亮边
      const hole = smoothstep(0.1, 0.5, u); // 中心较暗
      const v = (0.2 + 0.8 * arm) * (0.3 + 1.2 * n) * hole * (1 - 0.6 * rim) + rim * 0.8;
      if (v > 0.01) s.heatPx(px, py, v);
    });
    s.emit(rf);
    s.ring(0, 0, R - 0.02, 0.04, core, 0.5, 0.6);
  },
});

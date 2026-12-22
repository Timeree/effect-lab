import { defineEffect, TAU, fract, mix, ramp, scale, smoothstep, spawn } from '../../core/index.js';

// 传送门：圆盘内由噪声生成的旋臂、亮边与较暗的中心；
// 叠加沿旋臂流动的能量微粒、环缘分段电弧与逐帧明灭的符文亮边。
export default defineEffect({
  id: 'magic.portal',
  name: '传送门',
  category: 'magic',
  desc: '循环的旋涡传送门：噪声旋臂、亮边与较暗的中心，带流动能量微粒',
  loop: true,
  fps: 14,
  frames: 12,
  params: { color: '#6a5cff', core: '#ffffff', color2: '#ff5cf0', radius: 0.8, arms: 3, swirl: 1.2, sparks: 14 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'color2', label: '旋臂色', type: 'color' },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.88, step: 0.01 },
    { key: 'arms', label: '旋臂数', type: 'int', min: 1, max: 8, step: 1 },
    { key: 'swirl', label: '扭曲', type: 'range', min: 0, max: 3, step: 0.05 },
    { key: 'sparks', label: '能量微粒', type: 'int', min: 0, max: 28, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.25 },
  init(c) {
    c.motes = spawn(c.fork('motes'), Math.max(0, Math.round(c.p.sparks)), (r) => ({
      ph: r.range(0, 1), sp: r.int(1, 2), size: r.range(0.012, 0.032),
      b: r.range(0.35, 1), tone: r.range(0.3, 0.85), wob: r.range(0, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), col2 = c.color('color2');
    const R = p.radius, arms = Math.max(1, Math.round(p.arms)), P = 4;
    const cycleT = t % 1, flow = cycleT * P;
    const fr = c.rngAt(c.frame * 31 + 7);
    const spin = cycleT * TAU;
    // 色带：暗紫 → 洋红旋臂 → 主色 → 少量白芯，压低白芯占比避免糊成一团
    const rf = ramp([
      [0, scale(col2, 0.22), 0],
      [0.18, scale(col2, 0.85), 0.55],
      [0.42, col2, 0.95],
      [0.68, col, 1],
      [0.9, mix(col, core, 0.55), 1],
      [1, core, 1],
    ]);
    s.eachIn(0, 0, R, (x, y, px, py) => {
      const u = Math.hypot(x, y) / R;
      if (u >= 1) return;
      const tw = Math.atan2(y, x) + p.swirl * (1 - u) * 1.5; // 越靠中心扭得越多
      const arm = Math.pow(0.5 + 0.5 * Math.cos(arms * tw - spin), 2); // 整数个对称周期 → 无缝
      const n = noise.pfbm2(Math.cos(tw) * 2 + 5, Math.sin(tw) * 2 + 5 + u * 3 + flow, P, 3);
      const rim = smoothstep(0.91, 0.99, u); // 亮边
      const hole = smoothstep(0.1, 0.5, u); // 中心较暗
      const v = ((0.2 + 0.8 * arm) * (0.3 + 1.2 * n) * hole * (1 - 0.6 * rim) + rim * 0.65) * 0.86;
      if (v > 0.01) s.heatPx(px, py, v);
    });
    s.emit(rf);
    // 亮边：底部双环 + 内环，颜色比旋臂更冷
    s.ring(0, 0, R - 0.025, 0.035, col, 0.5, 0.6);
    s.ring(0, 0, R - 0.045, 0.02, mix(col, core, 0.35), 0.45, 0.6);
    s.ring(0, 0, R + 0.035, 0.018, col2, 0.4, 0.6);
    // 环缘分段电弧：逐帧明灭、缓慢旋转 → 无缝
    for (let i = 0; i < 10; i++) {
      const a0 = spin + (i / 10) * TAU;
      const fl = 0.25 + 0.75 * fr.next();
      s.arc(0, 0, R + 0.045, 0.02, a0, a0 + 0.3, mix(col2, core, 0.4), 0.45 * fl, 0.5);
      s.arc(0, 0, R - 0.065, 0.014, -a0, -a0 + 0.24, col, 0.32 * fl, 0.5);
    }
    // 内层旋涡虚线环：反向旋转，整数圈 → 无缝
    for (let i = 0; i < 8; i++) {
      const a0 = -spin + (i / 8) * TAU;
      s.arc(0, 0, R * 0.56, 0.016, a0, a0 + 0.44, col2, 0.24 * (0.35 + 0.65 * fr.next()), 0.5);
    }
    // 沿旋臂流动的能量微粒：由内向外螺旋涌出，两端淡出 → 无缝
    for (const m of c.motes) {
      const u = fract(cycleT * m.sp + m.ph);
      const rr = R * (0.08 + 0.9 * u);
      const a = m.wob * TAU + (1 - rr / R) * p.swirl * 1.5 + spin;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const al = Math.sin(u * Math.PI) * m.b;
      if (al <= 0.03) continue;
      const px = Math.cos(a - 0.08) * (rr - R * 0.05), py = Math.sin(a - 0.08) * (rr - R * 0.05);
      s.line(px, py, x, y, m.size * 0.5, mix(col2, core, m.tone), al * 0.55, true, 0.75);
      s.glow(x, y, m.size * 1.7, mix(col, core, m.tone), al * 0.7, 2);
      if (m.b > 0.85) s.glint(x, y, m.size * 0.9, core, al * 0.8, a);
    }
    // 门芯微光：随帧轻轻闪烁，不抢旋臂
    s.glint(0, 0, 0.07, core, 0.35 + 0.3 * fr.next());
  },
});

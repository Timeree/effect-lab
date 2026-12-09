import { defineEffect, TAU, clamp, mix, spawn } from '../../core/index.js';
import { heatOrb, goldRamp } from '../_tools/index.js';

// GID-135 时之流沙：沙漏轮廓中的金沙流泻、沙堆呼吸、逸散沙尘与神秘辉光，可无缝循环
export default defineEffect({
  id: 'exp.135',
  name: 'GID-135 时之流沙',
  category: 'experimental',
  desc: '沙漏中的金沙流泻、沙堆呼吸、逸散沙尘与神秘辉光，可无缝循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#ffd975', core: '#fffbe8', frame: '#5c451a', grains: 20, stream: 0.8, aura: 0.6 },
  schema: [
    { key: 'color', label: '金沙色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'frame', label: '沙漏框色', type: 'color' },
    { key: 'grains', label: '沙尘数', type: 'int', min: 0, max: 40, step: 1 },
    { key: 'stream', label: '沙流强度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'aura', label: '秘法辉光', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.28 },
  init(c) {
    const r = c.fork('grains');
    c.grains = Array.from({ length: 40 }, () => ({
      ph: r.next(), sp: r.pick([2, 2, 3]), x0: r.range(-0.012, 0.012),
      drift: r.range(-0.03, 0.03), sz: r.range(0.004, 0.01), b: r.range(0.4, 1),
      top: r.chance(0.4), // 上腔内壁散落的沙
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), frame = c.color('frame');
    const fr = c.rngAt(c.frame * 23 + 5);
    const st = clamp(p.stream, 0, 1);
    const au = clamp(p.aura, 0, 1);
    const R = 0.3; // 沙漏球半径
    // 沙漏框：上下双球轮廓（细环）+ 上下横梁
    s.ring(0, -0.34, R, 0.016, frame, 0.9, 0.5);
    s.ring(0, 0.34, R, 0.016, frame, 0.9, 0.5);
    s.line(-0.26, -0.66, 0.26, -0.66, 0.02, frame, 0.9, false);
    s.line(-0.26, 0.66, 0.26, 0.66, 0.02, frame, 0.9, false);
    s.line(-0.05, -0.06, -0.05, 0.06, 0.012, frame, 0.7, false);
    s.line(0.05, -0.06, 0.05, 0.06, 0.012, frame, 0.7, false);
    // 沙堆：上下呼吸（整数周期）
    const pulse = Math.sin(TAU * t);
    const topPile = 0.075 + 0.018 * pulse;
    const botPile = 0.075 - 0.018 * pulse;
    heatOrb(s, 0, -0.5 + topPile * 0.4, topPile, 0.9, 0.5);
    heatOrb(s, 0, 0.52 - botPile * 0.4, botPile, 1.0, 0.5);
    // 沙流：从颈部落下的沙粒（整数圈循环）
    if (st > 0.01) {
      const ng = Math.max(0, Math.round(c.p.grains));
      for (let i = 0; i < ng; i++) {
        const q = c.grains[i];
        if (q.top) {
          // 上腔内壁滑落的沙
          const u = (t * q.sp * 0.5 + q.ph) % 1;
          const a = Math.PI * 0.25 + u * Math.PI * 0.5;
          const x = Math.cos(a) * R * 0.8 + q.x0 * 3;
          const y = -0.34 + Math.sin(a) * R * 0.8;
          s.glow(x, y, q.sz * 1.6, col, q.b * st * 0.5, 2);
        } else {
          // 颈部落下的沙流
          const u = (t * q.sp + q.ph) % 1;
          const x = q.x0 + q.drift * u;
          const y = 0.04 + u * 0.4;
          s.glow(x, y, q.sz * 1.8, col, q.b * st * 0.7, 2);
          s.glow(x, y, q.sz * 0.8, core, q.b * st * 0.8, 2);
        }
      }
      // 沙流主柱热辉 + 落沙柱的柔光柱
      s.heatGlow(0, 0.26, 0.05, 0.9 * st, 2);
      s.glow(0, 0.22, 0.06, col, 0.25 * st, 2);
      s.glow(0, 0.04, 0.035, core, 0.6 * st, 2.2);
      s.glow(0, 0.4, 0.05, col, 0.2 * st, 2);
    }
    s.emit(goldRamp(core), true, 0.9);
    // 秘法辉光：沙漏周围的幽光与环绕星点
    if (au > 0.01) {
      s.glow(0, 0, 0.75, col, 0.06 * au, 2);
      for (let i = 0; i < 6; i++) {
        const a = t * TAU + (i / 6) * TAU;
        const x = Math.cos(a) * 0.48, y = Math.sin(a) * 0.48;
        s.glint(x, y, 0.02, core, au * (0.3 + 0.4 * fr.next()), a);
      }
    }
  },
});

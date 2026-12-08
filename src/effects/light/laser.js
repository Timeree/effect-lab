import { defineEffect, TAU, spawn, mix, clamp } from '../../core/index.js';

// 激光束：竖贯画面的能量束，可平铺；三种样式（恒定 / 脉冲 / 双螺旋）
// 增强：束身被噪声撕出蠕动边缘、沿束向下奔跑的亮节点、束缘细高光、
//      逐帧明灭、沿束飞行的能量粒子。竖直方向用圆周采样保证无缝平铺。
const tP = 2; // 噪声流动的整数周期 → 循环首尾无缝

export default defineEffect({
  id: 'light.laser',
  name: '激光束',
  category: 'light',
  desc: '竖贯画面的激光束，可上下无缝平铺；束身蠕动、亮节点下奔并带能量粒子',
  bleed: true, // 设计上就竖贯画面，不需要自动取景
  loop: true,
  fps: 13,
  frames: 8,
  aspect: [1, 4],
  params: { color: '#ff4d6d', core: '#ffffff', width: 0.11, intensity: 1, motes: 14, style: 'pulse' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['solid', '恒定'], ['pulse', '脉冲'], ['helix', '双螺旋']] },
    { key: 'width', label: '宽度', type: 'range', min: 0.03, max: 0.15, step: 0.005 },
    { key: 'intensity', label: '强度', type: 'range', min: 0.2, max: 1.5, step: 0.01 },
    { key: 'motes', label: '能量粒子', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.35 },
  init(c) {
    c.motes = spawn(c.fork('motes'), Math.max(0, Math.round(c.p.motes)), (r) => ({
      off: r.range(-0.75, 0.75), ph: r.next(), spd: r.int(1, 2), sz: r.range(0.012, 0.028),
      b: r.range(0.35, 1), wob: r.range(0.004, 0.012), wf: r.int(1, 2), wa: r.angle(), edge: r.chance(0.4),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame); // 每帧独立：亮度/粒子逐帧跳动
    const fl = 0.88 + 0.24 * fr.next();
    const ws = clamp(p.width, 0.03, 0.15), wc = ws * 0.3;
    const k = clamp(p.intensity, 0.2, 1.5);
    const P = tP;
    s.each((x, y, px, py) => {
      // 在圆上采样 y（-1 与 +1 落在同一点）→ 束身竖直方向无缝平铺
      const ang = y * Math.PI;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const warp = noise.pfbm2(ca * 1.6 + 3.3, sa * 1.6 - t * P, P, 2) - 0.5;
      const xw = x + warp * ws * 0.55;
      // 沿束向下奔跑的亮节点，周期首尾一致
      const packet = Math.pow(0.5 + 0.5 * Math.cos((((y + 1) / 2) * 3 - t * 2) * TAU), 10);
      let v = 0, h = 0;
      if (p.style === 'helix') {
        // 两股相位相反的正弦束互相缠绕（沿竖直方向延伸）
        const ph = y * TAU - t * TAU * 2;
        const x1 = Math.sin(ph) * ws * 1.1;
        const d1 = (xw - x1) / (ws * 0.55), d2 = (xw + x1) / (ws * 0.55);
        const front = Math.cos(ph) > 0 ? 1 : 0.55; // 朝前的一股更亮，形成前后层次
        const s1 = Math.exp(-d1 * d1) * front, s2 = Math.exp(-d2 * d2) * (1.55 - front);
        v = Math.max(s1, s2);
        h = Math.max(Math.exp(-(d1 * d1) / 0.15) * front, Math.exp(-(d2 * d2) / 0.15) * (1.55 - front));
        v += Math.exp(-(xw * xw) / (wc * wc)) * 0.35;
        v += packet * Math.exp(-(xw * xw) / (ws * ws)) * 0.35;
      } else {
        const m0 = p.style === 'pulse' ? 0.6 + 0.4 * Math.pow(0.5 + 0.5 * Math.sin(y * TAU - t * TAU * 3), 2) : 0.9 + 0.1 * Math.sin(t * TAU * 4);
        const m = m0 * (0.88 + 0.22 * packet);
        const w = ws * (p.style === 'pulse' ? 0.8 + 0.3 * m0 : 1);
        const q = (xw * xw) / (w * w);
        if (q > 9) return;
        v = Math.exp(-q) * m;
        h = Math.exp(-(xw * xw) / (wc * wc)) * (p.style === 'pulse' ? m0 * m0 : 1);
        // 束缘细高光：让激光有清晰体积轮廓
        v += Math.exp(-Math.pow((Math.abs(xw) - w * 0.9) / (w * 0.22), 2)) * 0.1;
      }
      v *= fl * k; h *= fl * k;
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
    // 沿束飞行的能量粒子：整数圈下落 + 横向摇曳，进出画面淡出
    for (const mt of c.motes) {
      const u = (mt.ph + t * mt.spd) % 1;
      const y = -1 + 2 * u;
      const wob = Math.sin(TAU * (t * mt.wf + mt.ph) + mt.wa) * mt.wob;
      const x = mt.off * ws + wob;
      const env = Math.sin(Math.PI * u);
      const a = env * env * mt.b * (0.45 + 0.75 * fr.next()) * fl;
      const dir = mt.edge ? Math.sign(mt.off || 1) : 0;
      const c2 = mix(col, core, 0.4 + 0.4 * (1 - env));
      s.line(x, y - mt.spd * 0.06, x + dir * 0.01, y, mt.sz * 0.5, c2, a * 0.7, true, 0.85);
      if (a > 0.45) s.glow(x, y, mt.sz * 1.4, mt.edge ? core : col, a * 0.5, 2);
    }
  },
});

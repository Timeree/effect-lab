import { defineEffect, TAU, clamp, mix } from '../../core/index.js';
import { petal, poisonRamp, dustMotes, eachDust } from '../_tools/index.js';

// GID-133 毒藤疯长：毒藤周期性生长缠绕、荆棘尖刺、叶光与漂浮毒孢子，可无缝循环
export default defineEffect({
  id: 'exp.133',
  name: 'GID-133 毒藤疯长',
  category: 'experimental',
  desc: '毒藤周期性生长缠绕、荆棘尖刺、叶光与漂浮毒孢子，可无缝循环',
  loop: true,
  fps: 12,
  frames: 16,
  params: { color: '#7ad81e', core: '#eaffb0', vine: '#1d3a12', vines: 5, length: 0.7, thorns: 0.6, spores: 12 },
  schema: [
    { key: 'color', label: '藤蔓辉光', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'vine', label: '藤身色', type: 'color' },
    { key: 'vines', label: '藤蔓数', type: 'int', min: 2, max: 9, step: 1 },
    { key: 'length', label: '藤蔓长度', type: 'range', min: 0.3, max: 0.9, step: 0.01 },
    { key: 'thorns', label: '荆棘强度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'spores', label: '毒孢子数', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.24 },
  init(c) {
    const r = c.fork('vines');
    c.vines = Array.from({ length: 9 }, () => ({
      a: r.angle() * 0.5 + Math.PI / 2 + (r.next() - 0.5) * 1.2, // 大体向上、左右散开
      ph: r.range(0, TAU), bend: r.range(-0.9, 0.9), wf: r.int(1, 2),
      b: r.range(0.6, 1), leaves: r.int(2, 4),
    }));
    c.spores = dustMotes(c.fork('spores'), Math.max(0, Math.round(c.p.spores)), {
      xMin: -0.85, xMax: 0.85, yMin: -0.85, yMax: 0.85, sizeMin: 0.006, sizeMax: 0.015,
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), vine = c.color('vine');
    const fr = c.rngAt(c.frame * 11 + 5);
    const L = clamp(p.length, 0.3, 0.9);
    const th = clamp(p.thorns, 0, 1);
    // 毒雾底
    s.glow(0, 0.55, 0.6, mix(col, vine, 0.5), 0.08, 2);
    // 藤蔓：从底部生长点沿弯曲路径生长（生长包络 sin → 无缝）
    const nv = Math.round(clamp(p.vines, 2, 9));
    for (let i = 0; i < nv; i++) {
      const q = c.vines[i];
      const grow = 0.5 + 0.5 * Math.sin(TAU * t + q.ph); // 0→1→0 呼吸生长
      const env = Math.pow(Math.sin(grow * Math.PI), 0.5);
      const steps = 16;
      let px = 0, py = 0.62;
      const maxU = grow;
      for (let j = 1; j <= steps; j++) {
        const u = (j / steps) * maxU;
        if (u <= 0) continue;
        // 藤身弯曲：基础方向 + 弯曲 + 蠕动
        const a = q.a + q.bend * u + 0.12 * Math.sin(TAU * (q.wf * t) + q.ph + u * 4);
        const x = px + Math.cos(a) * (L / steps);
        const y = py + Math.sin(a) * (L / steps) * 0.9;
        const w = 0.035 * (1 - 0.55 * u);
        s.line(px, py, x, y, w, vine, 0.9, false);
        s.line(px, py, x, y, w * 0.4, mix(vine, col, 0.5), 0.4 * env * q.b, true);
        // 荆棘：每隔几节伸出一对尖刺
        if (th > 0.02 && j % 3 === 0 && u < maxU * 0.95) {
          const ta = a + Math.PI / 2;
          const tl = 0.025 * th * (1 - u * 0.4);
          s.line(x, y, x + Math.cos(ta) * tl, y + Math.sin(ta) * tl, 0.008, mix(col, core, 0.3), 0.6 * env, true);
          s.line(x, y, x - Math.cos(ta) * tl, y - Math.sin(ta) * tl, 0.008, mix(col, core, 0.3), 0.6 * env, true);
        }
        // 叶光：藤蔓节点上的小花瓣
        if (j % Math.max(2, Math.round(steps / q.leaves)) === 0 && u > 0.1) {
          petal(s, x, y, a + 0.8, 0.06, 0.03, mix(col, core, 0.3), 0.45 * env * q.b, 0.5, null);
        }
        px = x; py = y;
      }
      // 藤尖亮芽
      if (grow > 0.05) {
        s.glow(px, py, 0.035, col, 0.4 * env * q.b, 2);
        s.glint(px, py, 0.04, core, 0.45 * env * q.b, q.a);
      }
    }
    // 底部藤丛辉光
    s.glow(0, 0.62, 0.2, col, 0.2, 2);
    // 漂浮毒孢子
    eachDust(c.spores, t, (d, x, y, tw) => {
      const a = d.b * tw * 0.6;
      if (a <= 0.02) return;
      s.glow(x, y, d.size * 2.2, col, a * 0.45, 2);
      s.glow(x, y, d.size * 0.8, core, a * 0.6, 2);
    });
  },
});

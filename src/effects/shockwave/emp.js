import { defineEffect, ease, smoothstep, boltPath, drawBolt } from '../../core/index.js';

// 电磁脉冲：带电弧的环向外扩张，沿途留下衰减的同心扫描环
export default defineEffect({
  id: 'shockwave.emp',
  name: '电磁脉冲',
  category: 'shockwave',
  desc: 'EMP：带电弧的脉冲环向外扩张，伴随衰减的同心扫描环与中心电火花',
  fps: 14,
  frames: 24,
  params: { color: '#4fd8ff', core: '#e8fbff', arcs: 14, radius: 0.85, ripple: 3, jitter: 0.6, style: 'arc' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['arc', '电弧环'], ['clean', '纯净环']] },
    { key: 'arcs', label: '电弧数', type: 'range', min: 0, max: 16, step: 1 },
    { key: 'radius', label: '范围', type: 'range', min: 0.5, max: 0.9, step: 0.01 },
    { key: 'ripple', label: '扫描环数', type: 'range', min: 0, max: 6, step: 1 },
    { key: 'jitter', label: '电弧抖动', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p, frame } = c;
    const col = c.color('color'), core = c.color('core');
    const out = ease.outCubic(t);
    const R = p.radius * (0.12 + 0.95 * out);
    const a = 1 - smoothstep(0.55, 1, t);
    if (a > 0) {
      const n = Math.round(p.ripple);
      for (let i = 1; i <= n; i++) {
        const k = i / (n + 1), rr = R * (1 - 0.55 * k);
        if (rr > 0.02) s.ring(0, 0, rr, 0.05, col, a * 0.5 * (1 - k), 0.8);
      }
      s.ring(0, 0, R, 0.16, col, a * 0.55, 1);
      s.ring(0, 0, R, 0.06, core, a, 0.6);
      if (p.style === 'arc' && p.arcs > 0) {
        const m = Math.round(p.arcs), seg = Math.floor(frame / 2);
        for (let i = 0; i < m; i++) {
          const r = c.rngAt(seg * 131 + i);
          const a0 = r.angle(), a1 = a0 + r.range(0.25, 0.7);
          const r0 = R * r.range(0.82, 1.0), r1 = R * r.range(0.9, 1.18);
          const pts = boltPath(r, Math.cos(a0) * r0, Math.sin(a0) * r0, Math.cos(a1) * r1, Math.sin(a1) * r1, 0.28 * p.jitter, 3);
          drawBolt(s, pts, 0.05, col, core, a * r.range(0.6, 1));
        }
      }
    }
    // 中心电火花
    const fl = 1 - smoothstep(0, 0.3, t);
    if (fl > 0) {
      s.glow(0, 0, 0.5 * (0.4 + out), core, fl * 1.5, 1.2);
      const r = c.rngAt(frame * 17 + 5);
      for (let i = 0; i < 5; i++) {
        const ang = r.angle(), L = r.range(0.2, 0.5) * (0.4 + out);
        drawBolt(s, boltPath(r, 0, 0, Math.cos(ang) * L, Math.sin(ang) * L, 0.3, 3), 0.05, col, core, fl);
      }
    }
  },
});

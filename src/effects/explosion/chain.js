import { defineEffect, TAU, ease, spawn, eachParticle, mix } from '../../core/index.js';
import { makeFireball, drawFireball, fireRamp } from './_fireball.js';

// 连环爆炸：多个小号火焰爆炸在随机位置依次引爆，
// 每次引爆带一圈短促的冲击环，余烬与烟尘在整片区域缓缓飘散
export default defineEffect({
  id: 'explosion.chain',
  name: '连环爆炸',
  category: 'explosion',
  desc: '多个小号火焰爆炸在带种子的随机位置依次引爆，伴随冲击环与四散余烬',
  fps: 14,
  frames: 26,
  params: { color: '#ff8a2a', core: '#fff3c4', smoke: '#4a4038', smokeAmount: 0.8, radius: 0.42, sparks: 4, rough: 0.5, count: 5, spread: 0.6, style: 'classic' },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'smoke', label: '烟色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['classic', '带烟'], ['clean', '纯火']] },
    { key: 'count', label: '爆炸数', type: 'range', min: 2, max: 9, step: 1 },
    { key: 'spread', label: '散布', type: 'range', min: 0.1, max: 0.75, step: 0.01 },
    { key: 'radius', label: '大小', type: 'range', min: 0.2, max: 0.6, step: 0.01 },
    { key: 'smokeAmount', label: '烟量', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'sparks', label: '火星数', type: 'range', min: 0, max: 12, step: 1 },
    { key: 'rough', label: '边缘起伏', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.2 },
  init(c) {
    const n = Math.round(c.p.count), span = 0.45, r = c.fork('chain');
    c.span = span;
    c.fbs = [];
    for (let i = 0; i < n; i++) {
      const a = r.angle(), d = i === 0 ? 0 : r.range(0.3, 1) * c.p.spread;
      c.fbs.push({
        x: Math.cos(a) * d, y: Math.sin(a) * d,
        delay: i === 0 ? 0 : r.range(0.06, 1 - span),
        k: i === 0 ? 1 : r.range(0.6, 0.95),
        fb: makeFireball(c, 'chain' + i, 8),
      });
    }
    // 全场飘散的余烬
    c.embers = spawn(c.fork('embers'), 20, (r) => {
      const a = r.angle(), v = r.range(0.5, 1.6);
      return {
        delay: r.range(0.02, 0.7), life: r.range(0.3, 0.6), x: 0, y: 0,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.2, drag: 1.8, g: 0.15,
        tw: r.range(8, 18), ph: r.range(0, TAU),
      };
    });
  },
  render(c) {
    const { s, t, p } = c;
    for (const b of c.fbs) drawFireball(c, b.fb, b.x, b.y, p.radius * b.k, (t - b.delay) / c.span, 0);
    for (const b of c.fbs) drawFireball(c, b.fb, b.x, b.y, p.radius * b.k, (t - b.delay) / c.span, 1);
    s.emit(fireRamp(c.color('color'), c.color('core')));
    for (const b of c.fbs) drawFireball(c, b.fb, b.x, b.y, p.radius * b.k, (t - b.delay) / c.span, 2);
    // 每次引爆的短促冲击环
    for (const b of c.fbs) {
      const u = (t - b.delay) / (c.span * 0.8);
      if (u <= 0 || u >= 1) continue;
      const rr = p.radius * b.k * (0.25 + 1.0 * ease.outCubic(u));
      s.ring(b.x, b.y, rr, 0.035 * (1 - 0.5 * u), mix(c.color('core'), c.color('color'), 0.4), Math.pow(1 - u, 1.8) * 0.4, 0.7);
    }
    // 余烬
    eachParticle(c.embers, t, (sp, st) => {
      if (st.y < -1.05) return;
      const life = 1 - st.age;
      const tw = 0.4 + 0.6 * Math.sin(st.age * sp.tw + sp.ph);
      const a = Math.max(0, life) * tw * 0.8;
      if (a <= 0.01) return;
      s.line(st.x, st.y, st.x - sp.vx * 0.028, st.y - sp.vy * 0.028, 0.02, mix(c.color('color'), c.color('core'), 0.5), a, true, 0.85);
      if (tw > 0.66) s.glint(st.x, st.y, 0.026, c.color('core'), a * 0.9, st.age * 5);
    });
  },
});

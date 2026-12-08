import { defineEffect } from '../../core/index.js';
import { makeFireball, drawFireball, fireRamp } from './_fireball.js';

// 连环爆炸：多个小号火焰爆炸在随机位置依次引爆
export default defineEffect({
  id: 'explosion.chain',
  name: '连环爆炸',
  category: 'explosion',
  desc: '多个小号火焰爆炸在带种子的随机位置依次引爆',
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
  },
  render(c) {
    const { s, t, p } = c;
    for (const b of c.fbs) drawFireball(c, b.fb, b.x, b.y, p.radius * b.k, (t - b.delay) / c.span, 0);
    for (const b of c.fbs) drawFireball(c, b.fb, b.x, b.y, p.radius * b.k, (t - b.delay) / c.span, 1);
    s.emit(fireRamp(c.color('color'), c.color('core')));
    for (const b of c.fbs) drawFireball(c, b.fb, b.x, b.y, p.radius * b.k, (t - b.delay) / c.span, 2);
  },
});

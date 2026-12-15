import { defineEffect, TAU, clamp, mix } from '../../core/index.js';

export default defineEffect({
  id: 'explosion.petals', name: '花瓣爆散', category: 'explosion',
  desc: '柔亮花瓣从中心卷出，翻转、飘散，留下短暂的粉色余辉',
  loop: false, frames: 24, fps: 18,
  params: { color: '#ff78b9', core: '#fff0da', count: 18, radius: 0.8, curl: 0.9 },
  schema: [
    { key: 'color', label: '花瓣色', type: 'color' },
    { key: 'core', label: '花心色', type: 'color' },
    { key: 'count', label: '花瓣数量', type: 'int', min: 6, max: 32, step: 1 },
    { key: 'radius', label: '散开半径', type: 'range', min: 0.3, max: 1, step: 0.05 },
    { key: 'curl', label: '卷曲程度', type: 'range', min: 0, max: 1.5, step: 0.05 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.15 },
  init(c) {
    const r = c.fork('petals');
    c.petals = Array.from({ length: 32 }, () => ({ a: r.angle(), speed: r.range(0.5, 1), size: r.range(0.07, 0.14), rot: r.angle() }));
  },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const fade = Math.sin(Math.PI * t) ** 0.7;
    s.glow(0, 0, 0.36 * (1 - t) + 0.1, core, fade * (1 - t) * 0.65, 2);
    for (let i = 0; i < clamp(Math.round(p.count), 6, 32); i++) {
      const q = c.petals[i], r = p.radius * q.speed * Math.sqrt(t);
      const a = q.a + t * p.curl, size = q.size * (0.4 + 0.6 * Math.sin(Math.PI * t));
      const x = Math.cos(a) * r, y = Math.sin(a) * r + t * t * 0.16;
      s.ellipse(x, y, size, size * (0.2 + 0.25 * Math.abs(Math.sin(q.rot + t * 8))), mix(col, core, i % 3 * 0.18), fade * 0.85, 0.3, false, a + q.rot + t * 3);
      s.glow(x, y, size * 1.5, col, fade * 0.12, 2);
    }
  },
});

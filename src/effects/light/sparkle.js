import { defineEffect, spawn } from '../../core/index.js';

// 星光闪烁：随机位置此起彼伏的星芒
export default defineEffect({
  id: 'light.sparkle',
  name: '星光闪烁',
  category: 'light',
  desc: '随机位置此起彼伏的星芒，可循环',
  loop: true,
  fps: 14,
  params: { color: '#ffe9a8', core: '#ffffff', count: 9, magnitude: 1, spread: 0.85, style: 'star' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['star', '四角星'], ['cross', '细十字'], ['diamond', '菱形'], ['dot', '光点']] },
    { key: 'count', label: '数量', type: 'range', min: 1, max: 30, step: 1 },
    { key: 'magnitude', label: '大小', type: 'range', min: 0.3, max: 2, step: 0.01 },
    { key: 'spread', label: '散布范围', type: 'range', min: 0.2, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.2 },
  init(c) {
    c.stars = spawn(c.rng, Math.round(c.p.count), (r) => ({
      x: r.range(-1, 1), y: r.range(-1, 1), ph: r.next(), size: r.range(0.09, 0.22), rot: r.pick([0, Math.PI / 4]),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    for (const st of c.stars) {
      const age = (t + st.ph) % 1; // 每个循环闪一次
      const k = Math.sin(age * Math.PI);
      const sz = st.size * k * p.magnitude;
      if (sz < 0.012) continue;
      const x = st.x * p.spread, y = st.y * p.spread;
      if (p.style === 'star') {
        s.glint(x, y, sz, col, k, st.rot, 0.14);
        s.glint(x, y, sz * 0.5, core, k, st.rot, 0.3);
      } else if (p.style === 'cross') {
        s.glint(x, y, sz * 1.2, col, k, st.rot, 0.05);
        s.glow(x, y, sz * 0.3, core, k, 2);
      } else if (p.style === 'diamond') {
        s.eachIn(x, y, sz * 0.6, (u, v, px, py) => {
          const d = Math.abs(u - x) + Math.abs(v - y);
          const e = 1 - d / (sz * 0.6);
          if (e <= 0) return;
          s.addPx(px, py, col[0], col[1], col[2], k);
          if (e > 0.5) s.addPx(px, py, core[0], core[1], core[2], k * 0.8);
        });
      } else {
        s.glow(x, y, sz * 0.7, col, k * 0.9, 2);
        s.glow(x, y, sz * 0.3, core, k, 2);
      }
    }
  },
});

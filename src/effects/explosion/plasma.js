import { defineEffect, TAU, ease, smoothstep, energyRamp, boltPath, drawBolt } from '../../core/index.js';

// 等离子爆炸：蓝白核心闪光 + 向外扩张的电环 + 放射锯齿闪电 + 等离子团块
export default defineEffect({
  id: 'explosion.plasma',
  name: '等离子爆炸',
  category: 'explosion',
  desc: '电光感爆炸：蓝白核心闪光、扩张电环、放射锯齿闪电与等离子团块',
  frames: 14,
  fps: 16,
  params: { color: '#4da6ff', core: '#ffffff', color2: '#a05cff', arcs: 8, radius: 0.6, style: 'arc' },
  schema: [
    { key: 'color', label: '电光色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'color2', label: '等离子色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['arc', '放射电弧'], ['orb', '等离子团']] },
    { key: 'arcs', label: '电弧数', type: 'range', min: 0, max: 16, step: 1 },
    { key: 'radius', label: '半径', type: 'range', min: 0.3, max: 0.8, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    const r = c.fork('blobs');
    c.blobs = [];
    for (let i = 0; i < 6; i++) c.blobs.push({ a: (i / 6) * TAU + r.range(-0.4, 0.4), d: r.range(0.2, 0.5), size: r.range(0.35, 0.55) });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), col2 = c.color('color2');
    const orb = p.style === 'orb';
    const grow = ease.outCubic(Math.min(1, t / 0.45));
    const R = p.radius;
    const fade = 1 - smoothstep(0.5, 1, t);
    // 等离子团块：标量场 → 能量色带
    const pr = R * (orb ? 0.85 : 0.5) * (0.35 + 0.65 * grow);
    const heat = 1 - smoothstep(orb ? 0.4 : 0.2, orb ? 0.95 : 0.7, t);
    if (heat > 0.01) {
      s.eachIn(0, 0, pr * 1.2, (x, y, px, py) => {
        let h = 1 - (x * x + y * y) / (pr * pr * 0.45);
        for (const b of c.blobs) {
          const dx = x - Math.cos(b.a) * b.d * pr, dy = y - Math.sin(b.a) * b.d * pr, r = b.size * pr;
          const k = 1 - (dx * dx + dy * dy) / (r * r);
          if (k > h) h = k;
        }
        if (h <= 0) return;
        const n = noise.fbm2(x * 5 + 3, y * 5 + 9, 3);
        s.heatPx(px, py, Math.pow(h, 0.7) * (0.45 + 1.1 * n) * heat * (orb ? 1.5 : 1.1));
      });
      s.emit(energyRamp(col2, core, 0.4));
    }
    // 向外扩张的电环
    const ra = 1 - smoothstep(0.2, 0.8, t);
    if (ra > 0) {
      const rr = R * (0.25 + 1.05 * ease.outCubic(Math.min(1, t / 0.75)));
      s.ring(0, 0, rr, 0.08, col, ra * 0.7, 0.8);
      s.ring(0, 0, rr, 0.03, core, ra, 0.8);
    }
    // 放射锯齿闪电：每 2 帧重新随机
    const n = Math.round(p.arcs), k = Math.floor(c.frame / 2);
    for (let i = 0; i < n; i++) {
      const r = c.rngAt(k * 32 + i);
      const a = (i / n) * TAU + r.range(-0.3, 0.3), len = R * (0.55 + 0.5 * r.next()) * grow;
      const pts = boltPath(r, 0, 0, Math.cos(a) * len, Math.sin(a) * len, 0.22, 3);
      drawBolt(s, pts, 0.028, col, core, fade);
    }
    // 核心闪光
    const fl = 1 - smoothstep(0, 0.22, t);
    if (fl > 0) {
      s.glow(0, 0, R * 0.95, col, fl * 0.9, 1.5);
      s.glow(0, 0, R * 0.5, core, fl * 1.2, 2);
    }
  },
});

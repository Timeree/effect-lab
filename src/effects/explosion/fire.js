import { defineEffect, TAU, ease, smoothstep, spawn, eachParticle, ramp, mix, scale, hueShift } from '../../core/index.js';

// 火焰爆炸：经典像素风火球 —— 带噪声边缘的团块向外膨胀减速，白闪后冷却成暗色烟
export default defineEffect({
  id: 'explosion.fire',
  name: '火焰爆炸',
  category: 'explosion',
  desc: '经典像素风火球：团块向外膨胀并减速，白闪后冷却成暗色烟并消散',
  frames: 16,
  fps: 14,
  params: { color: '#ff8a2a', core: '#fff4c2', smoke: '#4d3f38', smokeAmount: 0.7, radius: 0.6, sparks: 10, rough: 0.5, style: 'classic' },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '白芯色', type: 'color' },
    { key: 'smoke', label: '烟色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['classic', '带烟'], ['clean', '纯火']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.25, max: 0.8, step: 0.01 },
    { key: 'smokeAmount', label: '烟量', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'sparks', label: '火星数', type: 'range', min: 0, max: 30, step: 1 },
    { key: 'rough', label: '边缘起伏', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.2 },
  init(c) {
    const r = c.fork('blobs');
    c.blobs = [];
    for (let i = 0; i < 8; i++) {
      c.blobs.push({ a: (i / 8) * TAU + r.range(-0.3, 0.3), d: r.range(0.25, 0.5), size: r.range(0.38, 0.5), seed: r.range(0, 40) });
    }
    c.sparks = spawn(c.fork('sparks'), Math.round(c.p.sparks), (r) => {
      const a = r.angle(), v = r.range(1.2, 2.4);
      return { delay: r.range(0, 0.08), life: r.range(0.4, 0.8), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3.2 };
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), smoke = c.color('smoke');
    const out = ease.outCubic(Math.min(1, t / 0.55)); // 膨胀并减速
    const R = p.radius * (0.3 + 0.7 * out);
    const heat = 1 - smoothstep(0.25, 0.85, t); // 逐渐冷却
    const fade = 1 - smoothstep(0.7, 1, t);
    const fire = ramp([
      [0, scale(hueShift(col, -20), 0.38), 0],
      [0.15, scale(hueShift(col, -14), 0.6), 0.9],
      [0.42, col, 1],
      [0.72, mix(col, core, 0.6), 1],
      [1, core, 1],
    ]);
    const pos = c.blobs.map((b) => [Math.cos(b.a) * b.d * R, Math.sin(b.a) * b.d * R, b.size * R]);
    const sm = p.style === 'clean' ? 0 : p.smokeAmount;
    if (sm > 0) {
      const sa = sm * smoothstep(0.06, 0.3, t) * fade;
      s.puff(0, 0, R * 0.8, smoke, sa, 0.35, 3.3, 0.3);
      for (let i = 0; i < pos.length; i++) s.puff(pos[i][0] * 0.8, pos[i][1] * 0.8, pos[i][2] * 1.1, smoke, sa * 0.9, 0.35, c.blobs[i].seed, 0.3);
    }
    if (heat > 0.01) {
      const f = 3 / (0.5 + p.rough), k0 = 1 - p.rough * 0.9, k1 = p.rough * 1.8;
      s.eachIn(0, 0, R * 1.1, (x, y, px, py) => {
        let h = 1 - (x * x + y * y) / (R * R * 0.42);
        for (let i = 0; i < pos.length; i++) {
          const dx = x - pos[i][0], dy = y - pos[i][1];
          const k = 1 - (dx * dx + dy * dy) / (pos[i][2] * pos[i][2]);
          if (k > h) h = k;
        }
        if (h <= 0) return;
        const n = noise.fbm2(x * f + 7, y * f + 3, 3);
        s.heatPx(px, py, Math.pow(h, 0.8) * (k0 + k1 * n) * heat * (1.25 + 0.9 * (1 - t)));
      });
      s.emit(fire);
    }
    const fl = 1 - smoothstep(0, 0.18, t); // 开场白闪
    if (fl > 0) {
      s.glow(0, 0, R * 1.4, core, fl * 0.8, 1.5);
      s.glow(0, 0, R * 0.7, core, fl, 2);
    }
    eachParticle(c.sparks, t, (sp, st) => {
      const a = (1 - st.age) * fade;
      s.line(st.x, st.y, st.x - sp.vx * 0.04, st.y - sp.vy * 0.04, 0.035, mix(col, core, 0.5), a, true, 0.8);
    });
  },
});

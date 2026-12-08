import { defineEffect, TAU, ease, clamp } from '../../core/index.js';

// GID-080 色差冲击：屏幕级冲击波 + 红蓝通道径向分离，四角残留色边
export default defineEffect({
  id: 'exp.080',
  name: 'GID-080 色差冲击',
  category: 'experimental',
  desc: '全屏冲击波爆发，红蓝通道沿径向分离，边缘色边随冲击强度伸缩',
  loop: true,
  frames: 20,
  fps: 16,
  bleed: true,
  params: {
    color: '#eaf7ff', accent: '#7bb8ff',
    split: 0.05, radius: 1.1, rings: 3, spokes: 10,
  },
  schema: [
    { key: 'color', label: '冲击色', type: 'color' },
    { key: 'accent', label: '铺光色', type: 'color' },
    { key: 'split', label: '色差强度', type: 'range', min: 0, max: 0.15, step: 0.002 },
    { key: 'radius', label: '冲击半径', type: 'range', min: 0.6, max: 1.3, step: 0.01 },
    { key: 'rings', label: '冲击环数', type: 'int', min: 0, max: 5, step: 1 },
    { key: 'spokes', label: '放射线数', type: 'int', min: 3, max: 20, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.25 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), accent = c.color('accent');
    const split = clamp(Number(p.split), 0, 0.15);
    const R0 = clamp(Number(p.radius) || 1.1, 0.5, 1.4);
    const nR = clamp(Math.round(p.rings), 0, 5);
    const nS = clamp(Math.round(p.spokes), 3, 20);
    const imp = Math.pow(Math.sin(Math.PI * t), 2); // 首尾为 0，天然无缝
    const grow = ease.outCubic(clamp(t / 0.75));
    const spin = t * TAU;
    const seedPh = c.rngAt(505).next() * TAU; // 换种子改变纹样相位
    const off = split * (0.25 + 0.75 * imp);

    // 标量场：常驻透镜纹 + 冲击环 + 放射线
    const field = (x, y) => {
      const d = Math.hypot(x, y);
      let v = 0.03 + 0.055 * Math.pow(0.5 + 0.5 * Math.cos(d * TAU * 4 - t * TAU + seedPh), 3);
      v += 0.028 * (0.5 + 0.5 * Math.sin(x * TAU * 3 + spin + seedPh));
      v += Math.exp(-d * d * 26) * (0.15 + 1.45 * imp);
      for (let i = 0; i < nR; i++) {
        const rr = R0 * (0.1 + (0.42 + 0.4 * i) * grow);
        const w = 0.035 + 0.022 * i;
        const k = (d - rr) / w;
        v += Math.exp(-k * k) * (0.62 - 0.09 * i) * imp;
      }
      if (d > 0.005) {
        const ang = Math.atan2(y, x);
        const ra = Math.pow(0.5 + 0.5 * Math.cos(ang * nS - spin * 2 + seedPh), 10);
        v += ra * Math.exp(-d * 1.7) * 0.5 * (0.3 + 0.7 * imp);
      }
      return v;
    };

    s.each((x, y, px, py) => {
      const d = Math.hypot(x, y) || 1e-4;
      const ux = x / d, uy = y / d;
      const fr = field(x + ux * off, y + uy * off);
      const fg = field(x, y);
      const fb = field(x - ux * off, y - uy * off);
      const V = Math.min(0.92, Math.max(fr, fg, fb));
      if (V <= 0.003) return;
      s.addPx(px, py, (col[0] * fr) / V, (col[1] * fg) / V, (col[2] * fb) / V, V);
    });

    // 冲击铺光 + 核心
    s.glow(0, 0, R0 * (0.45 + 0.6 * grow), accent, imp * 0.18, 2);
    if (imp > 0.01) {
      s.glow(0, 0, 0.1 + 0.3 * imp, col, imp * 0.5, 1.9);
      s.glint(0, 0, 0.2 + 0.5 * imp, col, imp * 0.55, spin, 0.09);
    }
  },
});

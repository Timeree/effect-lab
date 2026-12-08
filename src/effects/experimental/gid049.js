import { defineEffect, TAU, clamp, smoothstep, mix, spawn } from '../../core/index.js';

// GID-049 极光：几条横贯画面的光带缓缓摆动，边缘被噪声撕成丝缕，颜色上下渐变
export default defineEffect({
  id: 'exp.049',
  name: 'GID-049 极光',
  category: 'experimental',
  desc: '数条极光帷幕在夜空中缓缓摆动，绿蓝紫渐变，光带边缘被噪声撕成流动丝缕',
  loop: true,
  bleed: true,
  fps: 14,
  frames: 24,
  params: {
    color: '#46ffb4', accent: '#8a5cff', core: '#e6fff6',
    bands: 4, width: 0.18, intensity: 1.1, sway: 1, stars: 14,
  },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'accent', label: '副色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'bands', label: '光带数', type: 'int', min: 1, max: 7, step: 1 },
    { key: 'width', label: '光带宽度', type: 'range', min: 0.08, max: 0.4, step: 0.01 },
    { key: 'intensity', label: '亮度', type: 'range', min: 0.15, max: 1.6, step: 0.01 },
    { key: 'sway', label: '摆动幅度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'stars', label: '星点数', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 10, dither: 0.6, bloom: 0.26 },
  init(c) {
    const n = clamp(Math.round(c.p.stars), 0, 30);
    c.stars = spawn(c.fork('stars'), n, (r) => ({
      x: r.range(-1, 1), y: r.range(-1, 1),
      size: r.range(0.01, 0.028), tw: r.int(1, 3), ph: r.next(), a: r.range(0.15, 0.48),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), accent = c.color('accent'), core = c.color('core');
    const bands = clamp(Math.round(p.bands), 1, 7);
    const width = clamp(p.width, 0.08, 0.4);
    const intensity = clamp(p.intensity, 0.15, 1.6);
    const sway = clamp(p.sway, 0, 1);
    const P = 3;
    const denom = Math.max(1, bands - 1);
    s.each((x, y, px, py) => {
      let r = 0, g = 0, b = 0;
      for (let k = 0; k < bands; k++) {
        const kk = k - (bands - 1) / 2;
        const phase = k * 1.73;
        const yc = -0.34 + kk * 0.2
          + sway * (0.16 * Math.sin(x * 1.7 + t * TAU + phase)
            + 0.06 * Math.sin(x * 3.4 - t * TAU * 2 + phase * 1.9));
        const w = width * (0.75 + 0.3 * Math.sin(x * 1.2 + phase * 1.3));
        const d = (y - yc) / w;
        const body = Math.exp(-d * d * 3.0) + 0.4 * Math.exp(-d * d * 16);
        if (body < 0.01) continue;
        const fil = noise.pfbm2(x * 2.4 + t * P + phase * 3.1, y * 0.75 + phase * 2.2, P, 3);
        const fall = 0.14 + 0.86 * smoothstep(1.05, -0.7, y); // 上浓下淡
        const v = body * fall * (0.25 + 1.15 * fil) * intensity;
        if (v < 0.006) continue;
        const kkNorm = clamp((kk + denom / 2) / denom);
        const gk = clamp(kkNorm + (fil - 0.5) * 0.5);
        const cc = mix(col, accent, gk);
        const cc2 = mix(cc, core, clamp(body * 0.9 - 0.3) * (0.5 + 0.5 * fil));
        r += cc2[0] * v; g += cc2[1] * v; b += cc2[2] * v;
      }
      if (r + g + b > 0.003) s.addPx(px, py, r, g, b, 0.32);
    });
    for (const st of c.stars) {
      const tw = 0.45 + 0.55 * Math.sin((t * st.tw + st.ph) * TAU);
      const a = st.a * (0.35 + 0.65 * tw);
      s.glint(st.x, st.y, st.size * 3, core, a, st.ph * TAU, 0.12);
      s.glow(st.x, st.y, st.size * 4, mix(core, accent, 0.3), a * 0.2, 1.8);
    }
  },
});

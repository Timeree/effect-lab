import { defineEffect, TAU, clamp, smoothstep, mix, spawn } from '../../core/index.js';

// GID-051 星云：整幅噪声云缓慢旋转、被第二层噪声扭曲，颜色在紫、蓝、粉之间过渡
export default defineEffect({
  id: 'exp.051',
  name: 'GID-051 星云',
  category: 'experimental',
  desc: '紫蓝粉交织的等离子星云缓缓旋转翻涌，云气被域扭曲拉出丝缕，散布闪烁星点',
  loop: true,
  bleed: true,
  fps: 12,
  frames: 24,
  params: {
    color: '#6a4bff', accent: '#b95cff', core: '#ffd6f5',
    cloud: 1.8, intensity: 1.0, warp: 0.7, stars: 18,
  },
  schema: [
    { key: 'color', label: '星云主色', type: 'color' },
    { key: 'accent', label: '星云副色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'cloud', label: '云团尺度', type: 'range', min: 0.9, max: 3.2, step: 0.01 },
    { key: 'intensity', label: '亮度', type: 'range', min: 0.15, max: 1.5, step: 0.01 },
    { key: 'warp', label: '扭曲', type: 'range', min: 0, max: 1.4, step: 0.01 },
    { key: 'stars', label: '星点数', type: 'int', min: 0, max: 40, step: 1 },
  ],
  post: { levels: 10, dither: 0.6, bloom: 0.28 },
  init(c) {
    const n = clamp(Math.round(c.p.stars), 0, 40);
    c.stars = spawn(c.fork('nebulaStars'), n, (r) => ({
      x: r.range(-1.05, 1.05), y: r.range(-1.05, 1.05),
      size: r.range(0.012, 0.05), tw: r.int(1, 3), ph: r.next(), a: r.range(0.25, 0.8),
    }));
    c.knots = spawn(c.fork('knots'), 5, (r) => ({
      a: r.angle(), d: r.range(0.15, 0.7), size: r.range(0.1, 0.28), ph: r.next(),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), accent = c.color('accent'), core = c.color('core');
    const sc = clamp(p.cloud, 0.9, 3.2);
    const intensity = clamp(p.intensity, 0.15, 1.5);
    const warp = clamp(p.warp, 0, 1.4);
    const P = 4;
    const ang = t * TAU; // 一个循环恰好转一圈 → 首尾无缝
    const ca = Math.cos(ang), sa = Math.sin(ang);
    s.each((x, y, px, py) => {
      const rx = x * ca - y * sa, ry = x * sa + y * ca;
      const wx = (noise.pfbm2(rx * sc * 0.9 + 3.4, ry * sc * 0.9 + 7.2, P, 2) - 0.5) * warp;
      const wy = (noise.pfbm2(rx * sc * 0.9 - 2.1, ry * sc * 0.9 + 1.3, P, 2) - 0.5) * warp;
      const n = noise.pfbm2(rx * sc + wx * 2.6 + 5.2 + t * P, ry * sc + wy * 2.6 + 2.7, P, 4);
      const rad = 1 - smoothstep(0.42, 1.32, Math.hypot(x, y));
      if (rad <= 0.002) return;
      const cloud = smoothstep(0.32, 0.78, n);
      if (cloud <= 0.004) return;
      const band = smoothstep(0.35, 0.95, n);
      const cc = mix(mix(col, accent, band), core, smoothstep(0.72, 1, n) * 0.55);
      const a = Math.pow(cloud, 1.7) * 0.55 * rad * intensity;
      if (a <= 0.003) return;
      s.addPx(px, py, cc[0], cc[1], cc[2], a);
      if (band > 0.7) s.addPx(px, py, core[0], core[1], core[2], (band - 0.7) * 0.6 * rad * intensity);
    });
    // 云团内部的亮核
    for (const k of c.knots) {
      const wob = 0.06 * Math.sin((t + k.ph) * TAU);
      const x = Math.cos(k.a) * k.d + wob;
      const y = Math.sin(k.a) * k.d * 0.8 + wob * 0.6;
      s.glow(x, y, k.size, mix(accent, core, 0.5), 0.18 * intensity, 1.8);
    }
    for (const st of c.stars) {
      const tw = 0.4 + 0.6 * Math.sin((t * st.tw + st.ph) * TAU);
      const a = st.a * (0.3 + 0.7 * tw);
      s.glint(st.x, st.y, st.size * 3, core, a, st.ph * TAU, 0.12);
      s.glow(st.x, st.y, st.size * 4, mix(core, accent, 0.4), a * 0.18, 1.8);
    }
  },
});

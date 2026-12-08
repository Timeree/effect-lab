import { defineEffect, TAU, fract, smoothstep, sdHex, spawn, clamp } from '../../core/index.js';

// 能量涟漪：从中心不断向外扩散的同心涟漪（圆形 / 六边形），
// 叠加湍流揉皱的波峰、逆向内收的余波、逐帧明暗与绕转的能量微粒。
export default defineEffect({
  id: 'shockwave.ripple',
  name: '能量涟漪',
  category: 'shockwave',
  desc: '从中心不断向外扩散的同心涟漪，边缘带湍流起伏与逆向余波，可循环',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#6fe0ff', core: '#ffffff', count: 3, radius: 0.82, style: 'circle', turb: 0.5, motes: 10 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['circle', '圆形'], ['hex', '六边形']] },
    { key: 'count', label: '涟漪圈数', type: 'range', min: 1, max: 6, step: 1 },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.3, max: 0.9, step: 0.01 },
    { key: 'turb', label: '湍流强度', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'motes', label: '能量微粒', type: 'range', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.motes = spawn(c.fork('motes'), clamp(Math.round(c.p.motes), 0, 24), (r, i) => ({
      a: r.angle(), rr: r.range(0.15, 0.95), spin: r.pick([1, -1]) * r.int(1, 2),
      ph: r.next(), size: r.range(0.016, 0.036), i,
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const n = Math.max(1, Math.round(p.count));
    const hex = p.style === 'hex';
    const turb = clamp(p.turb, 0, 1.5);
    const fr = c.rngAt(c.frame);
    const gl = 0.9 + 0.16 * fr.next(); // 逐帧明暗抖动（幅度很小，保证首尾差不过大）
    s.eachIn(0, 0, p.radius * 1.15 + 0.08, (x, y, px, py) => {
      let d = hex ? sdHex(x, y) : Math.hypot(x, y);
      if (d > p.radius * 1.04 + 0.05) return;
      const a = Math.atan2(y, x);
      // 湍流域扭曲：波峰半径随角度的整数谐波轻微起伏，时间项用整数周期 → 首尾无缝
      const wob = 1 + turb * (0.018 * Math.sin(a * 6 + t * TAU) + 0.011 * Math.sin(a * 11 - t * TAU * 2));
      // 可平铺噪声：让波峰亮度不均匀，避免糊成整齐的环
      const nz = noise.pfbm2(x * 3 + 1.7, y * 3 - t * 3, 3, 2) - 0.5;
      let v = 0, h = 0, back = 0;
      for (let i = 0; i < n; i++) {
        const ph = fract(t + i / n); // 整数份相位 → 首尾无缝
        const width = 0.05 + 0.07 * (1 - ph);
        const target = p.radius * (0.06 + 0.94 * ph) * wob;
        const k = Math.max(0, 1 - Math.abs(d - target) / width);
        const al = smoothstep(0, 0.12, ph) * Math.pow(1 - ph, 1.1); // 出生与消失都为零
        const kk = k * (0.82 + 0.36 * nz);
        if (kk * al > v) v = kk * al;
        if (k * k * k * al > h) h = k * k * k * al;
        // 逆向内收的余波：相位反着走，亮度更低，和主波交错
        const pb = fract(-t + i / n);
        const tb = p.radius * (0.06 + 0.94 * pb) * wob;
        const kb = Math.max(0, 1 - Math.abs(d - tb) / (width * 0.7));
        const ab = smoothstep(0, 0.12, pb) * Math.pow(1 - pb, 1.4);
        if (kb * ab > back) back = kb * ab;
      }
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v * gl));
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h * gl));
      if (back > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, back * 0.16 * gl));
    });
    // 中心核心：随帧闪烁的脉冲
    const beat = 0.5 + 0.5 * Math.sin(t * TAU);
    s.glow(0, 0, 0.2 + 0.06 * beat, col, (0.35 + 0.3 * beat) * gl, 2);
    s.glow(0, 0, 0.08, core, (0.25 + 0.25 * beat) * gl, 2);
    s.glint(0, 0, 0.15 + 0.05 * beat, core, (0.3 + 0.3 * beat) * gl, Math.PI / 4, 0.12);
    // 绕转的能量微粒：整数圈 → 无缝，逐帧闪烁
    for (const m of c.motes) {
      const a = m.a + m.spin * t * TAU;
      const rr = p.radius * (0.15 + m.rr * 0.85);
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const tw = 0.5 + 0.5 * Math.sin((t + m.ph) * TAU * 2);
      const f = c.rngAt(c.frame * 41 + m.i * 337 + 7).next();
      const flash = f > 0.86 ? (f - 0.86) * 4 : 0;
      s.glow(x, y, m.size * (1.2 + 0.6 * tw), col, (0.16 + 0.24 * tw + 0.28 * flash) * gl, 2);
      s.glint(x, y, m.size * (1.1 + 0.5 * tw), core, (0.24 + 0.4 * tw + 0.4 * flash) * gl, a);
    }
  },
});

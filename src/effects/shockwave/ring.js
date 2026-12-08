import { defineEffect, TAU, mod, smoothstep, ease } from '../../core/index.js';

// 环形冲击波：向外扩张的环，环宽与透明度逐渐减小，边缘被噪声轻微打毛
export default defineEffect({
  id: 'shockwave.ring',
  name: '环形冲击波',
  category: 'shockwave',
  desc: '向外扩张的环：环宽与透明度逐渐减小，内侧带一圈更淡的次级环',
  fps: 16,
  frames: 14,
  params: { color: '#7fd4ff', core: '#ffffff', radius: 0.8, width: 0.16, wobble: 0.4, style: 'smooth' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['smooth', '平滑'], ['jagged', '锯齿'], ['dashed', '虚线'], ['thick', '粗环']] },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.3, max: 0.85, step: 0.01 },
    { key: 'width', label: '环宽', type: 'range', min: 0.04, max: 0.3, step: 0.005 },
    { key: 'wobble', label: '边缘起伏', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const fade = 1 - smoothstep(0.35, 1, t);
    if (fade <= 0.004) return;
    const style = p.style;
    const W = p.width * (style === 'thick' ? 2 : 1) * (1 - 0.55 * t);
    const R1 = p.radius * (0.08 + 0.92 * ease.outCubic(t));
    const R2 = p.radius * (0.05 + 0.6 * ease.outCubic(t)); // 次级环跟得慢一些
    // 一道环在 (d, a) 处的亮度与亮芯亮度
    const band = (d, a, R, w, out) => {
      let rr = R, ww = w, m = 1;
      if (style === 'jagged') {
        const u = (a / TAU) * 16;
        rr += (Math.abs(mod(u, 1) - 0.5) * 2 - 0.5) * w * 1.5 + (noise.n2(Math.floor(u) * 3.7, 7.7) - 0.5) * w * 1.2;
        ww = w * 0.6;
      } else {
        rr += (noise.n2(Math.cos(a) * 2.6 + 3, Math.sin(a) * 2.6 + 3) - 0.5) * p.wobble * w * 1.2;
      }
      if (style === 'dashed') m = mod((a / TAU) * 14 + t * 0.4, 1) < 0.6 ? 1 : 0.1;
      const k = 1 - Math.abs(d - rr) / ww;
      if (k <= 0) return;
      out[0] = Math.max(out[0], (style === 'thick' ? (k > 0.3 ? 1 : 0) : smoothstep(0, 0.7, k)) * m);
      out[1] = Math.max(out[1], (style === 'thick' ? (k > 0.86 ? 1 : 0) : smoothstep(0.72, 1, k)) * m);
    };
    const o = [0, 0], o2 = [0, 0];
    s.eachIn(0, 0, p.radius + p.width * 3, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      const a = Math.atan2(y, x);
      o[0] = o[1] = o2[0] = o2[1] = 0;
      band(d, a, R1, W, o);
      band(d, a, R2, W * 0.55, o2);
      const v = Math.max(o[0], o2[0] * 0.4);
      if (v <= 0.01) return;
      s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v * fade));
      const h = Math.max(o[1], o2[1] * 0.3) * fade;
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
  },
});

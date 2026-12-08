import { defineEffect, TAU, mod, smoothstep, ease, hueShift, mix } from '../../core/index.js';

// GID-005 裂空冲击波 —— 「环形冲击波」(shockwave.ring) 的炫酷增强版：
// 保留"外扩主环 + 次级环 + 噪声边缘"的特征,升级为三重环、
// 内侧色相拖尾、旋转的放射状裂纹、贴环飞驰的碎屑与中心闪光
export default defineEffect({
  id: 'exp.005',
  name: 'GID-005 裂空冲击波',
  category: 'experimental',
  desc: '增强版环形冲击波：三重环、色相拖尾、放射裂纹、贴环碎屑与中心闪光',
  fps: 16,
  frames: 14,
  params: { color: '#7fd4ff', core: '#ffffff', style: 'smooth', radius: 0.8, width: 0.16, wobble: 0.4, streaks: 12, debris: 14 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['smooth', '平滑'], ['jagged', '锯齿'], ['dashed', '虚线'], ['thick', '粗环']] },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.3, max: 0.85, step: 0.01 },
    { key: 'width', label: '环宽', type: 'range', min: 0.04, max: 0.3, step: 0.005 },
    { key: 'wobble', label: '边缘起伏', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'streaks', label: '放射裂纹', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'debris', label: '贴环碎屑', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const r = c.fork('debris');
    c.debris = [];
    const n = Math.max(0, Math.round(c.p.debris));
    for (let i = 0; i < n; i++) {
      c.debris.push({ a: r.angle(), f: r.range(0.86, 1.12), w: r.range(-0.6, 0.6), sz: r.range(0.02, 0.05), ph: r.range(0, TAU) });
    }
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), trail = hueShift(col, 40);
    const fade = 1 - smoothstep(0.35, 1, t);
    if (fade <= 0.004) return;
    const style = p.style;
    const W = p.width * (style === 'thick' ? 2 : 1) * (1 - 0.55 * t);
    const e = ease.outCubic(t);
    const R1 = p.radius * (0.08 + 0.92 * e);
    const R2 = p.radius * (0.05 + 0.6 * e); // 次级环跟得慢一些
    const R3 = p.radius * (0.03 + 0.34 * e); // 第三道更慢更淡
    // 一道环在 (d, a) 处的亮度与亮芯亮度（沿用原版的四种样式）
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
    const o = [0, 0], o2 = [0, 0], o3 = [0, 0];
    s.eachIn(0, 0, p.radius + p.width * 3, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      const a = Math.atan2(y, x);
      o[0] = o[1] = o2[0] = o2[1] = o3[0] = o3[1] = 0;
      band(d, a, R1, W, o);
      band(d, a, R2, W * 0.55, o2);
      band(d, a, R3, W * 0.35, o3);
      const v = Math.max(o[0], o2[0] * 0.45, o3[0] * 0.25);
      if (v <= 0.01) return;
      s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v * fade));
      // 主环内侧的色相拖尾带
      const back = R1 - W * 1.7;
      if (d < R1 && d > back) {
        const k2 = (d - back) / (R1 - back);
        s.addPx(px, py, trail[0], trail[1], trail[2], k2 * k2 * 0.35 * fade);
      }
      const h = Math.max(o[1], o2[1] * 0.35, o3[1] * 0.2) * fade;
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
    // 放射裂纹：随时间缓慢旋转的短芒
    const ns = Math.max(0, Math.round(p.streaks));
    if (ns > 0 && fade > 0.05) {
      const rot = t * 0.6;
      for (let i = 0; i < ns; i++) {
        const a = rot + (i / ns) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        const r0 = R1 * (0.68 + 0.14 * noise.n2(i * 3.1, 7.7));
        const r1 = R1 * (0.95 + 0.12 * noise.n2(i * 5.3, 3.3));
        s.line(ca * r0, sa * r0, ca * r1, sa * r1, 0.02, col, 0.4 * fade, true, 0.5);
      }
    }
    // 贴环碎屑：沿主环前沿飞驰的小亮点
    for (let i = 0; i < c.debris.length; i++) {
      const dp = c.debris[i];
      const a = dp.a + dp.w * t;
      const rr = R1 * dp.f;
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const tw = 0.5 + 0.5 * Math.sin(t * 30 + dp.ph);
      s.glow(x, y, dp.sz, mix(col, core, 0.4), 0.55 * fade * tw, 2);
      const a2 = a - 0.06 - dp.w * 0.06;
      s.line(Math.cos(a2) * rr * 0.985, Math.sin(a2) * rr * 0.985, x, y, 0.015, col, 0.35 * fade, true, 0.6);
    }
    // 中心闪光
    const fl = 1 - smoothstep(0, 0.22, t);
    if (fl > 0.01) {
      s.glow(0, 0, 0.3, core, fl * 0.9, 2);
      s.glint(0, 0, 0.3 * fl + 0.05, core, fl, Math.PI / 4, 0.1);
    }
  },
});

import { defineEffect, TAU, clamp, mix, scale } from '../../core/index.js';
import { dustMotes, eachDust } from '../_tools/index.js';

// GID-129 雨落涟漪：夜雨斜织、落地涟漪扩散、溅起水花与地面薄雾，可无缝循环
export default defineEffect({
  id: 'exp.129',
  name: 'GID-129 雨落涟漪',
  category: 'experimental',
  desc: '夜雨斜织、落地涟漪扩散、溅起水花与地面薄雾，可无缝循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#7fb8ff', core: '#d8ecff', ground: '#16202e', rain: 32, ripples: 8, mist: 0.5 },
  schema: [
    { key: 'color', label: '雨色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'ground', label: '地面色', type: 'color' },
    { key: 'rain', label: '雨丝数', type: 'int', min: 0, max: 48, step: 1 },
    { key: 'ripples', label: '涟漪数', type: 'int', min: 0, max: 14, step: 1 },
    { key: 'mist', label: '薄雾浓度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.26 },
  init(c) {
    const r = c.fork('rain');
    const nr = Math.max(0, Math.round(c.p.rain));
    c.rain = Array.from({ length: 48 }, () => ({
      x: r.range(-0.95, 0.95), ph: r.next(), sp: r.pick([2, 2, 3]),
      len: r.range(0.06, 0.13), slant: r.range(-0.1, -0.04), b: r.range(0.3, 0.8),
    }));
    const rp = c.fork('ripples');
    c.ripples = Array.from({ length: 14 }, () => ({
      x: rp.range(-0.85, 0.85), y: rp.range(0.4, 0.72),
      ph: rp.next(), sp: rp.pick([1, 1, 2]), sz: rp.range(0.03, 0.07), b: rp.range(0.4, 1),
    }));
    c.mist = dustMotes(c.fork('mist'), 10, { xMin: -0.9, xMax: 0.9, yMin: 0.45, yMax: 0.8, sizeMin: 0.05, sizeMax: 0.12, axMin: 0.02, axMax: 0.06, ayMin: 0.005, ayMax: 0.02 });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), ground = c.color('ground');
    const fr = c.rngAt(c.frame * 13 + 3);
    const GY = 0.56; // 地面高度
    // 地面：暗色地面带 + 湿面反光
    s.rect(0, 0.78, 1.9, 0.44, ground, 0.55, false);
    s.line(-0.95, GY, 0.95, GY, 0.02, mix(col, core, 0.3), 0.25, true, 0, 0.6);
    // 雨丝：整数圈循环（u 周期回绕 → 首尾重合）
    const nr = Math.max(0, Math.round(p.rain));
    for (let i = 0; i < nr; i++) {
      const q = c.rain[i];
      const u = (t * q.sp + q.ph) % 1;
      const y = -0.85 + u * (GY + 0.85 - 0.03);
      const x = q.x + q.slant * u * 2;
      s.line(x, y, x + q.slant * q.len * 2, y + q.len, 0.012, mix(col, core, 0.4), q.b * 0.5, true, 0.4, 0.6);
      // 落地瞬间的溅花
      if (u > 0.965) {
        const k = (u - 0.965) / 0.035;
        s.glint(x + q.slant * 2, GY, 0.024 + k * 0.024, core, (1 - k) * q.b * 0.9, k * 2);
      }
    }
    // 涟漪：落地后扩散的椭圆环 + 湿面反光
    const nrp = Math.max(0, Math.round(p.ripples));
    for (let i = 0; i < nrp; i++) {
      const q = c.ripples[i];
      const u = (t * q.sp + q.ph) % 1;
      if (u <= 0.02 || u >= 0.98) continue;
      const env = Math.sin(u * Math.PI);
      const rr = q.sz * (0.2 + u * 1.7);
      const segs = 10;
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * TAU;
        const ex = Math.cos(a) * rr, ey = Math.sin(a) * rr * 0.38;
        s.glow(q.x + ex, GY + ey, 0.014, mix(col, core, 0.4), env * 0.5 * q.b, 2);
      }
      // 地面上的湿反光：涟漪位置的一小片竖直微光
      s.glow(q.x, GY + 0.05, rr * 0.7, mix(col, ground, 0.5), env * 0.12 * q.b, 2);
    }
    // 地面薄雾：缓慢漂移的暗淡烟团
    const mi = clamp(p.mist, 0, 1);
    if (mi > 0.01) {
      eachDust(c.mist, t, (d, x, y, tw) => {
        s.puff(x, y, d.size * (1 + 0.2 * tw), scale(col, 0.5), mi * 0.1 * (0.6 + 0.4 * tw), 0.5, d.phx * 20 + t, 0.6);
      });
    }
    // 偶发的远处闪电微光
    const flash = fr.next() > 0.82 ? (fr.next() - 0.5) * 0.2 : 0;
    if (flash > 0) s.glow(0, -0.4, 0.9, mix(col, core, 0.5), flash * 0.3, 2);
  },
});

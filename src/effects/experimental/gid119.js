import { defineEffect, TAU, clamp, mix } from '../../core/index.js';
import { haloRing, petal, heatOrb, goldRamp, risingEmbers, eachRising, radialSpikes } from '../_tools/index.js';

// GID-119 奥能法阵：双层反向旋转的符文环、花瓣光、上升奥术余烬与中央奥能热核，可无缝循环
export default defineEffect({
  id: 'exp.119',
  name: 'GID-119 奥能法阵',
  category: 'experimental',
  desc: '双层反向旋转的符文法阵、花瓣光环、上升奥术余烬与中央奥能热核，可无缝循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#ffd975', core: '#fffbe8', accent: '#c58bff', runes: 12, petals: 6, embers: 12, inner: 0.7 },
  schema: [
    { key: 'color', label: '法阵色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '奥术副色', type: 'color' },
    { key: 'runes', label: '符文数', type: 'int', min: 4, max: 20, step: 1 },
    { key: 'petals', label: '花瓣数', type: 'int', min: 0, max: 12, step: 1 },
    { key: 'embers', label: '余烬数', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'inner', label: '内环强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.embers = risingEmbers(c.fork('embers'), Math.max(0, Math.round(c.p.embers)), {
      xMin: -0.4, xMax: 0.4, yMin: 0.35, yMax: 0.65, riseMin: 0.7, riseMax: 1.0,
      sizeMin: 0.01, sizeMax: 0.026, turns: [1],
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 29 + 3);
    const nr = Math.round(clamp(p.runes, 4, 20));
    const np = Math.round(clamp(p.petals, 0, 12));
    const beat = 0.9 + 0.1 * Math.sin(t * TAU * 2);
    // 外环：符文刻度环，一循环整转 1 圈
    haloRing(s, 0, 0, 0.62, 0.02, col, core, 0.75, nr, t * TAU, 0.045);
    // 内环：反向整转 2 圈
    haloRing(s, 0, 0, 0.38, 0.014, mix(col, acc, 0.5), core, 0.6 * clamp(p.inner, 0, 1), Math.max(3, Math.round(nr / 2)), -t * TAU * 2, 0.03);
    // 环间的弧段：逐帧随机起止，法阵的"能量段"
    const rng = c.rngAt(c.frame * 157 + 9);
    for (let i = 0; i < 3; i++) {
      const a0 = rng.angle();
      s.arc(0, 0, 0.5, 0.012, a0, a0 + rng.range(0.5, 1.4), mix(col, acc, 0.4), 0.4 * beat, 0.6);
    }
    // 符文亮点：沿外环逐颗明灭
    for (let i = 0; i < nr; i++) {
      const a = t * TAU + (i / nr) * TAU;
      const x = Math.cos(a) * 0.62, y = Math.sin(a) * 0.62;
      const tw = 0.5 + 0.5 * Math.sin(TAU * (2 * t + i / nr));
      s.glint(x, y, 0.035, core, 0.35 + 0.5 * tw, a);
      s.glow(x, y, 0.03, col, 0.2 + 0.3 * tw, 2);
    }
    // 花瓣光：围绕内环缓转的花瓣
    for (let i = 0; i < np; i++) {
      const a = -t * TAU / 2 + (i / np) * TAU;
      petal(s, 0, 0, a, 0.3, 0.06, mix(col, acc, 0.3), 0.5 * beat, 0.35, core);
    }
    // 中央奥能热核
    heatOrb(s, 0, 0, 0.2 * beat, 1.2, 0.55);
    s.emit(goldRamp(core), true, 0.95);
    s.glint(0, 0, 0.12, core, 0.5 + 0.4 * fr.next(), fr.angle());
    // 上升奥术余烬
    eachRising(c.embers, t, (e, x, y, age, tw) => {
      const a = Math.sin(age * Math.PI) * e.b * tw;
      if (a <= 0.02) return;
      s.glow(x, y, e.size * 2.2, col, a * 0.5, 2);
      s.glint(x, y, e.size * 2, core, a * 0.6, age * 4);
    });
    // 外圈淡辐射光针
    radialSpikes(s, 0, 0, 0.7, 8, 0.03, 0.01, col, 0.25 * beat, -t * TAU / 8, 0.3, fr);
  },
});

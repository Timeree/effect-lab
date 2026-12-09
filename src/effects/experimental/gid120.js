import { defineEffect, TAU, clamp, mix } from '../../core/index.js';
import { heatOrb, goldRamp, risingEmbers, eachRising, shockRing, dustMotes, eachDust, radialSpikes } from '../_tools/index.js';

// GID-120 治愈圣辉：脉动的圣金热核、上升的光点、扩散的治愈环与环绕光尘，可无缝循环
export default defineEffect({
  id: 'exp.120',
  name: 'GID-120 治愈圣辉',
  category: 'experimental',
  desc: '脉动的圣金热核、上升光点、扩散治愈环与环绕光尘，可无缝循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#ffd975', core: '#fffbe8', accent: '#8affc4', motes: 14, rings: 2, rays: 8, pulse: 0.6 },
  schema: [
    { key: 'color', label: '圣辉色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '生机色', type: 'color' },
    { key: 'motes', label: '上升光点', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'rings', label: '治愈环数', type: 'int', min: 0, max: 4, step: 1 },
    { key: 'rays', label: '光针数', type: 'int', min: 0, max: 20, step: 1 },
    { key: 'pulse', label: '脉动强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.28 },
  init(c) {
    c.motes = risingEmbers(c.fork('motes'), Math.max(0, Math.round(c.p.motes)), {
      xMin: -0.5, xMax: 0.5, yMin: 0.3, yMax: 0.7, riseMin: 0.8, riseMax: 1.2,
      sizeMin: 0.008, sizeMax: 0.024, turns: [1],
    });
    c.dust = dustMotes(c.fork('dust'), 12, { xMin: -0.8, xMax: 0.8, yMin: -0.7, yMax: 0.7, sizeMin: 0.006, sizeMax: 0.014 });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 41 + 7);
    const pu = clamp(p.pulse, 0, 1);
    const beat = 1 + pu * 0.18 * Math.sin(t * TAU * 2);
    // 中央圣辉热核：呼吸脉动
    heatOrb(s, 0, 0.05, 0.24 * beat, 1.15, 0.55);
    s.emit(goldRamp(core), true, 0.9);
    s.glow(0, 0.05, 0.4 * beat, col, 0.14, 2);
    // 扩散治愈环：每个循环扩散 2 轮，端点淡入淡出
    const nr = Math.round(clamp(p.rings, 0, 4));
    for (let i = 0; i < nr; i++) {
      const u = (t * 2 + i / nr) % 1;
      shockRing(s, 0, 0.05, u, 0.1, 0.75, 0.03, mix(col, acc, 0.35), core, 0.55);
    }
    // 放射光针：缓慢整转
    radialSpikes(s, 0, 0.05, 0.3 * beat, Math.round(clamp(p.rays, 0, 20)), 0.05, 0.012, mix(col, core, 0.3), 0.4, t * TAU / 8, 0.25, fr);
    // 上升光点：带星芒
    eachRising(c.motes, t, (e, x, y, age, tw) => {
      const a = Math.sin(age * Math.PI) * e.b * tw;
      if (a <= 0.02) return;
      s.glow(x, y, e.size * 2.4, col, a * 0.5, 2);
      s.glint(x, y, e.size * 2.2, core, a * 0.65, age * 3);
    });
    // 环绕光尘
    eachDust(c.dust, t, (d, x, y, tw) => {
      const a = d.b * tw * 0.7;
      if (a <= 0.02) return;
      s.glow(x, y, d.size * 2, mix(col, acc, 0.4), a * 0.45, 2);
      s.glow(x, y, d.size * 0.8, core, a * 0.6, 2);
    });
  },
});

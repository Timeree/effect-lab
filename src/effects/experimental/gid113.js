import { defineEffect, TAU, clamp, mix } from '../../core/index.js';
import { petal, haloRing, heatOrb, iceRamp, dustMotes, eachDust, orbitMotes, eachOrbit } from '../_tools/index.js';

// GID-113 冰晶绽放：冰晶花瓣周期性绽放收合，冰环刻度、雪晶微粒与环绕冰屑，可无缝循环
export default defineEffect({
  id: 'exp.113',
  name: 'GID-113 冰晶绽放',
  category: 'experimental',
  desc: '冰晶花瓣周期性绽放与收合，冰环刻度、雪晶微粒与环绕冰屑，可无缝循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#7cd8ff', core: '#eafcff', accent: '#4d8fff', petals: 8, petalLen: 0.55, curve: 0.4, snow: 14, ring: 0.7 },
  schema: [
    { key: 'color', label: '冰晶色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '深层冰色', type: 'color' },
    { key: 'petals', label: '花瓣数', type: 'int', min: 4, max: 12, step: 1 },
    { key: 'petalLen', label: '花瓣长度', type: 'range', min: 0.3, max: 0.8, step: 0.01 },
    { key: 'curve', label: '花瓣弯曲', type: 'range', min: 0, max: 0.8, step: 0.01 },
    { key: 'snow', label: '雪晶数', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'ring', label: '冰环强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.28 },
  init(c) {
    c.snow = dustMotes(c.fork('snow'), Math.max(0, Math.round(c.p.snow)), {
      xMin: -0.85, xMax: 0.85, yMin: -0.85, yMax: 0.85,
      axMin: 0.01, axMax: 0.04, ayMin: 0.01, ayMax: 0.04, sizeMin: 0.006, sizeMax: 0.015,
    });
    c.orbit = orbitMotes(c.fork('orbit'), 5, { rMin: 0.5, rMax: 0.8, sizeMin: 0.008, sizeMax: 0.02 });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 7 + 1);
    // 绽放包络：一个循环内 收合 → 绽放 → 收合（整数周期 → 无缝）
    const u = 0.5 + 0.5 * Math.sin(t * TAU - Math.PI / 2);
    const env = Math.pow(Math.sin(u * Math.PI), 0.6);
    const L = clamp(p.petalLen, 0.3, 0.8) * (0.25 + 0.75 * u);
    const np = Math.round(clamp(p.petals, 4, 12));
    const rot = t * TAU / np; // 一个循环恰好转过一个对称周期
    const shim = 0.85 + 0.3 * noise.n3(np * 1.7, t * 8, 3.1); // 种子相关的冰光闪烁
    // 外层花瓣（顺时针缓转）
    for (let i = 0; i < np; i++) {
      petal(s, 0, 0, rot + (i / np) * TAU, L, 0.09, col, env * 0.8 * shim, clamp(p.curve, 0, 0.8), core);
    }
    // 内层花瓣（反向缓转、更短更细）
    for (let i = 0; i < np; i++) {
      petal(s, 0, 0, -rot + (i / np) * TAU + Math.PI / np, L * 0.62, 0.055, mix(col, acc, 0.5), env * 0.55, -clamp(p.curve, 0, 0.8) * 0.7, null);
    }
    // 中心热核：冰色带映射
    heatOrb(s, 0, 0, 0.16 + 0.1 * u, 1.1 * env, 0.6);
    s.emit(iceRamp(core), true, 0.95);
    // 冰环 + 刻度
    haloRing(s, 0, 0, 0.22 + 0.3 * u, 0.018, col, core, env * clamp(p.ring, 0, 1), Math.round(np / 2), -rot, 0.035);
    // 中心星芒
    s.glint(0, 0, 0.14 + 0.1 * u, core, env * (0.5 + 0.4 * fr.next()), fr.angle());
    // 雪晶微粒：漂浮明灭（不随绽放包络消失，保持画面生机）
    eachDust(c.snow, t, (d, x, y, tw) => {
      const a = d.b * tw * 0.8;
      if (a <= 0.02) return;
      s.glow(x, y, d.size * 2, col, a * 0.5, 2);
      s.glow(x, y, d.size * 0.8, core, a * 0.7, 2);
    });
    // 环绕冰屑
    eachOrbit(c.orbit, t, (m, x, y, ang, tw) => {
      const a = m.b * tw * 0.8;
      if (a <= 0.02) return;
      s.glow(x, y, m.size * 2.2, mix(col, acc, 0.4), a * 0.5, 2);
      s.glint(x, y, m.size * 2.4, core, a * 0.6, ang);
    });
  },
});

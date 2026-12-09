import { defineEffect, TAU, clamp, mix } from '../../core/index.js';
import { dustMotes, eachDust, risingEmbers, eachRising } from '../_tools/index.js';

// GID-130 流萤群舞：夜色草丛间漂浮的流萤，明灭呼吸、偶尔亮闪与缓缓上升的微光，可无缝循环
export default defineEffect({
  id: 'exp.130',
  name: 'GID-130 流萤群舞',
  category: 'experimental',
  desc: '夜色草丛间漂浮的流萤：明灭呼吸、偶尔亮闪与缓缓上升的微光，可无缝循环',
  loop: true,
  fps: 12,
  frames: 16,
  params: { color: '#d8ff8a', core: '#fff8c2', accent: '#8affc4', flies: 16, leaders: 3, glow: 0.85, grass: 9 },
  schema: [
    { key: 'color', label: '流萤色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '远萤色', type: 'color' },
    { key: 'flies', label: '流萤数', type: 'int', min: 4, max: 40, step: 1 },
    { key: 'leaders', label: '领舞亮萤', type: 'int', min: 0, max: 8, step: 1 },
    { key: 'glow', label: '萤光强度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'grass', label: '草叶数', type: 'int', min: 0, max: 20, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.3 },
  init(c) {
    const nf = Math.max(4, Math.round(c.p.flies));
    c.flies = dustMotes(c.fork('flies'), nf, {
      xMin: -0.85, xMax: 0.85, yMin: -0.55, yMax: 0.75,
      axMin: 0.03, axMax: 0.1, ayMin: 0.02, ayMax: 0.08,
      sizeMin: 0.012, sizeMax: 0.028, flMin: 1, flMax: 3,
    });
    c.leaders = dustMotes(c.fork('leaders'), Math.max(0, Math.round(c.p.leaders)), {
      xMin: -0.7, xMax: 0.7, yMin: -0.4, yMax: 0.6,
      axMin: 0.05, axMax: 0.14, ayMin: 0.03, ayMax: 0.1,
      sizeMin: 0.02, sizeMax: 0.034, flMin: 1, flMax: 2,
    });
    c.rise = risingEmbers(c.fork('rise'), 8, {
      xMin: -0.6, xMax: 0.6, yMin: 0.55, yMax: 0.75, riseMin: 0.5, riseMax: 0.9,
      sizeMin: 0.005, sizeMax: 0.012, turns: [1],
    });
    const g = c.fork('grass');
    c.grass = Array.from({ length: 20 }, () => ({
      x: g.range(-0.95, 0.95), y: g.range(0.62, 0.9), len: g.range(0.1, 0.22),
      lean: g.range(-0.3, 0.3), ph: g.range(0, TAU), wf: g.int(1, 2),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 7 + 3);
    const glow = clamp(p.glow, 0, 1);
    // 夜色草地：暗色地面带与摇曳草叶剪影
    s.rect(0, 0.85, 1.9, 0.3, '#0c1410', 0.9, false);
    const ng = Math.round(clamp(p.grass, 0, 20));
    for (let i = 0; i < ng; i++) {
      const q = c.grass[i];
      const sway = 0.03 * Math.sin(TAU * (q.wf * t) + q.ph);
      s.line(q.x, q.y, q.x + q.lean + sway, q.y - q.len, 0.014, '#132018', 0.9, false);
    }
    // 流萤：漂浮 + 呼吸明灭 + 偶尔亮闪
    eachDust(c.flies, t, (d, x, y, tw) => {
      const flick = fr.next();
      const a = glow * d.b * (0.3 + 0.7 * tw) * (0.7 + 0.5 * flick);
      if (a <= 0.02) return;
      s.glow(x, y, d.size * 3.2, col, a * 0.5, 2);
      s.glow(x, y, d.size * 1.1, core, a * 0.9, 2);
      if (tw > 0.85 && flick > 0.6) s.glint(x, y, d.size * 3.2, core, a * 0.7, d.phx * TAU);
    });
    // 领舞亮萤：更亮、带星芒与光环
    eachDust(c.leaders, t, (d, x, y, tw) => {
      const a = glow * d.b * (0.4 + 0.6 * tw);
      if (a <= 0.02) return;
      s.glow(x, y, d.size * 4, col, a * 0.55, 2);
      s.glow(x, y, d.size * 1.4, core, a * 1.0, 2);
      s.ring(x, y, d.size * 2.4, 0.007, mix(col, acc, 0.4), a * 0.4, 0.7);
      s.glint(x, y, d.size * 4, core, a * 0.8, d.phx * TAU + t * 0.6);
    });
    // 缓缓上升的微光
    eachRising(c.rise, t, (e, x, y, age, tw) => {
      const a = Math.sin(age * Math.PI) * e.b * tw * glow * 0.7;
      if (a <= 0.02) return;
      s.glow(x, y, e.size * 2, acc, a * 0.5, 2);
      s.glow(x, y, e.size * 0.8, core, a * 0.6, 2);
    });
  },
});

import { defineEffect, TAU, clamp, mix, smoothstep, hexCell, hash2 } from '../../core/index.js';
import { haloRing, radialSpikes, heatOrb, goldRamp, risingEmbers, eachRising, orbitMotes, eachOrbit } from '../_tools/index.js';

// GID-138 增益圣印：脚下浮现的增益法印，反向旋转的双环符文、六边圣纹、上升金粒与脉动圣辉
export default defineEffect({
  id: 'exp.138',
  name: 'GID-138 增益圣印',
  category: 'experimental',
  desc: '脚下浮现的增益法印：反向旋转双环符文、六边圣纹、上升金粒与脉动圣辉',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#ffd975', core: '#fffbe8', accent: '#8affc4', radius: 0.55, runes: 8, motes: 12, grid: 0.5 },
  schema: [
    { key: 'color', label: '圣印色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '祝福色', type: 'color' },
    { key: 'radius', label: '法印半径', type: 'range', min: 0.3, max: 0.8, step: 0.01 },
    { key: 'runes', label: '符文数', type: 'int', min: 3, max: 16, step: 1 },
    { key: 'motes', label: '上升金粒', type: 'int', min: 0, max: 30, step: 1 },
    { key: 'grid', label: '圣纹强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.28 },
  init(c) {
    c.motes = risingEmbers(c.fork('motes'), Math.max(0, Math.round(c.p.motes)), {
      xMin: -0.45, xMax: 0.45, yMin: -0.3, yMax: 0.35, riseMin: 0.5, riseMax: 0.9,
      sizeMin: 0.008, sizeMax: 0.02, turns: [1],
    });
    c.orbit = orbitMotes(c.fork('orbit'), 4, { rMin: 0.5, rMax: 0.75, sizeMin: 0.008, sizeMax: 0.018 });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 43 + 7);
    const R = clamp(p.radius, 0.3, 0.8);
    const nr = Math.round(clamp(p.runes, 3, 16));
    const beat = 0.9 + 0.1 * Math.sin(t * TAU * 2);
    // 地面圣辉：椭圆化的光晕（用多个 glow 沿横轴排布近似透视）
    for (let i = -2; i <= 2; i++) {
      s.glow(i * R * 0.3, 0.1 * R, R * 0.5, col, 0.06 * beat, 2);
    }
    // 内部六边圣纹：随时间闪烁的六边形网格
    const grid = clamp(p.grid, 0, 1);
    if (grid > 0.01) {
      const cell = {};
      s.eachIn(0, 0, R, (x, y, px, py) => {
        const d = Math.hypot(x, y / 0.42) / R; // 椭圆域
        if (d >= 1) return;
        hexCell(x * 1.6, (y / 0.42) * 1.6, 0.11, cell);
        const cb = hash2(cell.id, 23);
        const tw = 0.5 + 0.5 * Math.sin(TAU * (t + cb));
        const edge = smoothstep(0.78, 1, cell.edge);
        const v = grid * edge * tw * 0.3 * (1 - d * 0.5);
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], v);
      });
    }
    // 双环符文：外环整转 1 圈、内环反向 2 圈
    haloRing(s, 0, 0, R, 0.018, col, core, 0.7, nr, t * TAU, 0.04);
    haloRing(s, 0, 0, R * 0.72, 0.013, mix(col, acc, 0.4), core, 0.55, Math.max(3, nr - 2), -t * TAU * 2, 0.028);
    // 符文亮点
    for (let i = 0; i < nr; i++) {
      const a = t * TAU + (i / nr) * TAU;
      const x = Math.cos(a) * R * 0.86, y = Math.sin(a) * R * 0.42;
      const tw = 0.5 + 0.5 * Math.sin(TAU * (2 * t + i / nr));
      s.glint(x, y, 0.03, core, 0.3 + 0.4 * tw, a);
    }
    // 内环四个小型光针
    radialSpikes(s, 0, 0, R * 0.4, 4, 0.035, 0.01, mix(col, core, 0.3), 0.4 * beat, -t * TAU / 4, 0.2, fr);
    // 中央圣辉热核（椭圆压扁）
    heatOrb(s, 0, 0, R * 0.3, 0.9 * beat, 0.5);
    s.emit(goldRamp(core), true, 0.85);
    s.glow(0, 0, R * 0.5, col, 0.12 * beat, 2);
    // 上升金粒
    eachRising(c.motes, t, (e, x, y, age, tw) => {
      const a = Math.sin(age * Math.PI) * e.b * tw;
      if (a <= 0.02) return;
      s.glow(x, y, e.size * 2.2, col, a * 0.5, 2);
      s.glint(x, y, e.size * 2, core, a * 0.55, age * 3);
    });
    // 环绕光点
    eachOrbit(c.orbit, t, (m, x, y, ang, tw) => {
      const yy = y * 0.42 + 0.05; // 压到椭圆轨道上
      const a = m.b * tw * 0.7;
      if (a <= 0.02) return;
      s.glow(x, yy, m.size * 2, mix(col, acc, 0.4), a * 0.5, 2);
      s.glint(x, yy, m.size * 2.2, core, a * 0.55, ang);
    });
  },
});

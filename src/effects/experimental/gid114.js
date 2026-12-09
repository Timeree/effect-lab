import { defineEffect, TAU, clamp, mix, scale } from '../../core/index.js';
import { nebulaHeat, poisonRamp, risingEmbers, eachRising, dustMotes, eachDust } from '../_tools/index.js';

// GID-114 毒雾翻涌：沼泽毒雾云絮翻涌、毒泡上浮破裂、孢子尘埃漂浮，可无缝循环
export default defineEffect({
  id: 'exp.114',
  name: 'GID-114 毒雾翻涌',
  category: 'experimental',
  desc: '沼泽毒雾：云絮翻涌、毒泡上浮破裂与孢子尘埃漂浮，可无缝循环',
  loop: true,
  fps: 12,
  frames: 16,
  params: { color: '#7ad81e', core: '#eaffb0', fog: '#1d3a12', bubbles: 10, spores: 16, haze: 0.7 },
  schema: [
    { key: 'color', label: '毒雾色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'fog', label: '沉雾色', type: 'color' },
    { key: 'bubbles', label: '毒泡数', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'spores', label: '孢子数', type: 'int', min: 0, max: 36, step: 1 },
    { key: 'haze', label: '雾气浓度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.6, bloom: 0.22 },
  init(c) {
    c.bubbles = risingEmbers(c.fork('bubbles'), Math.max(0, Math.round(c.p.bubbles)), {
      xMin: -0.7, xMax: 0.7, yMin: 0.55, yMax: 0.85,
      riseMin: 0.9, riseMax: 1.3, swayMin: 0.04, swayMax: 0.12,
      sizeMin: 0.024, sizeMax: 0.05, turns: [1],
    });
    c.spores = dustMotes(c.fork('spores'), Math.max(0, Math.round(c.p.spores)), {
      xMin: -0.85, xMax: 0.85, yMin: -0.7, yMax: 0.8, sizeMin: 0.006, sizeMax: 0.016,
    });
    const br = c.fork('banks');
    c.banks = Array.from({ length: 7 }, () => ({
      x: br.range(-0.8, 0.8), y: br.range(0.45, 0.8), size: br.range(0.2, 0.38), seed: br.range(0, 30), wx: br.int(1, 2), ph: br.range(0, TAU),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), fog = c.color('fog');
    // 毒雾云絮：移动域扭曲 + 毒色带
    nebulaHeat(s, noise, t, { freq: 2.1, warp: 0.34, P: 2, cover: 0.46, contrast: 1.45, gain: clamp(p.haze, 0, 1), oct: 4 });
    s.emit(poisonRamp(core), true, 0.85);
    // 底部沉雾：缓慢漂移的暗色烟团（覆盖混合，压出层次）
    for (const q of c.banks) {
      const x = q.x + 0.04 * Math.sin(TAU * (q.wx * t + q.ph));
      s.puff(x, q.y, q.size, fog, 0.32, 0.5, q.seed + t * 2, 0.5);
      s.puff(x, q.y, q.size * 0.6, scale(col, 0.55), 0.1, 0.5, q.seed + 5 + t * 2, 0.5);
    }
    // 毒泡：上浮、胀大、在顶端破裂
    eachRising(c.bubbles, t, (e, x, y, age, tw) => {
      const env = Math.sin(age * Math.PI);
      const rr = e.size * (0.4 + age * 0.9);
      s.ring(x, y, rr, 0.012, mix(col, core, 0.4), env * 0.5 * (0.6 + 0.4 * tw), 0.7);
      s.glow(x, y, rr * 0.8, col, env * 0.22, 2);
      if (age > 0.88) {
        const pop = (age - 0.88) / 0.12;
        s.glint(x, y, rr * (1.5 + pop), core, pop * 0.7, age * 6);
      }
    });
    // 孢子尘埃：漂浮的发光孢子
    eachDust(c.spores, t, (d, x, y, tw) => {
      const a = d.b * tw * 0.8;
      if (a <= 0.02) return;
      s.glow(x, y, d.size * 2.4, col, a * 0.5, 2);
      s.glow(x, y, d.size, core, a * 0.8, 2);
    });
  },
});

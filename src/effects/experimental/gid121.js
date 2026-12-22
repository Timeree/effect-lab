import { defineEffect, TAU, clamp, mix } from '../../core/index.js';
import { fountain, eachFountain, heatOrb, fireRamp } from '../_tools/index.js';

// GID-121 火花喷泉：周期性喷发的火花液滴抛物线落下，池面热辉与落点涟光，可无缝循环
export default defineEffect({
  id: 'exp.121',
  name: 'GID-121 火花喷泉',
  category: 'experimental',
  desc: '周期性喷发的火花液滴沿抛物线落下，池面热辉与落点涟光，可无缝循环',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#ff8a2a', core: '#fff4c2', drops: 30, burst: 1.3, spread: 0.32, pool: 0.7 },
  schema: [
    { key: 'color', label: '火花色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'drops', label: '液滴数', type: 'int', min: 4, max: 48, step: 1 },
    { key: 'burst', label: '喷发高度', type: 'range', min: 0.4, max: 1.8, step: 0.01 },
    { key: 'spread', label: '喷发散布', type: 'range', min: 0.1, max: 0.9, step: 0.01 },
    { key: 'pool', label: '池面辉光', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.drops = fountain(c.fork('drops'), Math.max(4, Math.round(c.p.drops)), {
      dir: -Math.PI / 2, spread: clamp(c.p.spread, 0.1, 0.9), speed: clamp(c.p.burst, 0.4, 1.8),
      x: 0, y: 0.42, g: 0.95, sizeMin: 0.008, sizeMax: 0.024,
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame * 19 + 5);
    const pool = clamp(p.pool, 0, 1);
    // 池面热辉：呼吸 + 逐帧闪动
    const beat = 0.85 + 0.15 * Math.sin(t * TAU * 2);
    heatOrb(s, 0, 0.46, 0.24, (0.8 + 0.3 * fr.next()) * beat * pool, 0.5);
    s.emit(fireRamp(core), true, 0.9);
    s.clearHeat();
    s.glow(0, 0.46, 0.3, col, 0.14 * pool * beat, 2);
    // 喷发液滴：抛物线 + 端点包络（循环无缝），热度随液滴写入
    eachFountain(c.drops, t, (d, x, y, u, env) => {
      if (env <= 0.02) return;
      const a = env * d.b;
      s.heatGlow(x, y, d.size * 2.6, a * 0.85, 2);
      s.glow(x, y, d.size * 1.6, mix(col, core, 0.4), a * 0.4, 2);
    });
    s.emit(fireRamp(core), true, 0.85);
    // 液滴亮芯与落点涟光
    eachFountain(c.drops, t, (d, x, y, u, env) => {
      if (env <= 0.02) return;
      s.glow(x, y, d.size * 0.8, core, env * d.b * 0.9, 2);
      if (u > 0.82) {
        const rip = (u - 0.82) / 0.18;
        s.ring(x, 0.46, 0.01 + rip * 0.05, 0.008, col, rip * 0.4 * pool, 0.7);
      }
    });
  },
});

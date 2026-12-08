import { defineEffect, TAU, clamp, ease, smoothstep } from '../../core/index.js';

// 轨道炮口：沿炮管方向扩张的环、螺旋能量与长亮束
export default defineEffect({
  id: 'muzzle.rail',
  name: '轨道炮口',
  category: 'muzzle',
  desc: '轨道炮口：能量环沿炮管方向依次扩张，伴随螺旋能量与长亮束',
  fps: 20,
  frames: 12,
  params: { color: '#5cf2c8', core: '#ffffff', rings: 3, length: 1.1 },
  schema: [
    { key: 'color', label: '能量色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'rings', label: '环数', type: 'int', min: 1, max: 4, step: 1 },
    { key: 'length', label: '光束长度', type: 'range', min: 0.5, max: 1.3, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口：画面中心偏左，随方向旋转
    const beam = (0.3 + 0.7 * smoothstep(0.04, 0.16, t)) * (1 - smoothstep(0.45, 0.88, t)); // 光束包络
    const L = p.length, W = 0.075;
    if (beam > 0.05) {
      // 螺旋能量（两股缠绕）+ 长亮束
      s.each((x, y, px, py) => {
        const rx = x - ox, ry = y - oy;
        const al = rx * cd + ry * sd, u = al / L;
        if (al < -0.04 || u > 1) return;
        const ac = -rx * sd + ry * cd;
        const amp = 0.13 * Math.min(1, Math.max(0, u) * 2.5) * (1 - 0.5 * u);
        const ph = al * 16 - t * TAU * 4;
        const q1 = (ac - Math.sin(ph) * amp) / 0.04, q2 = (ac + Math.sin(ph) * amp) / 0.04;
        const front = Math.cos(ph) > 0 ? 1 : 0.5; // 朝前的一股更亮
        const hel = Math.max(Math.exp(-q1 * q1) * front, Math.exp(-q2 * q2) * (1.5 - front));
        const q = ac / W;
        const body = Math.exp(-q * q) * 0.75 + Math.exp(-q * q * 5) * 0.9;
        const env = beam * (1 - smoothstep(0.75, 1, u));
        const v = Math.max(hel * 0.8, body * 0.85) * env;
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
        const h = Math.max(hel * hel * 0.5 * front, Math.exp(-q * q * 5)) * env;
        if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
      });
    }
    // 能量环：依次从炮口出发，沿炮管方向前进并扩张
    for (let i = 0; i < p.rings; i++) {
      const age = clamp((t - 0.08 - i * 0.13) / 0.55);
      if (age <= 0 || age >= 1) continue;
      const d = 0.06 + 0.4 * ease.outQuad(age), R = 0.06 + 0.26 * ease.outCubic(age);
      const a = (1 - age) * (1 - age) * smoothstep(0, 0.12, age);
      s.ring(ox + cd * d, oy + sd * d, R, 0.055, col, a * 0.8, 0.7);
      s.ring(ox + cd * d, oy + sd * d, R, 0.03, core, a, 0.7);
    }
    // 炮口闪光
    const flash = (0.45 + 0.55 * smoothstep(0, 0.1, t)) * (1 - smoothstep(0.1, 0.6, t));
    if (flash > 0.03) {
      s.glow(ox, oy, 0.3, col, 0.8 * flash, 2);
      s.glow(ox, oy, 0.13, core, 1.1 * flash, 2);
      s.glint(ox, oy, 0.4 * flash, core, flash, dir);
    }
  },
});

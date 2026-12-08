import { defineEffect, TAU, ease, smoothstep, pulse, energyRamp } from '../../core/index.js';

const SMOKE = [0.72, 0.72, 0.78];

// 枪口火焰：亮芯 + 向前的火舌 + 侧向分叉，闪烁后留下一缕烟
export default defineEffect({
  id: 'muzzle.gun',
  name: '枪口火焰',
  category: 'muzzle',
  desc: '经典枪口火焰：亮芯、向前的火舌与侧向分叉，闪烁后留下一缕烟',
  fps: 20,
  frames: 7,
  params: { color: '#ff8a2a', core: '#fff4c8', prongs: 2, length: 0.95, width: 0.19, smoke: 0.6, style: 'classic' },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['classic', '经典'], ['star', '星形'], ['cone', '锥形']] },
    { key: 'prongs', label: '分叉数', type: 'int', min: 0, max: 4, step: 1 },
    { key: 'length', label: '火舌长度', type: 'range', min: 0.3, max: 1.2, step: 0.01 },
    { key: 'width', label: '火舌宽度', type: 'range', min: 0.06, max: 0.35, step: 0.01 },
    { key: 'smoke', label: '硝烟', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.25 },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口：画面中心偏左，并随方向绕画面中心旋转
    const fr = c.rngAt(c.frame); // 每帧重新随机 → 闪烁
    const fire = 1 - smoothstep(0.05, 0.7, t); // 火焰包络
    const L = p.length * (0.5 + 0.5 * fire) * (0.85 + 0.3 * fr.next());
    const W = p.width * (0.65 + 0.35 * fire);
    const tongues = []; // 火舌：[cos, sin, 长度, 宽度]
    if (p.style === 'star') {
      const m = Math.max(4, p.prongs * 2);
      for (let i = 0; i < m; i++) {
        const a = dir + (i / m) * TAU, long = i % 2 === 0;
        // 朝后的芒要短一些，避免伸出画面
        const back = 1 - 0.6 * Math.max(0, -Math.cos(a - dir));
        tongues.push([Math.cos(a), Math.sin(a), L * back * (long ? 0.85 : 0.5) * (0.8 + 0.4 * fr.next()), W * (long ? 0.8 : 0.55)]);
      }
    } else {
      tongues.push([cd, sd, L, W]);
      for (let i = 0; i < p.prongs; i++) {
        const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
        const a = dir + side * (0.62 + 0.22 * k) * (0.85 + 0.3 * fr.next());
        tongues.push([Math.cos(a), Math.sin(a), L * (0.72 - 0.14 * k) * (0.8 + 0.4 * fr.next()), W * 0.7]);
      }
    }
    const cone = p.style === 'cone';
    s.each((x, y, px, py) => {
      const rx = x - ox, ry = y - oy;
      let v = 0;
      if (cone) {
        // 向前张开的扇形，远端被噪声打毛
        const al = rx * cd + ry * sd, ac = -rx * sd + ry * cd;
        const u = al / (L * (0.6 + 0.7 * noise.n2(al * 7 + 3, ac * 7 + 9)));
        if (u > 0 && u < 1) {
          const e = Math.abs(ac) / (W * 2.4 * (0.25 + 0.75 * u));
          if (e < 1) v = (1 - e * e) * (1 - u * u);
        }
      } else {
        for (let i = 0; i < tongues.length; i++) {
          const tg = tongues[i], al = rx * tg[0] + ry * tg[1];
          if (al < 0 || al >= tg[2]) continue;
          const u = al / tg[2];
          const q = Math.abs(-rx * tg[1] + ry * tg[0]) / (tg[3] * Math.pow(1 - u, 0.7) + 1e-4);
          if (q < 1) v = Math.max(v, (1 - q * q) * (1 - 0.45 * u));
        }
      }
      v *= fire * (0.7 + 0.6 * noise.n2(rx * 8 + 5, ry * 8 + 9));
      if (v > 0.02) s.heatPx(px, py, v * 1.8);
    });
    if (fire > 0.04) {
      s.heatGlow(ox, oy, W * 1.7 * (0.4 + 0.6 * fire), 1.5 * fire, 1); // 炮口亮芯
      s.emit(energyRamp(col, core));
      s.glow(ox + cd * 0.1, oy + sd * 0.1, 0.45 * (0.5 + 0.5 * fire), col, 0.4 * fire, 2); // 照亮周围
    }
    const sm = p.smoke * pulse(t, 0.15, 0.42, 0.62, 0.98);
    if (sm > 0.01) {
      const d = 0.14 + 0.4 * ease.outQuad(t);
      s.puff(ox + cd * d, oy + sd * d, 0.09 + 0.1 * t, SMOKE, sm * 0.7, 0.45, 2.3, 0.4);
      s.puff(ox + cd * d * 0.45, oy + sd * d * 0.45, 0.07 + 0.05 * t, SMOKE, sm * 0.45, 0.45, 5.1, 0.4);
    }
  },
});

import { defineEffect, TAU, clamp, smoothstep, fract, spawn, energyRamp } from '../../core/index.js';

// GID-053 水柱喷涌：从地面泉眼向上升起的旋转水柱，伴随四散回落的水珠与扩散涟漪
export default defineEffect({
  id: 'exp.053',
  name: 'GID-053 水柱喷涌',
  category: 'experimental',
  desc: '泉眼上涌的旋转水柱：流动的水纹、四散回落的水珠和地面涟漪循环不息',
  loop: true,
  fps: 16,
  frames: 18,
  params: { color: '#58cfff', core: '#eaffff', height: 1.55, width: 0.2, drops: 18 },
  schema: [
    { key: 'color', label: '水色', type: 'color' },
    { key: 'core', label: '水花高光', type: 'color' },
    { key: 'height', label: '水柱高度', type: 'range', min: 1.1, max: 1.9, step: 0.01 },
    { key: 'width', label: '水柱粗细', type: 'range', min: 0.08, max: 0.34, step: 0.01 },
    { key: 'drops', label: '水珠数', type: 'range', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.28 },
  init(c) {
    c.drops = spawn(c.fork('drops'), Math.max(0, Math.round(c.p.drops)), (r) => ({
      phase: r.range(0, 1),
      ang: r.range(-1, 1),
      h: r.range(0.55, 1),
      size: r.range(0.022, 0.05),
      wob: r.range(0, TAU),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const baseY = 0.84;
    const pulse = 0.9 + 0.1 * Math.sin(t * TAU * 2); // 整数周期 → 无缝
    const H = clamp(p.height, 0.8, 1.95) * (0.96 + 0.04 * Math.sin(t * TAU));
    const W = clamp(p.width, 0.05, 0.36) * (0.82 + 0.18 * pulse);

    // 地面泉眼与湿润的光晕
    s.disc(0, baseY + 0.02, W * 2.8, col, 0.22 * pulse, 0.9, true);
    s.ring(0, baseY + 0.02, W * 1.5, 0.035, core, 0.4 * pulse, 0.8, true);

    // 水柱主体：越往上越张开，内部用可平铺噪声做出向上流动的水纹
    s.eachIn(0, 0, H * 0.62 + 0.2, (x, y, px, py) => {
      const yy = baseY - y;
      if (yy < -0.02 || yy > H) return;
      const h = clamp(yy / H);
      const sway = 0.035 * Math.sin(h * 3.4 + t * TAU) * Math.sin(Math.PI * h);
      const R = W * (0.34 + 1.06 * Math.pow(h, 0.72));
      if (R <= 0.001) return;
      const dx = Math.abs(x - sway) / R;
      if (dx > 1.12) return;
      const n = noise.pfbm2(x * 6 + 3, yy * 4 - t * 4, 4, 3);
      const n2 = noise.pfbm2(x * 13 + 11, yy * 9 - t * 8, 8, 2);
      const streak = 0.5 + 0.5 * Math.sin((x - sway) / R * 7 + h * 10 - t * TAU * 2);
      let v = (1 - Math.min(1, dx * dx)) * (0.32 + 0.8 * n) * (0.55 + 0.45 * n2) * (0.62 + 0.38 * streak);
      v *= (1 - smoothstep(0.78, 1, h)) * (0.5 + 0.5 * smoothstep(0, 0.09, h));
      if (v > 0.012) s.heatPx(px, py, v * 1.25);
    });
    s.emit(energyRamp(col, core, 0.16), false, 0.9);

    // 地面涟漪：两轮向外扩散后消失
    for (let k = 0; k < 3; k++) {
      const ph = fract(t * 2 + k / 3);
      const rr = 0.09 + 0.64 * ph;
      const a = Math.sin(Math.PI * ph) * 0.52;
      if (a <= 0.01) continue;
      s.ring(0, baseY + 0.02, rr, 0.028 * (1 - ph) + 0.008, col, a, 0.8, true);
      s.ring(0, baseY + 0.02, rr * 0.93, 0.012, core, a * 0.7, 0.7, true);
    }

    // 水珠：沿抛物线向上飞散再落回泉眼，首尾都收成零透明度
    for (const d of c.drops) {
      const ph = fract(t + d.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.012) continue;
      const a = Math.pow(env, 0.55) * 0.92;
      const y = baseY - H * d.h * env;
      const x = d.ang * 0.55 * Math.pow(env, 1.3) + 0.03 * Math.sin(Math.PI * ph * 2 + d.wob) * env;
      const ph2 = Math.max(0, ph - 0.035);
      const env2 = Math.sin(Math.PI * ph2);
      const y2 = baseY - H * d.h * env2;
      const x2 = d.ang * 0.55 * Math.pow(env2, 1.3) + 0.03 * Math.sin(Math.PI * ph2 * 2 + d.wob) * env2;
      s.line(x, y, x2, y2, d.size * (0.55 + 0.45 * env), col, a * 0.9, true, 0.7, 0.6);
      s.disc(x, y, d.size * 0.9, core, a * 0.85, 0.5, true);
    }

    // 柱顶的细碎水雾
    const topY = baseY - H * 0.94;
    s.glow(0, topY, W * 1.6, col, 0.14 + 0.08 * Math.sin(t * TAU * 2), 1.7);
  },
});

import { defineEffect, TAU, clamp, smoothstep, fract, spawn, ramp, mix, scale } from '../../core/index.js';

// GID-060 熔岩涌动：流动的熔岩池上浮着龟裂的黑色硬壳，裂缝透出热光并周期性喷溅
export default defineEffect({
  id: 'exp.060',
  name: 'GID-060 熔岩涌动',
  category: 'experimental',
  desc: '熔岩池在硬壳下翻涌，龟裂纹透出亮橙光，气泡鼓胀破裂并向上溅出岩浆',
  loop: true,
  fps: 15,
  frames: 20,
  params: { color: '#ff5c1e', core: '#ffe08a', crust: '#241512', radius: 0.78, vents: 6, crustAmount: 0.68 },
  schema: [
    { key: 'color', label: '熔岩色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'crust', label: '龟裂壳色', type: 'color' },
    { key: 'radius', label: '熔岩池大小', type: 'range', min: 0.5, max: 0.95, step: 0.01 },
    { key: 'vents', label: '喷口数', type: 'int', min: 2, max: 12, step: 1 },
    { key: 'crustAmount', label: '硬壳量', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.28 },
  init(c) {
    const r = c.fork('lava');
    const R = clamp(c.p.radius, 0.4, 1);
    const n = clamp(Math.round(c.p.vents), 2, 12);
    c.vents = spawn(r, n, (rg) => {
      const a = rg.angle(), d = rg.range(0.08, 0.78);
      return {
        x: Math.cos(a) * d * R * 0.95,
        y: 0.06 + Math.sin(a) * d * R * 0.62,
        phase: rg.range(0, 1),
        size: rg.range(0.045, 0.1),
      };
    });
    c.spurts = spawn(c.fork('spurts'), n * 3, (rg, i) => {
      const v = c.vents[i % n];
      return {
        x: v.x + rg.range(-0.05, 0.05),
        y: v.y,
        phase: rg.range(0, 1),
        vx: rg.range(-0.12, 0.12),
        h: rg.range(0.16, 0.4),
        size: rg.range(0.012, 0.024),
      };
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), crust = c.color('crust');
    const R = clamp(p.radius, 0.4, 1);
    const cy = 0.08;
    const amount = clamp(p.crustAmount, 0, 1);

    // 池边冷却的暗色岩壳
    s.disc(0, cy + 0.03, R * 1.28, crust, 0.3, 1, false);

    // 熔岩主体：椭圆池内流动的可平铺噪声场
    s.eachIn(0, cy, R * 1.16, (x, y, px, py) => {
      const d = Math.hypot(x / (R * 1.1), (y - cy) / (R * 0.68));
      if (d >= 1.14) return;
      const warp = noise.pfbm2(x * 2.2 + 7, y * 2.2 - t * 3, 3, 3);
      const edge = 1 - smoothstep(0.82, 1.04, d / (0.88 + 0.2 * warp));
      if (edge <= 0) return;
      const flow = noise.pfbm2(x * 5 + 1, y * 4 - t * 6, 6, 3);
      const fine = noise.pfbm2(x * 9 + 4, y * 7 - t * 9, 9, 2);
      const surge = 0.55 + 0.45 * Math.sin(t * TAU * 2 + d * 4 + warp * 3);
      const h = edge * (0.3 + 0.9 * flow) * (0.65 + 0.35 * fine) * (0.62 + 0.45 * surge);
      if (h > 0.012) s.heatPx(px, py, h * 1.1);
    });
    const lavaRamp = ramp([
      [0, scale(col, 0.12), 0],
      [0.18, scale(col, 0.55), 0.62],
      [0.42, col, 1],
      [0.72, mix(col, core, 0.5), 1],
      [1, core, 1],
    ]);
    s.emit(lavaRamp, false, 1);

    // 硬壳与裂缝：Worley 细胞边界形成龟裂纹，裂缝里补一层热光
    if (amount > 0.01) {
      const crackCol = mix(col, core, 0.55);
      s.eachIn(0, cy, R * 1.16, (x, y, px, py) => {
        const d = Math.hypot(x / (R * 1.1), (y - cy) / (R * 0.68));
        if (d >= 1.12) return;
        const warp = noise.pfbm2(x * 2.2 + 7, y * 2.2 - t * 3, 3, 2);
        const edge = 1 - smoothstep(0.82, 1.04, d / (0.88 + 0.2 * warp));
        if (edge <= 0.03) return;
        // 让硬壳随熔岩缓慢漂移，但一个循环后回到原位
        const wx = x * 3.1 + Math.cos(t * TAU) * 0.4 + 2;
        const wy = y * 3.1 + Math.sin(t * TAU) * 0.4 + 5;
        const w = noise.worley(wx, wy, 0);
        const crack = 1 - smoothstep(0.018, 0.11, w[1] - w[0]);
        const plate = clamp((edge - 0.12) / 0.7);
        const alpha = amount * plate * (1 - crack) * 0.94;
        if (alpha > 0.012) s.overPx(px, py, crust[0], crust[1], crust[2], alpha);
        if (crack > 0.08) {
          const pulse = 0.5 + 0.5 * Math.sin(t * TAU * 2 + w[0] * 20 + w[1] * 13);
          const glow = Math.min(1, crack * crack * (0.4 + 0.6 * pulse) * plate * (0.5 + amount * 0.6));
          if (glow > 0.012) s.addPx(px, py, crackCol[0], crackCol[1], crackCol[2], glow * 0.75);
        }
      });
    }

    // 气泡：从硬壳缝隙里鼓胀、发亮，最后破裂
    for (const v of c.vents) {
      const ph = fract(t * 2 + v.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.02) continue;
      const rr = v.size * (0.35 + 0.65 * env);
      s.glow(v.x, v.y, rr * 2.3, mix(col, core, 0.45), env * 0.4, 1.7);
      s.disc(v.x, v.y, rr, mix(col, core, 0.3), env * 0.65, 0.45, true);
      s.ring(v.x, v.y, rr * 1.05, 0.012, core, env * 0.55, 0.8, true);
    }

    // 向上溅起的岩浆滴
    for (const sp of c.spurts) {
      const ph = fract(t + sp.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.02) continue;
      const x = sp.x + sp.vx * env;
      const y = sp.y - sp.h * env;
      const ph2 = Math.max(0, ph - 0.04);
      const env2 = Math.sin(Math.PI * ph2);
      const x2 = sp.x + sp.vx * env2;
      const y2 = sp.y - sp.h * env2;
      const a = Math.pow(env, 0.55) * 0.86;
      s.line(x, y, x2, y2, sp.size * (0.6 + 0.4 * env), mix(col, core, 0.55), a, true, 0.85, 0.6);
      s.disc(x, y, sp.size * 0.8, core, a * 0.8, 0.5, true);
    }

    // 池面整体的热辉光
    s.glow(0, cy, R * 1.05, mix(col, core, 0.35), 0.12, 1.6);
  },
});

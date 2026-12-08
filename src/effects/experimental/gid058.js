import { defineEffect, TAU, clamp, fract, spawn, ramp, mix, scale } from '../../core/index.js';

// GID-058 毒雾扩散：绿色瘴气翻涌扩散，气泡与孢子缓缓上浮
export default defineEffect({
  id: 'exp.058',
  name: 'GID-058 毒雾扩散',
  category: 'experimental',
  desc: '一团不断翻涌的绿色毒雾，浓淡随噪声起伏，气泡和发光孢子从雾中升起',
  loop: true,
  fps: 14,
  frames: 18,
  params: { color: '#67dc55', core: '#d9ffb3', murk: '#173a1e', puffs: 14, bubbles: 14, radius: 0.72 },
  schema: [
    { key: 'color', label: '毒雾色', type: 'color' },
    { key: 'core', label: '气泡高光', type: 'color' },
    { key: 'murk', label: '浓雾色', type: 'color' },
    { key: 'puffs', label: '雾团数', type: 'int', min: 6, max: 22, step: 1 },
    { key: 'bubbles', label: '气泡数', type: 'range', min: 0, max: 26, step: 1 },
    { key: 'radius', label: '扩散范围', type: 'range', min: 0.45, max: 0.95, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.22 },
  init(c) {
    const r = c.fork('miasma');
    c.puffs = spawn(r, clamp(Math.round(c.p.puffs), 4, 24), (rg) => ({
      a: rg.angle(),
      d: rg.range(0.05, 0.9),
      size: rg.range(0.15, 0.32),
      phase: rg.range(0, TAU),
      speed: rg.int(1, 2),
      seed: rg.range(0, 40),
      drift: rg.range(0.02, 0.1),
    }));
    c.bubbles = spawn(c.fork('bubbles'), Math.max(0, Math.round(c.p.bubbles)), (rg) => ({
      phase: rg.range(0, 1),
      x: rg.range(-0.82, 0.82),
      size: rg.range(0.022, 0.055),
      wob: rg.range(0, TAU),
      speed: rg.int(2, 4),
      drift: rg.range(-0.05, 0.05),
    }));
    c.spores = spawn(c.fork('spores'), 18, (rg) => ({
      phase: rg.range(0, 1),
      x: rg.range(-0.85, 0.85),
      y: rg.range(-0.55, 0.7),
      wob: rg.range(0, TAU),
      size: rg.range(0.008, 0.02),
    }));
    // 从雾团边缘垂落的毒液滴
    c.drips = spawn(c.fork('drips'), 12, (rg) => ({
      phase: rg.range(0, 1), a: rg.angle(), d: rg.range(0.45, 0.95),
      size: rg.range(0.012, 0.026), speed: rg.int(1, 2),
    }));
    // 贴着雾体边缘向上飘的细长瘴气须
    c.tendrils = [];
    const rt = c.fork('tendrils');
    for (let i = 0; i < 6; i++) {
      c.tendrils.push({
        a: rt.angle(), d: rt.range(0.5, 1.0), h: rt.range(0.28, 0.55),
        phase: rt.range(0, TAU), size: rt.range(0.05, 0.1), wob: rt.range(0.02, 0.06),
      });
    }
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), murk = c.color('murk');
    const R = clamp(p.radius, 0.4, 1);

    // 地面残留的毒液
    s.disc(0, 0.84, R * 1.2, murk, 0.14, 1, false);

    // 大范围瘴气场：噪声缓流 + 起伏的雾缘
    s.eachIn(0, 0, R + 0.3, (x, y, px, py) => {
      const ang = Math.atan2(y, x);
      const lobe = 0.82 + 0.3 * noise.fbm2(
        Math.cos(ang) * 2.6 + Math.cos(t * TAU) * 0.35 + 5,
        Math.sin(ang) * 2.6 + Math.sin(t * TAU) * 0.35 - 3,
        2,
      );
      const d = Math.hypot(x, y) / (R * 1.08 * lobe);
      if (d >= 1.08) return;
      const n = noise.fbm2(x * 3 + Math.cos(t * TAU) * 0.8 + 3, y * 3 + Math.sin(t * TAU) * 0.8 - 2, 3);
      const n2 = noise.pfbm2(x * 5 + 2, y * 5 - t * 4, 4, 2);
      const base = Math.pow(Math.max(0, 1 - d), 1.35) * (0.3 + 1.0 * n) * (0.65 + 0.55 * n2);
      if (base > 0.014) s.heatPx(px, py, base * 1.3);
    });
    const fogRamp = ramp([
      [0, scale(murk, 0.35), 0],
      [0.18, mix(murk, col, 0.55), 0.34],
      [0.45, col, 0.55],
      [0.72, mix(col, core, 0.45), 0.72],
      [1, core, 0.86],
    ]);
    s.emit(fogRamp, false, 0.95);

    // 翻涌的雾团：位置与大小都用整数周期的正弦缓慢呼吸
    for (const pf of c.puffs) {
      const ang = pf.a + 0.16 * Math.sin(t * TAU + pf.phase);
      const rr = R * pf.d * (0.9 + 0.1 * Math.sin(t * TAU * pf.speed + pf.phase));
      const x = Math.cos(ang) * rr;
      const y = Math.sin(ang) * rr * 0.9 - 0.04;
      const sz = pf.size * (0.9 + 0.18 * Math.sin(t * TAU * 2 + pf.phase));
      const a = 0.3 + 0.12 * Math.sin(t * TAU + pf.phase + 1);
      s.puff(x, y, sz, murk, a * 0.72, 0.62, pf.seed, 0.45);
      s.puff(x + 0.04 * Math.cos(pf.phase), y - 0.035, sz * 0.7, mix(murk, col, 0.55), a * 0.36, 0.55, pf.seed + 5, 0.5);
    }

    // 边缘向上飘的瘴气须：几段柔团连成波浪，增加雾体的有机轮廓
    for (const tn of c.tendrils) {
      const bx = Math.cos(tn.a) * R * tn.d;
      const by = Math.sin(tn.a) * R * tn.d * 0.8 - 0.04;
      const sway = 0.04 * Math.sin(t * TAU + tn.phase);
      for (let k = 0; k < 4; k++) {
        const q = (k + 1) / 4;
        const x = bx + sway * q + tn.wob * Math.sin(t * TAU * 2 + tn.phase + q * 3);
        const y = by - tn.h * q;
        const a = (1 - q) * 0.11 * (0.6 + 0.4 * Math.sin(t * TAU + tn.phase));
        if (a <= 0.008) continue;
        s.puff(x, y, tn.size * (0.55 + 0.5 * q), mix(murk, col, 0.35 + q * 0.4), a, 0.7,
          tn.phase * 5 + k * 2.7, 0.5, true);
      }
    }

    // 地面毒液池：缓慢起伏的液面与向外扩张的黏稠波纹
    const poolR = R * (0.85 + 0.04 * Math.sin(t * TAU));
    for (let k = 0; k < 2; k++) {
      const ph = fract(t + k * 0.5);
      const rr = poolR * (0.28 + 0.72 * ph);
      const a = Math.sin(Math.PI * ph) * 0.16;
      s.ring(0, 0.84, rr, 0.016, mix(col, core, 0.25), a, 0.9, true);
    }

    // 上升的毒气泡：透明外壳 + 一点偏心高光
    for (const b of c.bubbles) {
      const ph = fract(t + b.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.02) continue;
      const x = b.x + b.drift * ph + 0.04 * Math.sin(TAU * ph * 2 + b.wob) * env;
      const y = 0.8 - 1.55 * ph;
      const rr = b.size * (0.55 + 0.75 * env) * (0.86 + 0.14 * Math.sin(TAU * ph * 3 + b.wob));
      const a = Math.pow(env, 0.5) * 0.92;
      s.disc(x, y, rr, murk, a * 0.62, 0.35, false);
      s.ring(x, y, rr, 0.019, core, a, 0.7, true);
      s.ring(x, y, rr * 0.78, 0.009, col, a * 0.8, 0.7, true);
      s.disc(x - rr * 0.3, y - rr * 0.3, rr * 0.22, core, a * 0.9, 0.5, true);
    }

    // 从雾缘垂下的毒液滴：拉出细丝后坠下
    for (const dr of c.drips) {
      const ph = fract(t * dr.speed + dr.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.04) continue;
      const bx = Math.cos(dr.a) * R * dr.d;
      const by = Math.sin(dr.a) * R * dr.d * 0.55 + 0.08;
      const y = by + 0.34 * ph * ph;
      const a = env * 0.65;
      s.line(bx, by - 0.05 * env, bx, y, dr.size * 0.7, mix(col, murk, 0.4), a, true, 0.9, 0.7);
      s.disc(bx, y, dr.size, mix(col, core, 0.35), a * 0.85, 0.5, true);
      s.add(bx, y, core, a * 0.4);
    }

    // 悬浮孢子：细小的绿色星点
    for (const sp of c.spores) {
      const ph = fract(t + sp.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.02) continue;
      const x = sp.x + 0.1 * Math.sin(TAU * ph + sp.wob) + 0.03 * Math.sin(t * TAU * 2 + sp.wob);
      const y = sp.y - 0.35 * ph + 0.04 * Math.cos(TAU * ph + sp.wob);
      const a = env * (0.35 + 0.3 * Math.sin(sp.wob + t * TAU * 3));
      if (a <= 0.01) continue;
      s.glow(x, y, sp.size * 2.2, mix(col, core, 0.6), a * 0.5, 1.7);
      s.glint(x, y, sp.size * 1.5, core, a * 0.7, sp.wob + t * TAU, 0.14);
    }

    // 雾团上方的薄光
    s.glow(0, -0.08, R * 0.8, mix(col, core, 0.4), 0.08, 1.5);
  },
});

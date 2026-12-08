import { defineEffect, TAU, ease, smoothstep, clamp, spawn, eachParticle, ramp, mix, scale } from '../../core/index.js';

// GID-041 复合爆裂：白闪 → 火球 → 冲击波 → 破片 → 火星 → 残烟，各层错峰出现
export default defineEffect({
  id: 'exp.041',
  name: 'GID-041 复合爆裂',
  category: 'experimental',
  desc: '最完整的单次爆炸：白闪、扩张火球、冲击波环、带拖尾的破片、火星与上升残烟层层叠加',
  loop: false,
  frames: 26,
  fps: 15,
  params: {
    color: '#ff8a2a', core: '#fff4c2', debris: '#4a3b33', smoke: '#4b4038',
    shock: '#ffd9a0', radius: 0.62, shockSize: 0.82,
    debrisCount: 26, sparks: 22, smokeAmount: 0.8,
  },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'debris', label: '破片色', type: 'color' },
    { key: 'smoke', label: '残烟色', type: 'color' },
    { key: 'shock', label: '冲击波色', type: 'color' },
    { key: 'radius', label: '火球大小', type: 'range', min: 0.3, max: 0.85, step: 0.01 },
    { key: 'shockSize', label: '冲击范围', type: 'range', min: 0.3, max: 0.95, step: 0.01 },
    { key: 'debrisCount', label: '破片数', type: 'range', min: 0, max: 50, step: 1 },
    { key: 'sparks', label: '火星数', type: 'range', min: 0, max: 40, step: 1 },
    { key: 'smokeAmount', label: '烟量', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.22 },
  init(c) {
    const r = c.fork('shape');
    c.blobs = [];
    for (let i = 0; i < 9; i++) {
      c.blobs.push({
        a: (i / 9) * TAU + r.range(-0.35, 0.35),
        d: r.range(0.2, 0.7),
        size: r.range(0.3, 0.52),
        seed: r.range(0, 40),
      });
    }
    c.chunks = spawn(c.fork('chunks'), Math.max(0, Math.round(c.p.debrisCount)), (rg) => {
      const a = rg.angle(), v = rg.range(1.0, 2.05);
      return {
        delay: rg.range(0.03, 0.13), life: rg.range(0.5, 0.86),
        x: Math.cos(a) * 0.04, y: Math.sin(a) * 0.04,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.15,
        drag: rg.range(2.2, 3.4), g: rg.range(0.55, 0.95),
        size: rg.range(0.03, 0.07), rot: rg.angle(), spin: rg.range(-8, 8), hot: rg.range(0.5, 1),
      };
    });
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (rg) => {
      const a = rg.angle(), v = rg.range(1.5, 3.0);
      return {
        delay: rg.range(0.03, 0.12), life: rg.range(0.3, 0.65),
        x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        drag: rg.range(2.5, 4), g: 0.3, size: rg.range(0.015, 0.032),
      };
    });
    c.smokePuffs = spawn(c.fork('smoke'), 9, (rg) => ({
      a: rg.angle(), d: rg.range(0.06, 0.42), delay: rg.range(0.15, 0.34),
      rise: rg.range(0.3, 0.7), size: rg.range(0.16, 0.3), seed: rg.range(0, 30),
      drift: rg.range(-0.12, 0.12),
    }));
    c.embers = spawn(c.fork('ember'), 12, (rg) => ({
      delay: rg.range(0.26, 0.5), life: rg.range(0.25, 0.4),
      x: rg.range(-0.18, 0.18), y: rg.range(-0.05, 0.1),
      vx: rg.range(-0.12, 0.12), vy: rg.range(-0.6, -0.25), drag: 1.2,
      size: rg.range(0.012, 0.025),
    }));
    // 后期飘落的余烬灰片：先带一点暗红余温，再冷成灰
    c.ash = spawn(c.fork('ash'), 14, (rg) => ({
      delay: rg.range(0.32, 0.6), life: rg.range(0.3, 0.48),
      x: rg.range(-0.3, 0.3), y: rg.range(-0.16, 0.08),
      vx: rg.range(-0.16, 0.16), vy: rg.range(-0.1, 0.16), drag: 0.8, g: 0.55,
      size: rg.range(0.012, 0.026), spin: rg.range(-3, 3), rot: rg.angle(),
    }));
    // 爆心周围缓缓落定的细小尘土，让爆炸结束时不至于一下子空掉
    c.grit = spawn(c.fork('grit'), 20, (rg) => ({
      delay: rg.range(0.3, 0.66), life: rg.range(0.26, 0.42),
      x: rg.range(-0.34, 0.34), y: rg.range(-0.28, -0.02),
      vx: rg.range(-0.06, 0.06), vy: rg.range(0.06, 0.22), drag: 0.9, g: 0.18,
      size: rg.range(0.008, 0.018),
    }));
  },
  render(c) {
    const { s, t, p, noise, frame } = c;
    const col = c.color('color'), core = c.color('core'), deb = c.color('debris');
    const smokeCol = c.color('smoke'), shockCol = c.color('shock');
    const R = clamp(p.radius, 0.15, 0.9);
    const grow = ease.outCubic(clamp(t / 0.5));
    const F = R * (0.32 + 0.68 * grow);
    const heatEnv = 1 - smoothstep(0.1, 0.62, t);

    // 1) 残烟：最早出现、画在最底层，慢慢上升膨胀
    const sm = clamp(p.smokeAmount, 0, 1);

    // 0) 地面焦痕：爆心下方逐渐烙出的暗斑，给爆炸一个落点
    const scorch = smoothstep(0.1, 0.62, t) * (0.45 + 0.55 * sm);
    if (scorch > 0.01) {
      s.eachIn(0.18, 0.42, 0.56, (x, y, px, py) => {
        const dd = Math.hypot((x - 0.12) / 0.5, (y - 0.46) / 0.2);
        const n = noise.fbm2(x * 4.5 + 7, y * 6 - 3, 2);
        const a = scorch * Math.pow(Math.max(0, 1 - dd), 1.4) * (0.35 + 0.9 * n) * 0.5;
        if (a > 0.008) s.overPx(px, py, deb[0] * 0.42, deb[1] * 0.38, deb[2] * 0.34, a);
      });
    }

    if (sm > 0) {
      for (const pf of c.smokePuffs) {
        const la = clamp((t - pf.delay) / 0.58);
        if (la <= 0 || la >= 1) continue;
        const out = ease.outCubic(la);
        const rr = R * pf.size * (0.55 + 1.15 * out);
        const d = R * pf.d * (0.5 + 0.9 * out);
        const x = Math.cos(pf.a) * d + pf.drift * out;
        const y = Math.sin(pf.a) * d - pf.rise * out * 0.95 - 0.04;
        const a = sm * clamp(la / 0.2) * Math.pow(1 - la, 1.35) * 0.62;
        if (a <= 0.004) continue;
        s.puff(x, y, rr, scale(smokeCol, 0.72), a, 0.4, pf.seed, 0.25);
        s.puff(x + rr * 0.22, y - rr * 0.12, rr * 0.68, smokeCol, a * 0.72, 0.4, pf.seed + 5, 0.25);
      }
    }

    // 2) 火球：热度场 + 噪声边缘，逐渐冷却
    if (heatEnv > 0.01) {
      const f = 4.6;
      const pos = c.blobs.map((b) => [
        Math.cos(b.a) * b.d * F,
        Math.sin(b.a) * b.d * F,
        b.size * F * 0.9,
      ]);
      s.eachIn(0, 0, F * 1.15, (x, y, px, py) => {
        let h = 1 - (x * x + y * y) / (F * F * 0.5);
        for (let i = 0; i < pos.length; i++) {
          const dx = x - pos[i][0], dy = y - pos[i][1];
          const k = 1 - (dx * dx + dy * dy) / (pos[i][2] * pos[i][2]);
          if (k > h) h = k;
        }
        if (h <= 0) return;
        const n = noise.fbm2(x * f + 11, y * f + 5, 3);
        s.heatPx(px, py, Math.pow(h, 0.85) * (0.42 + 1.1 * n) * heatEnv * 0.88);
      });
      const fire = ramp([
        [0, scale(col, 0.34), 0],
        [0.16, scale(col, 0.55), 0.75],
        [0.42, col, 1],
        [0.72, mix(col, core, 0.6), 1],
        [1, core, 1],
      ]);
      s.emit(fire);
    }

    // 3) 冲击波：一圈主环 + 一道更亮的细芯环，快速扩张后消散
    const sr = (t - 0.06) / 0.5;
    if (sr > 0 && sr < 1) {
      const rr = clamp(p.shockSize, 0.3, 0.95) * (0.1 + 0.9 * ease.outCubic(clamp(sr)));
      const a = (1 - smoothstep(0.3, 1, sr)) * 0.8;
      const w = 0.1 * (1 - 0.55 * sr);
      if (a > 0.01 && rr > 0.02) {
        s.ring(0, 0, rr, w * 1.7, shockCol, a * 0.42, 1);
        s.ring(0, 0, rr, w, shockCol, a * 0.8, 0.8);
        s.ring(0, 0, rr * 0.92, w * 0.35, core, a * 0.55, 0.7);
      }
    }

    // 3b) 冲击波后方的低速尘环：用覆盖混合，给爆炸一个贴地的落尘层
    const dustR = (t - 0.12) / 0.72;
    if (sm > 0 && dustR > 0 && dustR < 1) {
      const rr = (R * 1.05 + 0.24) * (0.18 + 0.82 * ease.outCubic(clamp(dustR)));
      const a = (1 - smoothstep(0.22, 1, dustR)) * 0.2 * sm;
      if (a > 0.008 && rr > 0.02) {
        s.ring(0, 0, rr, 0.11 * (1 - 0.42 * dustR), scale(smokeCol, 0.82), a * 0.6, 1, false);
        s.ring(0, 0, rr * 0.9, 0.05 * (1 - 0.42 * dustR), smokeCol, a * 0.45, 1, false);
      }
    }

    // 4) 破片：带自转的碎块 + 炽热拖尾，边飞边冷却
    eachParticle(c.chunks, t, (ch, st) => {
      const fa = 1 - smoothstep(0.76, 1, st.age);
      if (fa <= 0.01) return;
      const hk = Math.max(0, 1 - st.age * 2.0) * ch.hot;
      const cc = mix(deb, mix(col, core, Math.min(1, hk * 0.8)), Math.min(1, hk * 1.3));
      const tail = 0.16 * (1 - st.age);
      if (hk > 0.05) {
        s.line(st.x, st.y, st.x - ch.vx * tail, st.y - ch.vy * tail, ch.size * 0.55,
          mix(col, core, 0.5), fa * hk * 0.8, true, 1, 0.7);
      }
      const cs = Math.cos(st.rot), sn = Math.sin(st.rot), q = ch.size * 0.7;
      for (let u = -1; u <= 1; u++) {
        for (let v = -1; v <= 1; v++) {
          const lx = u * q, ly = v * q;
          s.over(st.x + lx * cs - ly * sn, st.y + lx * sn + ly * cs, cc, fa);
        }
      }
      // 冷却中的碎块在身后拖出细尘，避免破片像凭空悬浮
      if (st.age > 0.32 && sm > 0) {
        const da = (1 - st.age) * 0.16 * sm;
        s.puff(st.x - ch.vx * tail, st.y - ch.vy * tail, ch.size * 1.5,
          scale(smokeCol, 0.7), da, 0.5, ch.hot * 20, 0.4);
      }
    });

    // 5) 火星：细长拖尾的加色光点
    const sparkFade = 1 - smoothstep(0.55, 1, t);
    eachParticle(c.sparks, t, (sp, st) => {
      const a = (1 - st.age) * sparkFade;
      if (a <= 0.01) return;
      s.line(st.x, st.y, st.x - sp.vx * 0.035, st.y - sp.vy * 0.035, 0.03,
        mix(col, core, 0.55), a, true, 0.9, 0.5);
      s.glow(st.x, st.y, sp.size * 2.2, core, a * 0.5, 1.6);
    });

    // 6) 余烬：后期从火球里缓缓上升的小亮点
    eachParticle(c.embers, t, (em, st) => {
      const a = (1 - st.age) * 0.8;
      if (a <= 0.01) return;
      s.glow(st.x, st.y, em.size * 2.3, mix(col, core, 0.6), a * 0.7, 1.6);
      s.line(st.x, st.y, st.x - em.vx * 0.02, st.y - em.vy * 0.02, em.size * 0.5,
        core, a * 0.5, true, 0.9, 0.6);
    });

    // 6b) 灰烬碎片：边飘落边翻转，仍有暗红余温
    eachParticle(c.ash, t, (af, st) => {
      const a = Math.sin(Math.PI * st.age) * 0.6;
      if (a <= 0.01) return;
      const hot = Math.max(0, 1 - st.age * 3.2);
      const cc = mix(scale(deb, 0.5), mix(col, core, 0.4), Math.min(1, hot * 0.9));
      const q = af.size * (0.55 + 0.65 * Math.sin(Math.PI * st.age));
      const cs = Math.cos(st.rot), sn = Math.sin(st.rot);
      s.over(st.x, st.y, cc, a);
      s.over(st.x + cs * q, st.y + sn * q * 0.5, scale(cc, 0.72), a * 0.8);
      if (hot > 0.08) s.add(st.x, st.y, col, hot * a * 0.3);
    });

    // 6c) 落定的细尘：淡淡的暗色颗粒缓缓下沉
    eachParticle(c.grit, t, (gp, st) => {
      const a = Math.sin(Math.PI * st.age) * 0.32 * (0.4 + 0.6 * sm);
      if (a <= 0.01) return;
      s.over(st.x, st.y, scale(deb, 0.62), a);
    });

    // 7) 白闪与亮芯：压在最前面，保证开场那一下够亮
    const flick = 0.9 + 0.1 * c.rngAt(frame * 13 + 2).next();
    const fl = 1 - smoothstep(0, 0.14, t);
    if (fl > 0.01) {
      s.glow(0, 0, F * 1.7, core, fl * 0.8 * flick, 1.6);
      s.glow(0, 0, F * 0.72, core, fl * 1.0, 2);
      s.glint(0, 0, F * 1.25, core, fl * 0.9 * flick, t * 2, 0.09);
    }
    const cg = (1 - smoothstep(0.04, 0.42, t)) * 0.5 * flick;
    if (cg > 0.01) s.glow(0, 0, F * 0.5, mix(col, core, 0.65), cg, 1.8);
  },
});

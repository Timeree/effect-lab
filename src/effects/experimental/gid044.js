import { defineEffect, TAU, ease, smoothstep, pulse, clamp, spawn, eachParticle, ramp, mix, scale, boltPath, drawBolt } from '../../core/index.js';

// GID-044 湮灭奇点：能量内旋汇聚 → 核心增亮 → 白闪 → 等离子爆裂 + 放射电弧 + 冲击环 + 星屑
export default defineEffect({
  id: 'exp.044',
  name: 'GID-044 湮灭奇点',
  category: 'experimental',
  desc: '先向内塌缩：螺旋流光收束、核心增亮，随即白闪炸开等离子体、放射电弧、冲击波与四散星屑',
  loop: false,
  frames: 28,
  fps: 15,
  params: {
    color: '#8f5cff', core: '#f2e8ff', accent: '#5fd0ff', dust: '#c9b6ff',
    radius: 0.7, streams: 10, arcs: 7, dustCount: 24,
  },
  schema: [
    { key: 'color', label: '等离子色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '电弧色', type: 'color' },
    { key: 'dust', label: '星屑色', type: 'color' },
    { key: 'radius', label: '爆发半径', type: 'range', min: 0.35, max: 0.85, step: 0.01 },
    { key: 'streams', label: '汇聚流数', type: 'int', min: 4, max: 16, step: 1 },
    { key: 'arcs', label: '电弧数', type: 'int', min: 0, max: 12, step: 1 },
    { key: 'dustCount', label: '星屑数', type: 'range', min: 0, max: 40, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.28 },
  init(c) {
    const r = c.fork('streams');
    c.streams = [];
    const n = clamp(Math.round(c.p.streams), 4, 16);
    for (let i = 0; i < n; i++) {
      c.streams.push({
        a0: (i / n) * TAU + r.range(-0.18, 0.18),
        spin: r.range(1.4, 2.6) * (i % 2 ? 1 : -1),
        delay: r.range(0, 0.08),
        dur: r.range(0.26, 0.36),
        r0: r.range(0.62, 0.92),
        width: r.range(0.018, 0.036),
        trail: r.range(0.28, 0.48),
      });
    }
    c.sparks = spawn(c.fork('dust'), Math.max(0, Math.round(c.p.dustCount)), (rg) => {
      const a = rg.angle(), v = rg.range(0.7, 1.6);
      return {
        delay: rg.range(0.42, 0.6), life: rg.range(0.28, 0.44),
        x: Math.cos(a) * 0.03, y: Math.sin(a) * 0.03,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        drag: rg.range(1.8, 3), size: rg.range(0.014, 0.03),
        tw: rg.range(0, TAU), rot: rg.angle(),
      };
    });
    // 被奇点吸入的尘埃：从外圈螺旋收向核心，交代"塌缩"的方向
    c.inflow = spawn(c.fork('inflow'), 34, (rg) => {
      const a = rg.angle(), r0 = rg.range(0.34, 1.0);
      const sw = rg.range(0.12, 0.3) * (rg.next() < 0.5 ? -1 : 1);
      return {
        delay: rg.range(0, 0.32), life: rg.range(0.1, 0.17),
        x: Math.cos(a) * r0, y: Math.sin(a) * r0,
        vx: -Math.cos(a) * r0 * 1.02 - Math.sin(a) * r0 * sw,
        vy: -Math.sin(a) * r0 * 1.02 + Math.cos(a) * r0 * sw,
        drag: 0, size: rg.range(0.011, 0.024), tw: rg.range(0, TAU),
      };
    });
    // 等离子喷溅：比星屑更重的短拖尾液滴，填在爆裂前沿
    c.plasmaDrops = spawn(c.fork('plasma'), 18, (rg) => {
      const a = rg.angle(), v = rg.range(0.9, 2.1);
      return {
        delay: rg.range(0.42, 0.56), life: rg.range(0.22, 0.38),
        x: Math.cos(a) * 0.05, y: Math.sin(a) * 0.05,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        drag: rg.range(1.6, 2.6), size: rg.range(0.016, 0.034),
      };
    });
  },
  render(c) {
    const { s, t, p, noise, frame } = c;
    const col = c.color('color'), core = c.color('core');
    const accent = c.color('accent'), dust = c.color('dust');
    const R = clamp(p.radius, 0.2, 0.9);

    // ---------- 蓄：向内收束的螺旋流光 ----------
    const gather = 1 - smoothstep(0.37, 0.43, t);
    if (gather > 0.01) {
      for (let i = 0; i < c.streams.length; i++) {
        const st = c.streams[i];
        const u = clamp((t - st.delay) / st.dur);
        if (u >= 1) continue;
        const rr = st.r0 * (1 - u);
        const ang = st.a0 + st.spin * u;
        const hx = Math.cos(ang) * rr, hy = Math.sin(ang) * rr;
        const u2 = clamp(u - st.trail);
        const rr2 = st.r0 * (1 - u2);
        const ang2 = st.a0 + st.spin * u2;
        const tx = Math.cos(ang2) * rr2, ty = Math.sin(ang2) * rr2;
        const a = (0.3 + 0.7 * ease.inCubic(clamp(u))) * gather;
        s.line(hx, hy, tx, ty, st.width, col, a * 0.95, true, 0.9, 0.6);
        s.glow(hx, hy, st.width * 3.6, mix(col, core, 0.5), a * 0.9, 1.6);
        s.add(hx, hy, core, a * 0.6);
      }
      // 两道向内收缩的定标环：均匀收缩，配合环上的流动光点，避免前半段像静止的圆圈
      const u = clamp(t / 0.4);
      for (let k = 0; k < 2; k++) {
        const rr = (0.72 - k * 0.22) * (1 - clamp(u * (1 + k * 0.15))) + 0.012;
        const a = (0.18 + 0.32 * u) * gather;
        if (rr > 0.02) s.ring(0, 0, rr, 0.022 + 0.02 * (1 - u), mix(col, accent, 0.3 + k * 0.2), a, 0.8);
        const dots = 6 + k * 4;
        const spin = t * TAU * (2 - k) + k * 0.7;
        for (let d = 0; d < dots; d++) {
          const da = spin + (d / dots) * TAU;
          const dxx = Math.cos(da) * rr, dyy = Math.sin(da) * rr;
          const tw = 0.25 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(t * TAU * 3 + d * 2.3 + k), 2);
          s.add(dxx, dyy, mix(dust, core, 0.5), a * tw * 0.55);
          if (k === 0) s.glow(dxx, dyy, 0.014, mix(col, core, 0.4), a * tw * 0.35, 1.6);
        }
      }
      // 外圈被吸进来的尘埃：短线拖尾 + 微光，越靠内越亮
      eachParticle(c.inflow, t, (pp, st) => {
        const a = (1 - st.age) * gather;
        if (a <= 0.02) return;
        const x = st.x, y = st.y;
        const rr = Math.hypot(x, y);
        const hot = 0.35 + 0.65 * clamp(1 - rr);
        s.line(x, y, x - pp.vx * 0.05, y - pp.vy * 0.05, pp.size,
          mix(dust, col, 0.3 + hot * 0.4), a * 0.95, true, 0.9, 0.6);
        s.glow(x, y, pp.size * 3.2, mix(col, accent, 0.4), a * hot * 0.75, 1.7);
      });
    }
    // 核心随蓄能越来越亮，白闪后交棒给等离子爆裂
    const charge = clamp(t / 0.4);
    const chargeFade = 1 - smoothstep(0.42, 0.56, t);
    const cg = (0.35 + 1.15 * charge * charge) * chargeFade * (0.92 + 0.08 * c.rngAt(frame * 5 + 1).next());
    if (cg > 0.01) {
      s.glow(0, 0, 0.05 + 0.24 * charge, mix(col, core, 0.4 + 0.4 * charge), cg, 1.8);
      s.glow(0, 0, 0.03 + 0.1 * charge, core, cg * 0.8, 2);
      s.glint(0, 0, 0.06 + 0.22 * charge, core, (0.4 + 0.7 * charge) * chargeFade, t * 3, 0.1);
      // 环绕核心的两段吸积弧：转起来才像在"吸"
      const ar = 0.2 + 0.16 * charge;
      const aa = t * TAU * 2;
      s.arc(0, 0, ar, 0.018, aa, aa + 1.35, mix(col, accent, 0.4), cg * 0.38, 0.7);
      s.arc(0, 0, ar * 0.72, 0.012, -aa * 1.5 + 1.2, -aa * 1.5 + 2.4, mix(dust, core, 0.4), cg * 0.3, 0.7);
    }

    // ---------- 爆：白闪 ----------
    const fl = pulse(t, 0.34, 0.4, 0.42, 0.5);
    if (fl > 0.01) {
      s.glow(0, 0, 0.76, core, fl * 0.55, 1.5);
      s.glow(0, 0, 0.38, core, fl * 0.9, 1.9);
      s.glint(0, 0, 0.5, core, fl * 0.6, t * 2, 0.12);
    }

    // ---------- 散：向外爆裂的等离子体 ----------
    const la = clamp((t - 0.4) / 0.6);
    const plasmaHeat = la > 0 ? 1 - smoothstep(0.35, 0.96, la) : 0;
    if (la > 0 && plasmaHeat > 0.01) {
      const out = ease.outCubic(clamp(la / 0.55));
      const Rr = R * (0.22 + 0.78 * out);
      const f = 6.5;
      s.eachIn(0, 0, Rr * 1.15, (x, y, px, py) => {
        const wob = noise.fbm2(x * 2.1 + 7, y * 2.1 - 4, 2);
        const q = Math.hypot(x, y) / (Rr * (0.82 + 0.4 * wob));
        if (q >= 1.02) return;
        let h = Math.pow(Math.max(0, 1 - q), 1.5) * 0.48;
        const ring = (q - 0.66) / 0.18;
        const shell = Math.exp(-ring * ring) * 0.66;
        if (shell > h) h = shell;
        if (h <= 0) return;
        const n = noise.fbm2(x * f + 5, y * f + 13, 4);
        const an = Math.atan2(y, x);
        const fil = noise.n2(Math.cos(an) * 2.6 + 7, Math.sin(an) * 2.6 - 3);
        h *= (0.35 + 1.05 * n) * (0.55 + 0.6 * fil);
        if (h <= 0) return;
        s.heatPx(px, py, h * plasmaHeat);
      });
      const plasma = ramp([
        [0, scale(col, 0.3), 0],
        [0.12, mix(col, accent, 0.2), 0.35],
        [0.35, col, 0.85],
        [0.7, mix(col, core, 0.45), 1],
        [1, core, 1],
      ]);
      s.emit(plasma);
      s.glow(0, 0, Rr * 0.16, mix(col, core, 0.7), plasmaHeat * 0.45, 1.8);
      // 放射状等离子流束，打散均匀圆盘的观感
      const rj = c.rngAt(977);
      for (let i = 0; i < 9; i++) {
        const ang = rj.angle();
        const len = Rr * rj.range(0.5, 1.04);
        const a = plasmaHeat * rj.range(0.16, 0.34);
        const w = rj.range(0.012, 0.026);
        const x1 = Math.cos(ang) * len, y1 = Math.sin(ang) * len;
        s.line(Math.cos(ang) * Rr * 0.14, Math.sin(ang) * Rr * 0.14, x1, y1, w,
          mix(col, core, 0.55), a, true, 0.75, 0.6);
        s.glow(x1, y1, w * 2.2, mix(col, accent, 0.25), a * 0.8, 1.6);
      }
      // 前沿的等离子液滴：带冷色拖尾，让爆裂边缘有颗粒感
      eachParticle(c.plasmaDrops, t, (dp, st) => {
        const a = (1 - st.age) * 0.9;
        if (a <= 0.02) return;
        const hot = 0.45 + 0.55 * (1 - st.age);
        s.line(st.x, st.y, st.x - dp.vx * 0.045, st.y - dp.vy * 0.045, dp.size * 0.7,
          mix(dust, core, hot * 0.8), a * 0.85, true, 0.85, 0.6);
        s.glow(st.x, st.y, dp.size * 1.8, mix(accent, core, 0.5), a * 0.5, 1.7);
      });
    }

    // ---------- 冲击波环 ----------
    const sr = clamp((t - 0.42) / 0.45);
    if (t > 0.42 && sr < 1) {
      const rr = R * (0.14 + 0.94 * ease.outCubic(sr));
      const a = (1 - smoothstep(0.38, 1, sr)) * 0.8;
      const w = 0.085 * (1 - 0.55 * sr);
      if (a > 0.01) {
        s.ring(0, 0, rr, w * 1.7, mix(col, accent, 0.35), a * 0.42, 1);
        s.ring(0, 0, rr, w, col, a * 0.8, 0.8);
        s.ring(0, 0, rr * 0.93, w * 0.35, core, a * 0.55, 0.7);
      }
      const rr2 = R * (0.1 + 0.72 * ease.outCubic(clamp(sr * 0.8)));
      const a2 = a * 0.35;
      if (a2 > 0.01 && rr2 > 0.02) s.ring(0, 0, rr2, 0.03, accent, a2, 0.8);
    }

    // ---------- 放射电弧：每帧抖动，向外劈出 ----------
    const arcA = (1 - smoothstep(0.55, 0.8, t)) * (t > 0.4 ? 1 : 0);
    if (arcA > 0.01 && p.arcs > 0) {
      const m = clamp(Math.round(p.arcs), 0, 12);
      const base = c.rngAt(frame * 37 + 11);
      for (let i = 0; i < m; i++) {
        const ang = base.angle();
        const rg = c.rngAt(frame * 137 + i * 29 + 7);
        const Rr = R * rg.range(0.85, 1.15);
        const ex = Math.cos(ang) * Rr, ey = Math.sin(ang) * Rr;
        drawBolt(s, boltPath(rg, Math.cos(ang) * 0.12, Math.sin(ang) * 0.12, ex, ey, 0.3, 4),
          0.04, accent, core, arcA * rg.range(0.55, 0.95));
      }
      s.glow(0, 0, 0.22, accent, arcA * 0.7, 1.8);
    }

    // ---------- 星屑：爆裂后向外漂散、闪烁 ----------
    eachParticle(c.sparks, t, (sp, st) => {
      const a = (1 - st.age) * 0.9;
      if (a <= 0.01) return;
      const tw = 0.7 + 0.3 * Math.sin(st.age * 13 + sp.tw);
      s.line(st.x, st.y, st.x - sp.vx * 0.02, st.y - sp.vy * 0.02, sp.size * 0.45,
        dust, a * tw * 0.7, true, 0.9, 0.6);
      s.glint(st.x, st.y, sp.size * 2.2, dust, a * tw, st.rot, 0.12);
      s.glow(st.x, st.y, sp.size * 1.6, mix(dust, core, 0.5), a * tw * 0.5, 1.7);
    });

    // 残余核心微光，收束整段爆发
    const res = (1 - smoothstep(0.55, 0.98, t)) * 0.35;
    if (res > 0.01) s.glow(0, 0, 0.14, mix(col, accent, 0.5), res, 1.8);
  },
});

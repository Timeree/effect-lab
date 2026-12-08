import { defineEffect, TAU, ease, smoothstep, pulse, clamp, spawn, eachParticle, ramp, mix, scale } from '../../core/index.js';

// GID-043 岩浆迸发：地面放射裂缝先亮起，随后多道岩浆柱喷发，火球、岩块、余烬与浓烟扩散
export default defineEffect({
  id: 'exp.043',
  name: 'GID-043 岩浆迸发',
  category: 'experimental',
  desc: '地裂喷发：放射状焦痕与炽热缝先蔓延，多道岩浆柱向上喷涌，伴随火球、飞散岩块、余烬与浓烟',
  loop: false,
  frames: 28,
  fps: 14,
  params: {
    color: '#ff5a1e', core: '#ffe8b0', seam: '#ffb347', smoke: '#3f3733', rock: '#2b2320',
    columns: 4, cracks: 6, ejecta: 16, radius: 0.55, smokeAmount: 0.8,
  },
  schema: [
    { key: 'color', label: '岩浆色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'seam', label: '裂缝热光', type: 'color' },
    { key: 'smoke', label: '浓烟色', type: 'color' },
    { key: 'rock', label: '焦痕色', type: 'color' },
    { key: 'columns', label: '岩浆柱数', type: 'int', min: 2, max: 7, step: 1 },
    { key: 'cracks', label: '裂缝数', type: 'int', min: 3, max: 9, step: 1 },
    { key: 'ejecta', label: '喷出岩块', type: 'range', min: 0, max: 30, step: 1 },
    { key: 'radius', label: '火球大小', type: 'range', min: 0.3, max: 0.8, step: 0.01 },
    { key: 'smokeAmount', label: '烟量', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.24 },
  init(c) {
    const r = c.fork('fissure');
    // 地面裂缝：从喷口向四周蔓延的折线，附带短分叉
    c.cracks = [];
    const n = clamp(Math.round(c.p.cracks), 3, 9);
    for (let i = 0; i < n; i++) {
      const baseA = (i / n) * TAU + r.range(-0.26, 0.26);
      const len = r.range(0.45, 0.75);
      const pts = [[0, 0]];
      for (let j = 1; j <= 5; j++) {
        const a = baseA + r.range(-0.16, 0.16);
        const f = (j / 5) * len;
        pts.push([Math.cos(a) * f, Math.sin(a) * f]);
      }
      const w = r.range(0.032, 0.055);
      c.cracks.push({ pts, w, seed: r.range(0, 30) });
      // 短分叉
      const bj = 2 + (i % 2);
      const bp = pts[bj];
      const ba = baseA + r.sign() * r.range(0.5, 1.0);
      const bl = r.range(0.1, 0.24);
      c.cracks.push({
        pts: [bp, [bp[0] + Math.cos(ba) * bl, bp[1] + Math.sin(ba) * bl]],
        w: w * 0.55, seed: r.range(30, 60),
      });
    }
    // 岩浆柱：每道有各自延迟、高度与倾斜
    const rc = c.fork('columns');
    c.columns = [];
    const m = clamp(Math.round(c.p.columns), 2, 7);
    for (let i = 0; i < m; i++) {
      c.columns.push({
        delay: 0.12 + i * 0.045 + rc.range(0, 0.05),
        life: rc.range(0.38, 0.56),
        x: rc.range(-0.28, 0.28),
        lean: rc.range(-0.4, 0.4),
        h: rc.range(0.65, 1.05),
        w: rc.range(0.07, 0.13),
        seed: rc.range(0, 30),
      });
    }
    c.blobs = [];
    for (let i = 0; i < 8; i++) {
      c.blobs.push({
        a: (i / 8) * TAU + r.range(-0.3, 0.3),
        d: r.range(0.18, 0.66), size: r.range(0.3, 0.5),
      });
    }
    c.ejecta = spawn(c.fork('ejecta'), Math.max(0, Math.round(c.p.ejecta)), (rg) => {
      const a = rg.angle(), v = rg.range(0.5, 1.6);
      return {
        delay: rg.range(0.15, 0.34), life: rg.range(0.45, 0.7),
        x: rg.range(-0.06, 0.06), y: 0,
        vx: Math.cos(a) * v, vy: rg.range(-2.3, -1.2),
        drag: rg.range(1.5, 2.5), g: rg.range(1.2, 1.9),
        size: rg.range(0.025, 0.055), hot: rg.range(0.5, 1), rot: rg.angle(), spin: rg.range(-7, 7),      };
    });
    c.smokePuffs = spawn(c.fork('smoke'), 10, (rg) => ({
      x: rg.range(-0.2, 0.2), y: rg.range(-0.05, 0.14),
      delay: rg.range(0.17, 0.4), life: rg.range(0.5, 0.72),
      rise: rg.range(0.35, 0.85), size: rg.range(0.16, 0.3),
      seed: rg.range(0, 30), drift: rg.range(-0.14, 0.14),
    }));
    c.embers = spawn(c.fork('ember'), 22, (rg) => ({
      delay: rg.range(0.18, 0.52), life: rg.range(0.28, 0.44),
      x: rg.range(-0.22, 0.22), y: rg.range(-0.06, 0.08),
      vx: rg.range(-0.16, 0.16), vy: rg.range(-1.9, -0.75),
      drag: rg.range(1.1, 1.8), g: 0.5, size: rg.range(0.012, 0.026),
    }));
    // 高温火星：从裂缝与柱顶溅出，短命、快速下坠
    c.sparks = spawn(c.fork('spark'), 26, (rg) => {
      const a = rg.angle(), v = rg.range(0.6, 1.7);
      return {
        delay: rg.range(0.14, 0.42), life: rg.range(0.18, 0.34),
        x: rg.range(-0.24, 0.24), y: rg.range(0.02, 0.2),
        vx: Math.cos(a) * v, vy: rg.range(-1.7, -0.6),
        drag: rg.range(1.6, 2.6), g: 1.5, size: rg.range(0.01, 0.02),
      };
    });
    // 冷却后飘落的火山灰，补足爆发结束后的余韵
    c.ash = spawn(c.fork('ash'), 16, (rg) => ({
      delay: rg.range(0.5, 0.78), life: rg.range(0.22, 0.34),
      x: rg.range(-0.46, 0.46), y: rg.range(-0.42, -0.08),
      vx: rg.range(-0.1, 0.1), vy: rg.range(0.05, 0.2),
      drag: 0.7, g: 0.35, size: rg.range(0.01, 0.022),
      spin: rg.range(-3, 3), rot: rg.angle(),
    }));
    // 裂缝上零星闪烁的余温颗粒
    c.seamSparks = [];
    const rs = c.fork('seam');
    for (let i = 0; i < 24; i++) {
      c.seamSparks.push({
        crack: rs.int(0, c.cracks.length - 1), u: rs.range(0.15, 0.95),
        off: rs.range(-0.01, 0.01), phase: rs.range(0, TAU), speed: rs.int(1, 3),
      });
    }
  },
  render(c) {
    const { s, t, p, noise, frame } = c;
    const GX = 0, GY = 0.22;
    const col = c.color('color'), core = c.color('core'), seam = c.color('seam');
    const smokeCol = c.color('smoke'), rock = c.color('rock');
    const R = clamp(p.radius, 0.2, 0.85);
    const sm = clamp(p.smokeAmount, 0, 1);

    // 1) 浓烟：最底层，从喷口向上翻腾
    if (sm > 0) {
      for (const pf of c.smokePuffs) {
        const la = clamp((t - pf.delay) / pf.life);
        if (la <= 0 || la >= 1) continue;
        const out = ease.outCubic(la);
        const rr = pf.size * (0.5 + 1.15 * out);
        const x = GX + pf.x + pf.drift * out;
        const y = GY + pf.y - pf.rise * out * 1.05;
        const a = sm * clamp(la / 0.16) * Math.pow(1 - la, 1.25) * 0.65;
        if (a <= 0.004) continue;
        s.puff(x, y + rr * 0.2, rr, scale(smokeCol, 0.68), a, 0.42, pf.seed, 0.22);
        s.puff(x, y, rr * 0.82, smokeCol, a * 0.8, 0.42, pf.seed + 4, 0.22);
      }
    }

    // 2) 地面裂缝：焦痕 + 炽热缝，先短后长地蔓延
    const grow = smoothstep(-0.02, 0.16, t);
    const seamFlick = 0.86 + 0.14 * c.rngAt(frame * 11 + 3).next();
    const crackHeat = (1 - smoothstep(0.58, 0.95, t)) * (0.78 + 0.22 * noise.n2(t * 3.1, 1.7)) * seamFlick;
    if (grow > 0.01) {
      // 裂缝根部的地面焦痕，先铺一层暗色
      const scorch = 0.34 * smoothstep(0, 0.14, t) * (1 - smoothstep(0.7, 1, t));
      if (scorch > 0.01) {
        s.eachIn(GX, GY, 0.62, (x, y, px, py) => {
          const dd = Math.hypot(x - GX, y - GY);
          const nn = noise.fbm2(x * 5 + 2, y * 5 - 4, 3);
          const a = scorch * Math.pow(Math.max(0, 1 - dd / 0.6), 1.2) * (0.4 + 0.9 * nn);
          if (a > 0.01) s.overPx(px, py, rock[0] * 0.5, rock[1] * 0.45, rock[2] * 0.4, a * 0.5);
        });
      }
      for (const cr of c.cracks) {
        const segs = cr.pts.length - 1;
        const cut = grow * segs;
        for (let j = 0; j < segs; j++) {
          if (j > cut) break;
          const a0 = cr.pts[j], a1 = cr.pts[j + 1];
          const f = clamp(cut - j);
          const bx = a0[0] + (a1[0] - a0[0]) * f;
          const by = a0[1] + (a1[1] - a0[1]) * f;
          const x0 = GX + a0[0], y0 = GY + a0[1];
          const x1 = GX + bx, y1 = GY + by;
          s.line(x0, y0, x1, y1, cr.w * 2.6, rock, 0.5 * grow * (1 - smoothstep(0.82, 1, t)), false, 0, 0.8);
          s.line(x0, y0, x1, y1, cr.w * 1.9, rock, 0.62 * grow * (1 - smoothstep(0.82, 1, t)), false, 0, 0.8);
          s.line(x0, y0, x1, y1, cr.w * 1.35, seam, crackHeat * 0.22, true, 0, 0.9);
          s.line(x0, y0, x1, y1, cr.w * 0.8, seam, crackHeat * 0.85, true, 0, 0.6);
          s.line(x0, y0, x1, y1, cr.w * 0.3, core, crackHeat * 0.65, true, 0, 0.6);
        }
      }
      // 裂缝蔓延的锋头：一簇更亮的火星，说明岩浆在往前顶
      const tipA = smoothstep(0, 0.12, t) * (1 - smoothstep(0.38, 0.62, t));
      if (tipA > 0.01) {
        for (const cr of c.cracks) {
          const segs = cr.pts.length - 1;
          const cut = grow * segs;
          if (cut >= segs) continue;
          const j = Math.floor(cut);
          const f = cut - j;
          const a0 = cr.pts[j], a1 = cr.pts[j + 1];
          const tx = GX + a0[0] + (a1[0] - a0[0]) * f;
          const ty = GY + a0[1] + (a1[1] - a0[1]) * f;
          const flick = 0.6 + 0.4 * noise.n2(t * 9 + cr.seed, cr.seed);
          s.glow(tx, ty, cr.w * 4.2, mix(seam, core, 0.4), tipA * flick * 0.6, 1.6);
          s.glint(tx, ty, cr.w * 3.4, core, tipA * flick * 0.5, t * 3 + cr.seed, 0.12);
        }
      }
      // 裂缝上的余温颗粒：逐帧闪烁，像缝里翻起的火星
      const sparkA = (1 - smoothstep(0.62, 0.98, t)) * smoothstep(0.05, 0.2, t);
      if (sparkA > 0.01) {
        for (const sp of c.seamSparks) {
          const cr = c.cracks[sp.crack];
          const segs = cr.pts.length - 1;
          if (grow * segs < sp.u * segs) continue;
          const k = sp.u * segs;
          const j = Math.min(segs - 1, Math.floor(k));
          const f = k - j;
          const a0 = cr.pts[j], a1 = cr.pts[j + 1];
          const x = GX + a0[0] + (a1[0] - a0[0]) * f;
          const y = GY + a0[1] + (a1[1] - a0[1]) * f + sp.off;
          const tw = 0.5 + 0.5 * Math.sin(t * TAU * sp.speed + sp.phase);
          const a = sparkA * tw * tw;
          if (a <= 0.02) continue;
          s.add(x, y, mix(seam, core, 0.5), a * 0.7);
          if (a > 0.4) s.glow(x, y, cr.w * 2.6, core, a * 0.35, 1.7);
        }
      }
    }

    // 3) 岩浆柱与火球：全部累加进热度场，统一映射，避免糊成白块
    const fireHeat = smoothstep(0.14, 0.32, t) * (1 - smoothstep(0.55, 0.82, t));
    if (fireHeat > 0.01) {
      const F = R * (0.35 + 0.65 * ease.outCubic(clamp((t - 0.14) / 0.42)));
      const f = 4.6;
      const pos = c.blobs.map((b) => [
        GX + Math.cos(b.a) * b.d * F,
        GY + Math.sin(b.a) * b.d * F * 0.85,
        b.size * F * 0.9,
      ]);
      s.eachIn(GX, GY, F * 1.25, (x, y, px, py) => {
        const dx0 = x - GX, dy0 = y - GY;
        const an = Math.atan2(dy0, dx0);
        const rad = F * (0.86 + 0.3 * noise.n2(
          Math.cos(an) * 2.2 + 3 + t * 0.8,
          Math.sin(an) * 2.2 - 5 - t * 0.6,
        ));
        let h = 1 - (dx0 * dx0 + dy0 * dy0) / (rad * rad * 0.48);
        for (let i = 0; i < pos.length; i++) {
          const dx = x - pos[i][0], dy = y - pos[i][1];
          const k = 1 - (dx * dx + dy * dy) / (pos[i][2] * pos[i][2]);
          if (k > h) h = k;
        }
        if (h <= 0) return;
        // 域扭曲 + 随时间翻滚的湍流，让火球每一帧都在翻卷而不是定格
        const wx = x + 0.09 * (noise.n2(x * 2.6 + 7 + t * 1.6, y * 2.6 - 3) - 0.5);
        const wy = y + 0.09 * (noise.n2(x * 2.6 - 4, y * 2.6 + 8 - t * 1.3) - 0.5);
        const n = noise.fbm2(wx * f + 3 + t * 2.4, wy * f + 9 - t * 1.9, 3);
        const billow = noise.pfbm2(wx * 3.1 + 5, wy * 3.1 - t * 3, 4, 2);
        s.heatPx(px, py, Math.pow(h, 0.85) * (0.38 + 1.0 * n) * (0.72 + 0.42 * billow) * fireHeat * 0.92);
      });
    }
    for (let i = 0; i < c.columns.length; i++) {
      const cl = c.columns[i];
      const la = (t - cl.delay) / cl.life;
      if (!(la > 0 && la < 1)) continue;
      const hp = ease.outCubic(clamp(la / 0.65));
      const h = (1 - smoothstep(0.45, 1, la)) * (0.82 + 0.18 * noise.n2(cl.seed, t * 5));
      const topX = GX + cl.x + cl.lean * hp;
      const topY = GY - cl.h * hp;
      for (let j = 0; j <= 6; j++) {
        const q = j / 6;
        const wob = (noise.n2(cl.seed + j * 2.3, t * 4 + q * 2) - 0.5) * cl.w * 2.2 * q;
        const xx = GX + cl.x * (1 - q) + (topX - GX - cl.x) * q + wob;
        const yy = GY + (topY - GY) * q;
        const rr = cl.w * (1.25 - 0.55 * q);
        s.heatGlow(xx, yy, rr, h * 0.34 * (1 - 0.25 * q), 1.7);
      }
    }
    const fire = ramp([
      [0, scale(col, 0.3), 0],
      [0.15, scale(col, 0.55), 0.8],
      [0.42, col, 1],
      [0.72, mix(col, core, 0.6), 1],
      [1, core, 1],
    ]);
    s.emit(fire);

    // 4) 岩浆柱的亮芯与顶部火帽（画在热度场之上）
    for (let i = 0; i < c.columns.length; i++) {
      const cl = c.columns[i];
      const la = (t - cl.delay) / cl.life;
      if (!(la > 0 && la < 1)) continue;
      const hp = ease.outCubic(clamp(la / 0.65));
      const h = (1 - smoothstep(0.45, 1, la)) * (0.8 + 0.2 * noise.n2(cl.seed, t * 5));
      const topX = GX + cl.x + cl.lean * hp;
      const topY = GY - cl.h * hp;
      s.line(GX + cl.x, GY, topX, topY, cl.w * 0.22, core, h * 0.8, true, 0.75, 0.7);
      for (let j = 1; j <= 3; j++) {
        const q = j / 4;
        const wob = (noise.n2(cl.seed + j * 2.3, t * 4 + q * 2) - 0.5) * cl.w * 2.2 * q;
        const xx = GX + cl.x * (1 - q) + (topX - GX - cl.x) * q + wob;
        const yy = GY + (topY - GY) * q;
        s.glow(xx, yy, cl.w * (1.0 - 0.28 * q), mix(col, core, 0.35), h * 0.38, 1.5);
      }
      s.glow(topX, topY, cl.w * 1.7, mix(col, core, 0.45), h * 0.7, 1.5);
      s.glow(topX, topY, cl.w * 0.6, core, h * 0.6, 2);
    }

    // 5) 喷出的岩浆岩块：先炽热后冷却发黑
    eachParticle(c.ejecta, t, (sp, st) => {
      const fa = 1 - smoothstep(0.7, 1, st.age);
      if (fa <= 0.01) return;
      const x = GX + st.x;
      const y = GY + st.y;
      const hk = Math.max(0, 1 - st.age * 2.0) * sp.hot;
      const tail = 0.13 * (1 - st.age);
      if (hk > 0.05) {
        s.line(x, y, x - sp.vx * tail, y - sp.vy * tail, sp.size * 0.6,
          mix(col, core, 0.5), fa * hk * 0.8, true, 1, 0.7);
      }
      if (hk > 0.4) {
        // 还炽热时是发光的岩浆团
        s.disc(x, y, sp.size * (0.55 + 0.45 * hk), mix(col, core, 0.5), fa * hk * 0.85, 0.5, true);
      } else {
        // 冷却后变成暗色岩块；还在火球里时先不画，避免像黑点
        const near = Math.hypot(x - GX, y - GY) < R * 0.95 && fireHeat > 0.2;
        if (!near) s.disc(x, y, sp.size * 0.72, rock, fa * 0.6, 0.5, false);
      }
    });

    // 6) 余烬：顺着喷口上升
    eachParticle(c.embers, t, (em, st) => {
      const a = (1 - st.age) * 0.85;
      if (a <= 0.01) return;
      const x = GX + st.x, y = GY + st.y;
      s.glow(x, y, em.size * 2.4, mix(col, core, 0.55), a * 0.75, 1.6);
      s.line(x, y, x - em.vx * 0.02, y - em.vy * 0.02, em.size * 0.5, core, a * 0.5, true, 0.9, 0.6);
    });

    // 6b) 高温火星：更短更快的拖尾颗粒，落在火球外围
    eachParticle(c.sparks, t, (sp, st) => {
      const a = (1 - st.age) * 0.9;
      if (a <= 0.01) return;
      const x = GX + st.x, y = GY + st.y;
      s.line(x, y, x - sp.vx * 0.026, y - sp.vy * 0.026, 0.024,
        mix(seam, core, 0.55), a * 0.9, true, 0.9, 0.5);
      s.glow(x, y, sp.size * 2.1, core, a * 0.45, 1.6);
    });

    // 6c) 火山灰：爆发后从上方缓缓飘落、翻转
    eachParticle(c.ash, t, (af, st) => {
      const a = Math.sin(Math.PI * st.age) * 0.5;
      if (a <= 0.01) return;
      const x = GX + st.x, y = GY + st.y;
      const hot = Math.max(0, 1 - st.age * 3.4);
      const cc = mix(scale(rock, 0.55), mix(seam, core, 0.35), hot * 0.8);
      const cs = Math.cos(st.rot), sn = Math.sin(st.rot);
      s.over(x, y, cc, a);
      s.over(x + cs * af.size, y + sn * af.size * 0.5, scale(cc, 0.72), a * 0.7);
      if (hot > 0.1) s.add(x, y, seam, a * hot * 0.3);
    });

    // 7) 喷口辉光与开场预热：保证第一帧就有微光
    const ventFlick = 0.85 + 0.15 * c.rngAt(frame * 17 + 5).next();
    const vent = (0.12 * (1 - smoothstep(0.6, 0.92, t)) +
      pulse(t, 0.1, 0.16, 0.18, 0.3) * 0.85) * ventFlick;
    if (vent > 0.01) {
      s.glow(GX, GY, 0.42, mix(col, core, 0.35), vent, 1.7);
      s.glow(GX, GY, 0.2, seam, vent * 0.5, 1.8);
      // 喷口周围贴地的一圈熔光
      s.ring(GX, GY, 0.2 + 0.05 * Math.sin(t * TAU), 0.02, seam, vent * 0.35, 0.9, true);
    }
    if (vent > 0.5) s.glint(GX, GY, 0.35, core, (vent - 0.5) * 0.9, t * 2, 0.1);
  },
});

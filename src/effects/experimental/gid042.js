import { defineEffect, TAU, ease, smoothstep, clamp, spawn, eachParticle, ramp, mix, scale, boltPath, drawBolt } from '../../core/index.js';

// GID-042 殉爆连锁：中心大爆后，周围目标按种子决定的顺序逐个殉爆，像弹药库连锁引爆
export default defineEffect({
  id: 'exp.042',
  name: 'GID-042 殉爆连锁',
  category: 'experimental',
  desc: '中心先大爆，随后周围数处目标按种子顺序错峰殉爆，火球、小冲击环与火星连环扩散',
  loop: false,
  frames: 28,
  fps: 15,
  params: {
    color: '#ff9636', core: '#fff2c8', smoke: '#443a32', shock: '#ffc27a', debris: '#4a3b33',
    sites: 5, spread: 0.58, radius: 0.55, sparks: 30, debrisCount: 20, smokeAmount: 0.7,
  },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'smoke', label: '烟色', type: 'color' },
    { key: 'debris', label: '破片色', type: 'color' },
    { key: 'shock', label: '冲击波色', type: 'color' },
    { key: 'sites', label: '连锁点', type: 'int', min: 3, max: 6, step: 1 },
    { key: 'spread', label: '分布半径', type: 'range', min: 0.35, max: 0.78, step: 0.01 },
    { key: 'radius', label: '中心威力', type: 'range', min: 0.3, max: 0.8, step: 0.01 },
    { key: 'sparks', label: '火星数', type: 'range', min: 0, max: 40, step: 1 },
    { key: 'debrisCount', label: '破片数', type: 'range', min: 0, max: 40, step: 1 },
    { key: 'smokeAmount', label: '烟量', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.2 },
  init(c) {
    const r = c.fork('layout');
    c.blobs = [];
    for (let i = 0; i < 8; i++) {
      c.blobs.push({
        a: (i / 8) * TAU + r.range(-0.3, 0.3),
        d: r.range(0.16, 0.6), size: r.range(0.34, 0.56),
      });
    }
    const n = clamp(Math.round(c.p.sites), 3, 6);
    c.sites = [];
    const off = r.range(0, TAU);
    for (let i = 0; i < n; i++) {
      const a = off + (i / n) * TAU + r.range(-0.34, 0.34);
      const dist = c.p.spread * r.range(0.74, 1.02);
      c.sites.push({
        x: Math.cos(a) * dist, y: Math.sin(a) * dist, a,
        delay: 0.1 + i * 0.082 + r.range(0, 0.035),
        size: r.range(0.2, 0.29), rot: r.angle(), seed: r.range(0, 20),
      });
    }
    c.chunks = spawn(c.fork('chunks'), Math.max(0, Math.round(c.p.debrisCount)), (rg) => {
      const a = rg.angle(), v = rg.range(0.9, 1.9);
      return {
        delay: rg.range(0.03, 0.12), life: rg.range(0.45, 0.8),
        x: Math.cos(a) * 0.04, y: Math.sin(a) * 0.04,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.12,
        drag: rg.range(2.2, 3.4), g: rg.range(0.5, 0.9),
        size: rg.range(0.028, 0.062), rot: rg.angle(), spin: rg.range(-8, 8), hot: rg.range(0.5, 1),
      };
    });
    // 火星：中心一份，每个连锁点再分一份，延迟包含各自引爆时刻
    c.sparks = [];
    const per = Math.max(0, Math.round(c.p.sparks / (n + 1)));
    const addSparks = (rg, x, y, baseDelay, count) => {
      for (let j = 0; j < count; j++) {
        const a = rg.angle(), v = rg.range(0.8, 1.9);
        c.sparks.push({
          delay: baseDelay + rg.range(0.01, 0.07), life: rg.range(0.2, 0.38),
          x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          drag: rg.range(2.4, 4), g: 0.25, size: rg.range(0.012, 0.028),
        });
      }
    };
    addSparks(c.fork('sp0'), 0, 0, 0.02, per);
    c.sites.forEach((st, i) => addSparks(c.fork('sp' + (i + 1)), st.x, st.y, st.delay, per));

    c.smokePuffs = [];
    const rsm = c.fork('smoke');
    for (let i = 0; i < 8; i++) {
      c.smokePuffs.push({
        x: rsm.range(-0.18, 0.18), y: rsm.range(-0.14, 0.14),
        delay: rsm.range(0.16, 0.32), life: rsm.range(0.5, 0.68),
        rise: rsm.range(0.3, 0.72), size: rsm.range(0.17, 0.3),
        seed: rsm.range(0, 30), drift: rsm.range(-0.12, 0.12),
      });
    }
    c.sites.forEach((st, i) => {
      for (let k = 0; k < 2; k++) {
        c.smokePuffs.push({
          x: st.x + rsm.range(-0.06, 0.06), y: st.y + rsm.range(-0.06, 0.06),
          delay: st.delay + 0.07 + k * 0.05, life: rsm.range(0.35, 0.5),
          rise: rsm.range(0.22, 0.45), size: rsm.range(0.1, 0.18),
          seed: rsm.range(0, 30), drift: rsm.range(-0.08, 0.08),
        });
      }
    });
    c.embers = spawn(c.fork('ember'), 10, (rg) => ({
      delay: rg.range(0.3, 0.55), life: rg.range(0.22, 0.36),
      x: rg.range(-0.2, 0.2), y: rg.range(-0.06, 0.08),
      vx: rg.range(-0.12, 0.12), vy: rg.range(-0.65, -0.3), drag: 1.2,
      size: rg.range(0.012, 0.024),
    }));
    // 每个殉爆点各自抛出的碎屑，补足"逐个炸开"的层次
    c.siteDebris = [];
    c.sites.forEach((st, i) => {
      const rg = c.fork('sdeb' + i);
      for (let j = 0; j < 6; j++) {
        const a = rg.angle(), v = rg.range(0.5, 1.15);
        c.siteDebris.push({
          delay: st.delay + rg.range(0.01, 0.06), life: rg.range(0.28, 0.5),
          x: st.x, y: st.y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.08,
          drag: rg.range(2, 3.2), g: rg.range(0.5, 0.9),
          size: rg.range(0.016, 0.038), rot: rg.angle(), spin: rg.range(-9, 9), hot: rg.range(0.55, 1),
        });
      }
    });
    // 各殉爆点飘出的余烬
    c.siteEmbers = [];
    c.sites.forEach((st, i) => {
      const rg = c.fork('semb' + i);
      for (let j = 0; j < 3; j++) {
        c.siteEmbers.push({
          delay: st.delay + rg.range(0.08, 0.24), life: rg.range(0.18, 0.3),
          x: st.x + rg.range(-0.04, 0.04), y: st.y + rg.range(-0.03, 0.03),
          vx: rg.range(-0.1, 0.1), vy: rg.range(-0.5, -0.22), drag: 1.2,
          size: rg.range(0.01, 0.02),
        });
      }
    });
  },
  render(c) {
    const { s, t, p, noise, frame } = c;
    const col = c.color('color'), core = c.color('core'), deb = c.color('debris');
    const smokeCol = c.color('smoke'), shockCol = c.color('shock');
    const R = clamp(p.radius, 0.15, 0.9);
    const grow = ease.outCubic(clamp(t / 0.45));
    const F = R * (0.34 + 0.66 * grow);
    const heatC = 1 - smoothstep(0.12, 0.62, t);

    // 1) 烟：先画底层，中心与各殉爆点各自冒烟
    const sm = clamp(p.smokeAmount, 0, 1);
    if (sm > 0) {
      for (const pf of c.smokePuffs) {
        const la = clamp((t - pf.delay) / pf.life);
        if (la <= 0 || la >= 1) continue;
        const out = ease.outCubic(la);
        const rr = pf.size * (0.5 + 1.1 * out);
        const x = pf.x + pf.drift * out;
        const y = pf.y - pf.rise * out * 0.85;
        const a = sm * clamp(la / 0.18) * Math.pow(1 - la, 1.3) * 0.6;
        if (a <= 0.004) continue;
        s.puff(x, y, rr, scale(smokeCol, 0.72), a, 0.4, pf.seed, 0.25);
        s.puff(x + rr * 0.22, y - rr * 0.12, rr * 0.68, smokeCol, a * 0.72, 0.4, pf.seed + 5, 0.25);
      }
    }

    // 2) 所有火球先累加到一张热度场，统一色带映射，避免各画各的发灰
    const blobGlow = (cx, cy, rad, rot, amount) => {
      s.heatGlow(cx, cy, rad * 0.8, amount * 0.8, 1.5);
      for (let i = 0; i < c.blobs.length; i++) {
        const b = c.blobs[i], a = b.a + rot;
        s.heatGlow(cx + Math.cos(a) * b.d * rad, cy + Math.sin(a) * b.d * rad, b.size * rad, amount, 1.5);
      }
    };
    if (heatC > 0.01) blobGlow(0, 0, F, 0, heatC * 0.42);
    for (let i = 0; i < c.sites.length; i++) {
      const st = c.sites[i];
      const la = (t - st.delay) / 0.4;
      if (!(la > 0 && la < 1)) continue;
      const h = (1 - smoothstep(0.38, 0.98, la)) * 1.0;
      const rr = st.size * (0.3 + 0.7 * ease.outCubic(clamp(la / 0.7)));
      if (h > 0.01) blobGlow(st.x, st.y, rr, st.rot, h * 0.36);
    }
    const fire = ramp([
      [0, scale(col, 0.32), 0],
      [0.17, scale(col, 0.55), 0.75],
      [0.43, col, 1],
      [0.72, mix(col, core, 0.6), 1],
      [1, core, 1],
    ]);
    s.emit(fire);

    // 3) 冲击波：中心大环 + 每个殉爆点的小环
    const sr = (t - 0.03) / 0.5;
    if (sr > 0 && sr < 1) {
      const rr = clamp(R + 0.28, 0.45, 0.94) * (0.1 + 0.9 * ease.outCubic(clamp(sr)));
      const a = (1 - smoothstep(0.3, 1, sr)) * 0.75;
      const w = 0.09 * (1 - 0.55 * sr);
      if (a > 0.01) {
        s.ring(0, 0, rr, w * 1.7, shockCol, a * 0.4, 1);
        s.ring(0, 0, rr, w, shockCol, a * 0.8, 0.8);
        s.ring(0, 0, rr * 0.92, w * 0.35, core, a * 0.5, 0.7);
      }
    }
    for (let i = 0; i < c.sites.length; i++) {
      const st = c.sites[i];
      const la = (t - st.delay) / 0.4;
      if (!(la > 0 && la < 1)) continue;
      const sr2 = clamp(la / 0.6);
      const rr = st.size * (0.6 + 2.2 * ease.outCubic(sr2));
      const a = (1 - smoothstep(0.3, 0.82, la)) * 0.45;
      if (a > 0.01 && rr > 0.02) s.ring(st.x, st.y, rr, 0.04, shockCol, a, 0.9);
    }

    // 4) 中心破片
    eachParticle(c.chunks, t, (ch, st) => {
      const fa = 1 - smoothstep(0.76, 1, st.age);
      if (fa <= 0.01) return;
      const hk = Math.max(0, 1 - st.age * 2.1) * ch.hot;
      const cc = mix(deb, mix(col, core, Math.min(1, hk * 0.8)), Math.min(1, hk * 1.3));
      const tail = 0.15 * (1 - st.age);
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
    });

    // 4b) 各殉爆点的碎屑：更小、更碎，带一点余温
    eachParticle(c.siteDebris, t, (ch, st) => {
      const fa = 1 - smoothstep(0.7, 1, st.age);
      if (fa <= 0.01) return;
      const hk = Math.max(0, 1 - st.age * 2.4) * ch.hot;
      const cc = mix(scale(deb, 0.8), mix(col, core, Math.min(1, hk * 0.8)), Math.min(1, hk * 1.2));
      const cs = Math.cos(st.rot), sn = Math.sin(st.rot);
      s.over(st.x, st.y, cc, fa * 0.9);
      s.over(st.x + cs * ch.size * 0.7, st.y + sn * ch.size * 0.7, scale(cc, 0.7), fa * 0.75);
      if (hk > 0.12) s.add(st.x, st.y, col, hk * fa * 0.3);
    });

    // 5) 火星
    eachParticle(c.sparks, t, (sp, st) => {      const a = (1 - st.age) * 0.95;
      if (a <= 0.01) return;
      s.line(st.x, st.y, st.x - sp.vx * 0.032, st.y - sp.vy * 0.032, 0.028,
        mix(col, core, 0.55), a, true, 0.9, 0.5);
      s.glow(st.x, st.y, sp.size * 2, core, a * 0.45, 1.6);
    });

    // 6) 引信电弧：从上一处爆点跳到下一处，交代连锁路径
    for (let i = 0; i < c.sites.length; i++) {
      const st = c.sites[i];
      const fl = t - (st.delay - 0.07);
      if (!(fl > 0 && fl < 0.09)) continue;
      const prev = i === 0 ? [0, 0] : [c.sites[i - 1].x, c.sites[i - 1].y];
      const a = (1 - fl / 0.09) * 0.9;
      const rg = c.rngAt(i * 131 + frame * 7 + 3);
      drawBolt(s, boltPath(rg, prev[0], prev[1], st.x, st.y, 0.18, 3), 0.04, col, core, a);
    }

    // 7) 白闪：中心开场一次，每个连锁点引爆时各闪一下
    const cf = 1 - smoothstep(0, 0.12, t);
    if (cf > 0.01) {
      s.glow(0, 0, F * 1.5, core, cf * 0.7, 1.6);
      s.glow(0, 0, F * 0.68, core, cf * 0.9, 2);
      s.glint(0, 0, F * 0.95, core, cf * 0.7, t * 2, 0.1);
    }
    for (let i = 0; i < c.sites.length; i++) {
      const st = c.sites[i];
      const la = t - st.delay;
      if (!(la > 0 && la < 0.12)) continue;
      const a = 1 - la / 0.12;
      s.glow(st.x, st.y, st.size * 1.9, core, a * 0.5, 1.6);
      s.glow(st.x, st.y, st.size * 0.8, core, a * 0.75, 2);
      s.glint(st.x, st.y, st.size * 1.1, core, a * 0.5, i + t * 2, 0.12);
    }

    // 8) 后期余烬
    eachParticle(c.embers, t, (em, st) => {
      const a = (1 - st.age) * 0.75;
      if (a <= 0.01) return;
      s.glow(st.x, st.y, em.size * 2.2, mix(col, core, 0.6), a * 0.65, 1.6);
      s.line(st.x, st.y, st.x - em.vx * 0.02, st.y - em.vy * 0.02, em.size * 0.5,
        core, a * 0.4, true, 0.9, 0.6);
    });
    eachParticle(c.siteEmbers, t, (em, st) => {
      const a = (1 - st.age) * 0.7;
      if (a <= 0.01) return;
      s.glow(st.x, st.y, em.size * 2.2, mix(col, core, 0.55), a * 0.6, 1.6);
      s.line(st.x, st.y, st.x - em.vx * 0.018, st.y - em.vy * 0.018, em.size * 0.45,
        core, a * 0.38, true, 0.9, 0.6);
    });

    // 8b) 每个殉爆点腾起的贴地尘团：与中心的大烟团形成大小对比
    if (sm > 0.01) {
      for (let i = 0; i < c.sites.length; i++) {
        const st = c.sites[i];
        const la = (t - st.delay) / 0.6;
        if (!(la > 0.02 && la < 1)) continue;
        const a = Math.sin(Math.PI * la) * 0.34 * sm;
        if (a <= 0.01) continue;
        const rr = st.size * (0.5 + 1.05 * ease.outCubic(clamp(la)));
        for (let k = 0; k < 2; k++) {
          const ang = i * 2.1 + k * Math.PI + la * 2.4;
          const d = rr * (0.75 + 0.35 * k);
          s.puff(st.x + Math.cos(ang) * d, st.y + Math.sin(ang) * d * 0.5 + 0.02,
            rr * (0.7 + 0.2 * k), scale(smokeCol, 0.7 - k * 0.12), a * (0.7 - k * 0.25),
            0.5, st.seed + k * 3.3, 0.35);
        }
      }
    }

    // 9) 殉爆点冷却后的焦痕：让连锁路径留在地面上
    for (let i = 0; i < c.sites.length; i++) {
      const st = c.sites[i];
      const la = (t - st.delay) / 0.72;
      if (!(la > 0.08 && la < 1)) continue;
      const flick = 0.82 + 0.18 * c.rngAt(frame * 13 + i * 7 + 3).next();
      const a = smoothstep(0.08, 0.4, la) * (1 - smoothstep(0.62, 1, la)) * 0.3 * flick;
      if (a <= 0.008) continue;
      s.disc(st.x, st.y, st.size * (0.38 + 0.16 * la), scale(deb, 0.42), a, 0.8, false);
      s.ring(st.x, st.y, st.size * (0.42 + 0.2 * la), 0.012, scale(col, 0.5), a * 0.5, 0.8, true);
      // 焦痕中心未熄的余火
      if (flick > 0.93) s.glow(st.x, st.y, st.size * 0.55, mix(col, core, 0.4), a * 0.5, 1.8);
    }
  },
});

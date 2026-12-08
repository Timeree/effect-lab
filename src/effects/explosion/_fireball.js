// 火焰爆炸的公共画法（fire / chain / nuke.blast 共用）
//   makeFireball(c, label)  用种子生成团块与火星
//   drawFireball(c, fb, x, y, R, t, phase)  phase 0 = 烟，1 = 火 + 白闪 + 火星（多个火球同屏时先画完烟再画火）
import { smoothstep, ease, ramp, mix, scale, spawn, eachParticle } from '../../core/index.js';

export function makeFireball(c, label = 'fire', puffs = 14) {
  const r = c.fork(label);
  return {
    puffs: spawn(r, puffs, (r, i) => ({
      a: i === 0 ? 0 : r.angle(),
      d: i === 0 ? 0 : r.range(0.3, 0.9),
      w: r.range(0.3, 0.5),
      seed: r.next() * 20,
    })),
    sparks: spawn(c.fork(label + '-sparks'), Math.round(c.p.sparks), (r) => {
      const a = r.angle(), v = r.range(2.6, 4.4);
      return { delay: r.range(0, 0.14), life: r.range(0.4, 0.75), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3.2 };
    }),
  };
}

export function fireRamp(col, core) {
  return ramp([[0, scale(col, 0.3), 0], [0.16, scale(col, 0.6), 0.95], [0.4, col, 1], [0.68, mix(col, core, 0.6), 1], [1, core, 1]]);
}

export function drawFireball(c, fb, ox, oy, R, t, phase) {
  if (t <= 0 || t >= 1) return;
  const { s, p, noise } = c;
  const col = c.color('color'), core = c.color('core'), smokeCol = c.color('smoke');
  const grow = ease.outCubic(Math.min(1, t / 0.5));
  const cool = smoothstep(0.24, 0.86, t);
  const fade = 1 - smoothstep(0.6, 1, t);
  const smoke = p.style === 'clean' ? 0 : p.smokeAmount;

  if (phase === 0) {
    if (smoke <= 0) return;
    const sa = smoke * smoothstep(0.1, 0.42, t) * fade;
    for (const pf of fb.puffs) {
      const d = R * pf.d * (0.35 + 0.8 * grow);
      const x = ox + Math.cos(pf.a) * d, y = oy + Math.sin(pf.a) * d;
      const rr = R * pf.w * (0.6 + 0.7 * grow) * (1 + 0.3 * cool);
      s.puff(x, y, rr, scale(smokeCol, 0.7), sa * 0.9, p.rough * 0.6, pf.seed, 0.2);
      s.puff(x - rr * 0.15, y - rr * 0.17, rr * 0.7, scale(smokeCol, 1.15), sa * 0.8, p.rough * 0.6, pf.seed + 3, 0.2);
    }
    return;
  }

  if (phase === 2) {
    // 火星：画在色带之后，才不会被火球盖住
    eachParticle(fb.sparks, t, (sp, st) => {
      const x = ox + st.x * R, y = oy + st.y * R, a = (1 - st.age * st.age) * fade;
      s.line(x, y, x - sp.vx * 0.2 * R, y - sp.vy * 0.2 * R, 0.07, mix(core, col, st.age), a, true, 0.55);
      s.add(x, y, core, a);
    });
    return;
  }

  // 火：团块累加热度 → 噪声打碎并逐渐蚀穿 → 色带
  const heat = 1 - cool * 0.75;
  s.heatGlow(ox, oy, R * 0.85 * (0.45 + 0.55 * grow), 0.9 * (1 - smoothstep(0.08, 0.62, t)), 0.9);
  for (const pf of fb.puffs) {
    const d = R * pf.d * (0.25 + 0.75 * grow);
    s.heatGlow(ox + Math.cos(pf.a) * d, oy + Math.sin(pf.a) * d, R * pf.w * (0.55 + 0.8 * grow) * (1 - 0.15 * cool), 0.8 * heat * fade, 1.0);
  }
  const F = s.field(), k = 3.6 / R, erode = 0.1 + 0.5 * cool;
  s.each((x, y, px, py) => {
    const i = py * s.w + px;
    if (F[i] <= 0) return;
    const n = noise.fbm2((x - ox) * k + 7, (y - oy) * k + 3 - t * 1.6, 3);
    F[i] = Math.max(0, F[i] * (0.4 + 1.25 * n) - erode) * 1.4;
  });
  const fl = Math.max(0, 1 - t / 0.16);
  if (fl > 0) {
    s.glow(ox, oy, R * 1.5, core, fl * 3, 0.7);
    s.ring(ox, oy, R * (0.5 + 1.0 * ease.outCubic(t / 0.3)), R * 0.09, mix(core, col, 0.5), 0.9 * (1 - smoothstep(0.1, 0.3, t)), 0.6);
  }
}

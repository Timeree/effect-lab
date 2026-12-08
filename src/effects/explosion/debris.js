import { defineEffect, ease, smoothstep, mix, scale, spawn, eachParticle } from '../../core/index.js';

// 碎片爆炸：小闪光 + 带自转的碎片向外飞散，由炽热冷却成暗色，中心有烟尘
export default defineEffect({
  id: 'explosion.debris',
  name: '碎片爆炸',
  category: 'explosion',
  desc: '小闪光后碎片带自转向外飞散，由炽热逐渐冷却，中心留下烟尘',
  fps: 16,
  frames: 18,
  params: { color: '#ff9a3c', core: '#fff0c0', debris: '#3b3230', smoke: '#5a5048', count: 28, velocity: 1, smokeAmount: 0.8, radius: 0.5 },
  schema: [
    { key: 'color', label: '炽热色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'debris', label: '碎片色', type: 'color' },
    { key: 'smoke', label: '烟尘色', type: 'color' },
    { key: 'count', label: '碎片数', type: 'range', min: 4, max: 60, step: 1 },
    { key: 'velocity', label: '飞散速度', type: 'range', min: 0.3, max: 2, step: 0.01 },
    { key: 'smokeAmount', label: '烟量', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'radius', label: '闪光大小', type: 'range', min: 0.2, max: 0.9, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.15 },
  init(c) {
    c.chunks = spawn(c.rng, Math.round(c.p.count), (r) => {
      const a = r.angle(), v = r.range(1.1, 3.2) * c.p.velocity;
      return {
        delay: r.range(0, 0.1), life: r.range(0.55, 1), x: Math.cos(a) * 0.05, y: Math.sin(a) * 0.05,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: r.range(2, 3.6), size: r.range(0.045, 0.1),
        rot: r.angle(), spin: r.range(-9, 9), hot: r.range(0.4, 1),
      };
    });
    c.puffs = spawn(c.fork('smoke'), 7, (r) => ({ a: r.angle(), d: r.range(0.05, 0.45), w: r.range(0.22, 0.36), seed: r.next() * 9 }));
    // 飘散的细尘与未燃尽余烬
    c.dust = spawn(c.fork('dust'), 14, (r) => ({
      a: r.angle(), d: r.range(0.08, 0.45), v: r.range(0.2, 0.65), delay: r.range(0.05, 0.35),
      sz: r.range(0.014, 0.032), ph: r.range(0, 6), hot: r.next(),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), deb = c.color('debris'), smokeCol = c.color('smoke');
    const out = ease.outCubic(Math.min(1, t / 0.3));
    const fade = 1 - smoothstep(0.6, 1, t);
    const flash = Math.max(0, 1 - t / 0.18);
    const R = p.radius;
    const fr = c.rngAt(c.frame);
    if (p.smokeAmount > 0) {
      const sa = p.smokeAmount * smoothstep(0.08, 0.3, t) * fade * 0.75;
      for (const pf of c.puffs) {
        const d = R * pf.d * (0.3 + 0.9 * out);
        const rr = R * pf.w * (0.5 + 0.8 * out);
        const x = Math.cos(pf.a) * d, y = Math.sin(pf.a) * d;
        s.puff(x, y, rr, scale(smokeCol, 0.75), sa, 0.3, pf.seed, 0.2);
        s.puff(x - rr * 0.15, y - rr * 0.16, rr * 0.7, smokeCol, sa * 0.8, 0.3, pf.seed + 4, 0.2);
      }
    }
    // 中心火球
    const heat = Math.pow(1 - smoothstep(0, 0.45, t), 1.5);
    if (heat > 0) {
      s.heatGlow(0, 0, R * (0.4 + 0.6 * out), heat * 1.3, 1.3);
      s.emit((v, o) => { const k = Math.min(1, v); o[0] = col[0] + (core[0] - col[0]) * k; o[1] = col[1] + (core[1] - col[1]) * k; o[2] = col[2] + (core[2] - col[2]) * k; o[3] = Math.min(1, v * 1.6); });
    }
    if (flash > 0) s.glow(0, 0, R * 1.3, core, flash, 1.4);
    // 延迟扩散的尘环
    if (t > 0.14 && t < 0.85) {
      const u = (t - 0.14) / 0.71, rr = R * (0.35 + 1.0 * ease.outCubic(u));
      s.ring(0, 0, rr, 0.018, scale(smokeCol, 1.2), Math.pow(1 - u, 1.8) * 0.26 * fade, 0.8, false);
    }
    // 飘散的细尘与余烬碎光
    for (const du of c.dust) {
      const age = Math.max(0, (t - du.delay) / (1 - du.delay));
      if (age <= 0 || age >= 1) continue;
      const d = R * (du.d + du.v * ease.outQuad(age));
      const x = Math.cos(du.a) * d, y = Math.sin(du.a) * d;
      const a = smoothstep(0, 0.12, age) * (1 - age) * 0.55;
      const hot = Math.max(0, 1 - age * 2.6) * du.hot;
      const cc = mix(smokeCol, mix(col, core, hot * 0.6), Math.min(1, hot * 1.2));
      s.rect(x, y, du.sz, du.sz * 0.85, cc, a * (0.6 + 0.4 * Math.sin(age * 16 + du.ph)));
    }
    // 碎片：3×3 采样点拼出旋转的小方块
    eachParticle(c.chunks, t, (ch, st) => {
      const a = 1 - smoothstep(0.72, 1, st.age);
      const hk = Math.max(0, 1 - st.age * 2.4) * ch.hot;
      const cc = mix(deb, mix(col, core, hk * 0.7), Math.min(1, hk * 1.4));
      const tail = 0.12 * (1 - st.age);
      if (hk > 0.05) s.line(st.x, st.y, st.x - ch.vx * tail, st.y - ch.vy * tail, st.size * 0.6, col, a * hk * 0.9, true, 1);
      const cs = Math.cos(st.rot), sn = Math.sin(st.rot), q = st.size * 0.7;
      for (let u = -1; u <= 1; u++) {
        for (let v = -1; v <= 1; v++) {
          const lx = u * q, ly = v * q;
          s.over(st.x + lx * cs - ly * sn, st.y + lx * sn + ly * cs, cc, a);
        }
      }
    });
  },
});

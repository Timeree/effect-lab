import { defineEffect, TAU, ease, smoothstep, pulse, mix, scale, spawn, eachParticle, boltPath } from '../../core/index.js';

// 地面爆裂：放射状地裂（暗色裂纹 + 逐渐冷却的炽热辉光）、中心喷发的火与飞散的石块，
// 裂纹尖端闪烁的余烬、扩散的地面冲击环、上升的尘柱与四溅火星
export default defineEffect({
  id: 'explosion.ground',
  name: '地面爆裂',
  category: 'explosion',
  desc: '俯视地面爆裂：放射状裂纹带炽热辉光并逐渐冷却，中心喷火，石块与火星飞散，尘柱上升',
  fps: 16,
  frames: 18,
  params: { color: '#ff8a2a', core: '#fff3c4', crack: '#17110f', cracks: 7, radius: 0.8, rocks: 12, sparks: 16 },
  schema: [
    { key: 'color', label: '炽热色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'crack', label: '裂纹色', type: 'color' },
    { key: 'cracks', label: '裂纹数', type: 'range', min: 3, max: 14, step: 1 },
    { key: 'radius', label: '范围', type: 'range', min: 0.4, max: 0.95, step: 0.01 },
    { key: 'rocks', label: '石块数', type: 'range', min: 0, max: 30, step: 1 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.15 },
  init(c) {
    const n = Math.round(c.p.cracks), r = c.rng;
    c.cracks = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r.range(-0.25, 0.25);
      const len = c.p.radius * r.range(0.6, 1.1);
      const main = boltPath(r, 0, 0, Math.cos(a) * len, Math.sin(a) * len, 0.2, 3);
      c.cracks.push(main);
      // 分叉
      const k = r.int(3, main.length - 2), b = r.range(-0.9, 0.9), bl = len * r.range(0.25, 0.45);
      const ba = Math.atan2(main[k][1], main[k][0]) + b;
      c.cracks.push(boltPath(r, main[k][0], main[k][1], main[k][0] + Math.cos(ba) * bl, main[k][1] + Math.sin(ba) * bl, 0.25, 2));
    }
    c.rocks = spawn(c.fork('rocks'), Math.round(c.p.rocks), (r) => {
      const a = r.angle(), v = r.range(1.2, 2.8);
      return { delay: r.range(0.04, 0.2), life: r.range(0.5, 0.9), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.6, size: r.range(0.03, 0.06), hot: r.next() };
    });
    // 四溅的炽热火星：短拖尾 + 明灭
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => {
      const a = r.angle(), v = r.range(1.0, 2.6);
      return {
        delay: r.range(0.03, 0.24), life: r.range(0.32, 0.65), x: 0, y: 0,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.4, g: 0.25,
        tw: r.range(8, 18), ph: r.range(0, TAU),
      };
    });
    // 上升的尘柱
    c.dust = spawn(c.fork('dust'), 7, (r) => ({ a: r.angle(), d: r.range(0.1, 0.4), w: r.range(0.14, 0.24), delay: r.range(0.08, 0.3), seed: r.range(0, 12) }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), crackCol = c.color('crack');
    const out = ease.outCubic(Math.min(1, t / 0.3));
    const fade = 1 - smoothstep(0.65, 1, t);
    const heat = Math.max(0, 1 - t / 0.75);
    const fr = c.rngAt(c.frame);
    // 裂纹向外延伸：暗色打底，叠一层炽热辉光；尖端余烬逐帧明灭
    for (const pts of c.cracks) {
      const vis = Math.floor(out * (pts.length - 1) + 0.5);
      for (let i = 1; i <= vis; i++) {
        const a = pts[i - 1], b = pts[i];
        const w = 0.075 * (1 - i / pts.length) + 0.03;
        s.line(a[0], a[1], b[0], b[1], w, crackCol, 0.9 * fade, false, 0, 0);
        if (heat > 0) {
          const flick = 0.8 + 0.2 * Math.sin(t * 40 + i * 1.7 + fr.next());
          s.line(a[0], a[1], b[0], b[1], w * 0.5, mix(col, core, heat * 0.6), heat * fade * flick, true, 0, 0);
        }
      }
      if (vis > 0 && heat > 0.1) {
        const tip = pts[vis], ta = heat * fade * (0.5 + 0.5 * fr.next());
        s.glow(tip[0], tip[1], 0.055, mix(col, core, 0.5), ta, 2);
        if (fr.next() > 0.55) s.glint(tip[0], tip[1], 0.04, core, ta * 0.7, fr.next() * Math.PI);
      }
    }
    // 地面冲击环：快速扩散 + 一道延迟的次级尘环
    if (t > 0.06 && t < 0.9) {
      const u = Math.min(1, (t - 0.06) / 0.6), rr = p.radius * (0.3 + 0.85 * ease.outCubic(u));
      s.ring(0, 0, rr, 0.03 + 0.03 * u, mix(col, core, 0.25), Math.pow(1 - u, 1.7) * 0.4 * fade, 0.75);
      const u2 = Math.min(1, Math.max(0, (t - 0.2) / 0.66));
      if (u2 > 0) {
        const rr2 = p.radius * (0.35 + 1.05 * ease.outQuad(u2));
        s.ring(0, 0, rr2, 0.014, scale(crackCol, 1.4), Math.pow(1 - u2, 1.9) * 0.3 * fade, 0.85, false);
      }
    }
    // 中心喷发的火
    const fire = Math.pow(1 - smoothstep(0, 0.55, t), 1.3);
    if (fire > 0) {
      s.heatGlow(0, 0, 0.42 * (0.4 + 0.6 * out), fire * 1.4, 1.2);
      s.emit((v, o) => { const k = Math.min(1, v); o[0] = col[0] + (core[0] - col[0]) * k; o[1] = col[1] + (core[1] - col[1]) * k; o[2] = col[2] + (core[2] - col[2]) * k; o[3] = Math.min(1, v * 1.8); });
      const fl = Math.max(0, 1 - t / 0.15);
      if (fl > 0) s.glow(0, 0, 0.6, core, fl, 1.4);
    }
    // 上升尘柱：被火光照亮的烟尘
    for (const du of c.dust) {
      const age = Math.max(0, (t - du.delay) / (1 - du.delay));
      if (age <= 0) continue;
      const a = smoothstep(0, 0.15, age) * (1 - smoothstep(0.4, 0.95, age)) * 0.6;
      const drift = (noise.n2(du.seed, t * 2) - 0.5) * 0.06;
      s.puff(Math.cos(du.a) * du.d * (0.4 + 0.6 * out) + drift, Math.sin(du.a) * du.d * (0.4 + 0.6 * out) - age * 0.22, du.w * (0.5 + 0.8 * age), '#6a625a', a, 0.45, du.seed, 0.35);
      if (fire > 0.05) s.glow(Math.cos(du.a) * du.d, Math.sin(du.a) * du.d, du.w * 1.2, col, a * fire * 0.2, 2);
    }
    // 石块
    eachParticle(c.rocks, t, (rk, st) => {
      const a = 1 - smoothstep(0.75, 1, st.age);
      const hk = Math.max(0, 1 - st.age * 3) * rk.hot;
      const cc = mix(crackCol, mix(col, core, hk * 0.5), hk);
      s.rect(st.x, st.y, rk.size, rk.size * 0.8, cc, a);
      s.rect(st.x - rk.size * 0.2, st.y - rk.size * 0.2, rk.size * 0.5, rk.size * 0.4, mix(cc, core, 0.25), a * 0.8);
    });
    // 火星
    eachParticle(c.sparks, t, (sp, st) => {
      const life = 1 - st.age;
      const tw = 0.4 + 0.6 * Math.sin(st.age * sp.tw + sp.ph);
      const a = Math.max(0, life) * tw * (0.5 + 0.5 * heat + 0.2);
      if (a <= 0.01) return;
      s.line(st.x, st.y, st.x - sp.vx * 0.03, st.y - sp.vy * 0.03, 0.022, mix(col, core, 0.5), a, true, 0.85);
      if (tw > 0.62) s.glint(st.x, st.y, 0.026 + 0.014 * tw, core, a, st.age * 5);
    });
  },
});

import { defineEffect, TAU, clamp, smoothstep, pulse, ease, mix, scale, ramp, spawn, eachParticle } from '../../core/index.js';

// 超新星坍缩：星尘内聚 → 核心坍缩 → 白闪 → 冲击波 + 丝状火球 → 冷却消散
// 单次爆发型：节奏 = 蓄聚(0~0.34) → 坍缩(0.34~0.48) → 白闪(0.48~0.56) → 膨胀消散(0.5~1)

export default defineEffect({
  id: 'explosion.supernova',
  name: '超新星坍缩',
  category: 'explosion',
  desc: '超新星：星尘内聚、核心坍缩、白光爆发、冲击波与丝状火球冷却消散（单次）',
  frames: 22,
  fps: 16,
  params: { color: '#ff9a4d', core: '#fff6d8', shock: '#9fd8ff', power: 1, dust: 1, sparks: 30 },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'shock', label: '冲击波色', type: 'color' },
    { key: 'power', label: '威力', type: 'range', min: 0.5, max: 1.6, step: 0.01 },
    { key: 'dust', label: '内聚星尘量', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'sparks', label: '火花数', type: 'int', min: 0, max: 60, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.25 },
  init(c) {
    c.dust = spawn(c.fork('dust'), 64, (r) => ({
      a: r.angle(), r0: r.range(0.4, 0.95), sw: r.range(1.2, 2.1), size: r.range(0.012, 0.03), b: r.range(0.4, 1),
    }));
    c.fil = spawn(c.fork('fil'), 26, (r) => ({
      a: r.angle(), len: r.range(0.45, 0.9), w: r.range(0.018, 0.045), wob: r.range(0, TAU), seg: 3 + r.int(0, 2),
    }));
    c.blobs = spawn(c.fork('blobs'), 8, (r) => ({ a: r.angle(), d: r.range(0.18, 0.42), size: r.range(0.18, 0.32), seed: r.range(0, 40) }));
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => {
      const a = r.angle(), v = r.range(1.1, 2.6);
      return { delay: r.range(0.5, 0.56), life: r.range(0.3, 0.55), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.4 };
    });
    // 爆发后冷却飘散的尘埃
    c.ash = spawn(c.fork('ash'), 20, (r) => ({
      a: r.angle(), r0: r.range(0.12, 0.5), v: r.range(0.35, 0.9), size: r.range(0.012, 0.028),
      tw: r.range(5, 11), ph: r.range(0, TAU), b: r.range(0.35, 1),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), shock = c.color('shock');
    const P = p.power;
    const fr = c.rngAt(c.frame);
    const fireRamp = ramp([
      [0, scale(col, 0.32), 0],
      [0.28, col, 0.85],
      [0.62, mix(col, core, 0.55), 1],
      [1, core, 1],
    ]);

    // 1) 内聚星尘：螺旋加速坠向核心（短拖尾，避免糊成一片）
    const eIn = clamp(t / 0.45);
    if (eIn < 1 && p.dust > 0) {
      const n = Math.round(c.dust.length * clamp(p.dust));
      for (let i = 0; i < n; i++) {
        const d = c.dust[i];
        const ee = eIn * eIn;
        const r = d.r0 * (1 - ee);
        const a = d.a + ee * d.sw * TAU;
        const ee2 = Math.max(0, eIn - 0.012) ** 2;
        const r2 = d.r0 * (1 - ee2), a2 = d.a + ee2 * d.sw * TAU;
        const al = (0.3 + 0.5 * d.b) * (1 - eIn * 0.5);
        s.line(Math.cos(a2) * r2, Math.sin(a2) * r2, Math.cos(a) * r, Math.sin(a) * r, d.size * 0.8, mix(col, core, 0.4), al, true, 0.5);
      }
      // 内爆涟漪：向核心收缩的同心环
      for (let k = 0; k < 2; k++) {
        const age = clamp(eIn * 1.4 - k * 0.22);
        if (age <= 0 || age >= 1) continue;
        s.ring(0, 0, 0.9 - 0.62 * age, 0.015, shock, 0.22 * (1 - age), 0.7);
      }
    }

    // 2) 核心：坍缩时收缩增亮、高频颤动（紧致亮球，便于读出"收缩"）
    const collapse = 1 - smoothstep(0.3, 0.48, t);
    const cb = 0.5 + 1.8 * smoothstep(0.22, 0.48, t);
    const flick = 0.78 + 0.22 * Math.sin(TAU * 9 * t);
    if (t < 0.55) {
      s.glow(0, 0, 0.06 + 0.16 * collapse, col, cb * flick * (1 - smoothstep(0.48, 0.55, t) * 0.5), 2.6);
      s.glow(0, 0, 0.03 + 0.07 * collapse, core, cb * 0.9, 2.8);
      s.disc(0, 0, 0.015 + 0.05 * collapse, core, 0.8 * (1 - smoothstep(0.5, 0.56, t)), 0.4, true);
    }

    // 3) 白闪
    const flash = pulse(0.46, 0.505, 0.58, 0.8);
    if (flash > 0.01) {
      s.glow(0, 0, 0.85 * P, core, flash * 1.1, 1.6);
      s.glow(0, 0, 0.38 * P, core, flash, 2.2);
      s.glint(0, 0, 0.5 * P * flash, core, flash);
    }

    // 4) 冲击波（主环 + 余波环）
    const ageS = clamp((t - 0.5) / 0.46);
    if (ageS > 0 && ageS < 1) {
      const r1 = (0.06 + 0.8 * ease.outCubic(ageS)) * P;
      s.ring(0, 0, r1, 0.034 - 0.018 * ageS, shock, Math.pow(1 - ageS, 1.6) * 0.65, 0.5);
      s.ring(0, 0, r1 * 0.93, 0.012, core, Math.pow(1 - ageS, 2) * 0.4, 0.5);
    }
    const ageS2 = clamp((t - 0.58) / 0.4);
    if (ageS2 > 0 && ageS2 < 1) {
      s.ring(0, 0, (0.05 + 0.6 * ease.outCubic(ageS2)) * P, 0.016, col, Math.pow(1 - ageS2, 1.8) * 0.32, 0.6);
    }

    // 5) 火球热场 → 丝状火舌叠在上层 → 团块余烬
    const eB = ease.outCubic(clamp((t - 0.5) / 0.42));
    const fade = 1 - smoothstep(0.6, 0.96, t);
    if (eB > 0 && fade > 0.01) {
      const R = 0.5 * eB * P + 0.02;
      s.eachIn(0, 0, R * 1.05, (x, y, px2, py2) => {
        const d = Math.hypot(x, y);
        if (d >= R) return;
        const n = c.noise.fbm2(x * 6 + 9, y * 6 + 3, 3);
        const h = Math.pow(1 - d / R, 0.8) * (0.35 + 1.0 * n) * fade * (0.8 + 0.8 * flash);
        if (h > 0.01) s.heatPx(px2, py2, h);
      });
      s.emit(fireRamp, true, 1.1);
      for (const f of c.fil) {
        const r1 = (0.04 + f.len * eB) * P;
        let px = Math.cos(f.a) * 0.03, py = Math.sin(f.a) * 0.03;
        const flk = 0.82 + 0.18 * Math.sin(t * 26 + f.wob + fr.next());
        for (let i = 1; i <= f.seg; i++) {
          const rr = 0.03 + (r1 - 0.03) * (i / f.seg);
          const off = Math.sin(f.wob + i * 1.7 + t * 5) * 0.035 * (i / f.seg);
          const x = Math.cos(f.a) * rr + Math.cos(f.a + Math.PI / 2) * off;
          const y = Math.sin(f.a) * rr + Math.sin(f.a + Math.PI / 2) * off;
          s.line(px, py, x, y, f.w * (1 - 0.4 * eB), mix(col, core, 0.5 * (1 - i / f.seg)), fade * 0.9 * flk, true, 0.4);
          px = x; py = y;
        }
      }
      for (const b of c.blobs) {
        const bd = b.d * eB * P;
        s.puff(Math.cos(b.a) * bd, Math.sin(b.a) * bd, b.size * (0.4 + 0.8 * eB) * P, mix(col, core, 0.25), fade * 0.28, 0.42, b.seed, 0.3, true);
      }
    }
    // 冷却尘埃：爆发后从火球中缓慢外飘、明灭渐熄
    if (p.dust > 0 && t > 0.5) {
      const nAsh = Math.round(c.ash.length * clamp(p.dust));
      const vis = smoothstep(0.52, 0.64, t) * (1 - smoothstep(0.82, 1, t));
      if (vis > 0.01) {
        for (let i = 0; i < nAsh; i++) {
          const d = c.ash[i];
          const age = clamp((t - 0.5) / 0.5);
          const rr = d.r0 + d.v * ease.outQuad(age) * P;
          const x = Math.cos(d.a) * rr, y = Math.sin(d.a) * rr;
          const tw = 0.4 + 0.6 * Math.sin(t * 24 + d.ph);
          const a = vis * d.b * tw * 0.55;
          if (a <= 0.01) continue;
          s.add(x, y, mix(scale(col, 0.7), core, 0.3), a);
          if (tw > 0.7) s.glint(x, y, d.size * 1.8, '#cfe0ff', a * 0.7, t * 4 + d.ph);
        }
      }
    }

    // 6) 火花
    eachParticle(c.sparks, t, (sp, st) => {
      const a = (1 - st.age) * fade;
      s.line(st.x, st.y, st.x - sp.vx * 0.035, st.y - sp.vy * 0.035, 0.02, mix(col, core, 0.5), a, true, 0.8);
    });

    // 7) 余烬烟 + 残留中子星
    if (t > 0.72) {
      const sm = smoothstep(0.72, 0.85, t) * (1 - smoothstep(0.9, 1, t));
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * TAU + 0.6;
        s.puff(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.18 + 0.1 * sm, '#3a3038', sm * 0.22, 0.4, i * 3.7, 0.35);
      }
    }
    const rem = smoothstep(0.8, 0.95, t);
    if (rem > 0) {
      s.glow(0, 0, 0.05, '#cfe8ff', 0.7 * rem, 2);
      s.glint(0, 0, 0.1 * rem, '#eaf4ff', rem, t * 2);
    }
  },
});

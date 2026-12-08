import { defineEffect, TAU, clamp, smoothstep, pulse, ease, mix, spawn, eachParticle, boltPath, drawBolt } from '../../core/index.js';

// 元素聚爆：冰 / 火 / 雷三系元素螺旋聚拢，对撞引发三色爆发
// 节奏 = 三臂聚拢(0~0.55) → 对撞白闪(0.55) → 三瓣冲击 + 冰晶/余烬/电弧(0.55~1)
// 增强：更亮的双描边元素流、收束环、对撞前电弧、放射光芒、彩色火花与残留涡流。

export default defineEffect({
  id: 'magic.elementburst',
  name: '元素聚爆',
  category: 'magic',
  desc: '冰火雷三系元素流螺旋聚拢对撞，引发三色冲击与混合粒子爆发（单次）',
  frames: 20,
  fps: 16,
  params: { ice: '#7fe3ff', fire: '#ffb054', bolt: '#b48cff', core: '#ffffff', power: 1, shards: 18, arcs: 4 },
  schema: [
    { key: 'ice', label: '冰系色', type: 'color' },
    { key: 'fire', label: '火系色', type: 'color' },
    { key: 'bolt', label: '雷系色', type: 'color' },
    { key: 'core', label: '对撞亮芯', type: 'color' },
    { key: 'power', label: '威力', type: 'range', min: 0.5, max: 1.5, step: 0.01 },
    { key: 'shards', label: '冰晶数', type: 'int', min: 0, max: 40, step: 1 },
    { key: 'arcs', label: '对撞电弧数', type: 'int', min: 0, max: 10, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.14 },
  init(c) {
    const r = c.fork('streams');
    c.streams = [0, 1, 2].map((k) => ({
      a0: (k / 3) * TAU - Math.PI / 2 + r.range(-0.15, 0.15),
      parts: spawn(r, 22, (rr) => ({ r0: rr.range(0.5, 0.98), ph: rr.range(-0.25, 0.25), size: rr.range(0.014, 0.034), b: rr.range(0.5, 1) })),
    }));
    c.shards = spawn(c.fork('shards'), Math.max(0, Math.round(c.p.shards)), (rr) => ({
      a: rr.angle(), sp: rr.range(0.6, 1.35), len: rr.range(0.12, 0.26), w: rr.range(0.016, 0.036), kind: rr.int(0, 2),
    }));
    c.embers = spawn(c.fork('embers'), 24, (rr) => {
      const a = rr.angle(), v = rr.range(0.4, 1.1);
      return { delay: rr.range(0.56, 0.66), life: rr.range(0.3, 0.5), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.3, drag: 1.6, g: -0.5 };
    });
    // 三色火花：冰屑 / 火星 / 电火花
    c.sparks = spawn(c.fork('sparks'), 34, (rr) => {
      const a = rr.angle(), v = rr.range(0.45, 1.4);
      return {
        delay: rr.range(0.55, 0.68), life: rr.range(0.18, 0.36), x: 0, y: 0,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.9, g: rr.range(-0.15, 0.15),
        size: rr.range(0.02, 0.048), kind: rr.int(0, 2), dir: a, b: rr.range(0.5, 1),
      };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const cols = [c.color('ice'), c.color('fire'), c.color('bolt')];
    const core = c.color('core');
    const P = p.power;
    const e = clamp(t / 0.55);
    const ee = e * e;
    const fr = c.rngAt(c.frame * 71 + 9);

    // 三系元素螺旋臂：外粗内细，边聚拢边绕紧；对撞后臂被"消耗"退场
    const armFade = 1 - smoothstep(0.55, 0.72, t);
    for (let k = 0; k < 3; k++) {
      const st = c.streams[k], col = cols[k];
      const rMax = 0.98, wind = TAU * 1.1, rot = ee * TAU * 0.9;
      const armA = (0.22 + 0.78 * e) * armFade * 0.82;
      if (armA > 0.01) {
        let px = 0, py = 0;
        for (let j = 0; j <= 16; j++) {
          const r = rMax * (1 - (j / 16) * 0.87);
          const a = st.a0 + (1 - r / rMax) * wind + rot;
          const x = Math.cos(a) * r, y = Math.sin(a) * r;
          if (j > 0) {
            const w = 0.05 - 0.03 * (j / 16);
            s.glow(x, y, w * 1.8, col, armA * 0.45 * smoothstep(0.1, 0.3, r), 1.6);
            s.line(px, py, x, y, w * 1.5, col, armA * 0.32 * smoothstep(0.1, 0.3, r), true, 0.25);
            s.line(px, py, x, y, w, mix(col, core, 0.28), armA * smoothstep(0.1, 0.3, r), true, 0.25);
            s.line(px, py, x, y, w * 0.3, core, armA * 0.55 * smoothstep(0.1, 0.3, r), true, 0.25);
          }
          px = x; py = y;
        }
        for (const q of st.parts) {
          const r = q.r0 * (1 - ee);
          const a = st.a0 + (1 - r / q.r0) * wind + rot + q.ph;
          const x = Math.cos(a) * r, y = Math.sin(a) * r;
          const al = q.b * (0.22 + 0.72 * e) * armFade * smoothstep(0.08, 0.24, r);
          s.glow(x, y, q.size * 2.6, col, al, 2);
          const a2 = a - 0.12, r2 = r + 0.06;
          s.line(x, y, Math.cos(a2) * r2, Math.sin(a2) * r2, q.size * 1.4, mix(col, core, 0.3), al * 0.55, true, 0.7);
          if (q.b > 0.86) s.glint(x, y, q.size, core, al * 0.75, a);
        }
        const ah = st.a0 + (1 - 0.13 / rMax) * wind + rot;
        s.glow(Math.cos(ah) * 0.13, Math.sin(ah) * 0.13, 0.07, mix(col, core, 0.6), (0.45 + 0.5 * e) * armFade, 2);
      }
      // 收束环：随聚拢向核心收缩的三色弧段
      const ringR = rMax * (1 - 0.82 * e);
      const a0 = st.a0 + rot;
      s.arc(0, 0, ringR, 0.03, a0 - 0.42, a0 + 0.42, col, e * armFade * 0.4, 0.55);
      s.arc(0, 0, ringR, 0.012, a0 - 0.3, a0 + 0.3, core, e * armFade * 0.3, 0.55);
    }

    // 核心蓄能：随聚拢增亮、高频颤动；对撞后冷却熄灭
    const coreFade = 1 - smoothstep(0.6, 0.85, t);
    s.glow(0, 0, 0.1 + 0.2 * e, core, (0.3 + 0.8 * e * e) * (0.85 + 0.15 * Math.sin(TAU * 7 * t)) * coreFade, 2.4);
    s.glow(0, 0, 0.3 + 0.35 * e, mix(cols[2], core, 0.25), 0.3 * e * coreFade, 1.8);
    s.ring(0, 0, 0.13 + 0.2 * e, 0.018, core, 0.45 * e * coreFade, 0.55);
    for (let i = 0; i < 4; i++) {
      const ang = t * TAU * 3 + (i / 4) * TAU;
      const rr = 0.11 + 0.09 * e;
      s.glint(Math.cos(ang) * rr, Math.sin(ang) * rr, 0.04, core, 0.5 * e * coreFade, ang);
    }
    // 对撞前的元素电弧：对撞后迅速熄灭
    if (e > 0.62 && t < 0.68) {
      const crack = (e - 0.62) / 0.38;
      const cf = 1 - smoothstep(0.55, 0.66, t);
      for (let k = 0; k < 3; k++) {
        const st = c.streams[k], a = st.a0 + (1 - 0.13 / 0.98) * TAU * 1.1 + ee * TAU * 0.9;
        const x = Math.cos(a) * 0.13, y = Math.sin(a) * 0.13;
        drawBolt(s, boltPath(fr, x, y, 0, 0, 0.16, 3), 0.014, cols[k], core, crack * cf * 0.55);
      }
    }

    // 对撞白闪 + 放射光芒
    const flash = pulse(t, 0.53, 0.565, 0.62, 0.75);
    if (flash > 0.01) {
      s.glow(0, 0, 0.55 * P, core, flash * 0.85, 1.8);
      s.glow(0, 0, 0.32 * P, mix(cols[0], cols[1], 0.5), flash * 0.45, 1.6);
      s.glint(0, 0, 0.45 * P * flash, core, flash);
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * TAU + 0.15;
        const len = 0.3 + 0.6 * flash;
        s.line(Math.cos(a) * 0.1, Math.sin(a) * 0.1, Math.cos(a) * len, Math.sin(a) * len, 0.025, i % 2 ? core : cols[i % 3], flash * 0.55, true, 0.85);
      }
      s.ring(0, 0, 0.12 + 0.55 * flash, 0.03, core, flash * 0.6, 0.6);
    }
    // 对撞后的余晖：三色混合光团缓慢冷却
    if (t > 0.55) {
      const u = clamp((t - 0.55) / 0.4);
      const after = Math.pow(1 - u, 2) * 0.5;
      if (after > 0.01) s.glow(0, 0, 0.26 + 0.34 * u, mix(mix(cols[0], cols[1], 0.5), cols[2], 0.3), after, 1.8);
    }

    // 三瓣冲击环：沿三系来向扩张的弧段
    const age = clamp((t - 0.55) / 0.4);
    if (age > 0 && age < 1) {
      const r = (0.05 + 0.72 * ease.outCubic(age)) * P;
      for (let k = 0; k < 3; k++) {
        const a = c.streams[k].a0 + TAU * 0.9;
        const fl = 0.75 + 0.25 * fr.next();
        s.arc(0, 0, r, 0.06 - 0.025 * age, a - 0.62, a + 0.62, cols[k], Math.pow(1 - age, 1.5) * 0.85 * fl, 0.35);
        s.arc(0, 0, r, 0.018, a - 0.42, a + 0.42, core, Math.pow(1 - age, 2) * 0.5, 0.55);
      }
      s.ring(0, 0, r * 0.7, 0.016, core, Math.pow(1 - age, 2) * 0.4, 0.6);
      s.ring(0, 0, r * 1.12, 0.012, mix(cols[1], core, 0.5), Math.pow(1 - age, 3) * 0.3, 0.6);
    }
    // 残留涡流：三色弧段绕核心缓慢旋转
    if (t > 0.62) {
      const u = clamp((t - 0.62) / 0.38);
      const sw = (1 - u) * (1 - u) * 0.45;
      for (let k = 0; k < 3; k++) {
        const a0 = c.streams[k].a0 + u * TAU * (k % 2 ? -1 : 1);
        const rr = 0.22 + 0.3 * u;
        s.arc(0, 0, rr, 0.022, a0, a0 + 0.9, cols[k], sw, 0.5);
      }
    }

    // 爆发产物：冰晶 / 电弧 / 彩色火花 / 余烬
    const eB = ease.outCubic(clamp((t - 0.55) / 0.38));
    const fade = 1 - smoothstep(0.62, 0.97, t);
    if (eB > 0 && fade > 0.01) {
      for (const sh of c.shards) {
        const col = cols[sh.kind];
        const d = sh.sp * eB * 0.88 * P;
        const x = Math.cos(sh.a) * d, y = Math.sin(sh.a) * d;
        const d2 = Math.max(0.02, d - sh.len * (1 - eB * 0.35));
        const x2 = Math.cos(sh.a) * d2, y2 = Math.sin(sh.a) * d2;
        s.line(x2, y2, x, y, sh.w * 1.35, mix(col, core, 0.25), fade * 0.95, true, 0.25);
        s.line(x2, y2, x, y, sh.w * 0.5, core, fade * 0.7, true, 0.25);
        s.glow(x, y, sh.w * 2.2, col, fade * 0.45, 2);
        s.glint(x, y, 0.055, mix(col, core, 0.45), fade * 0.85, sh.a);
      }
      const nArc = Math.round(p.arcs);
      if (nArc > 0 && c.shards.length > 1) {
        const rng = c.rngAt(c.frame);
        for (let i = 0; i < nArc; i++) {
          const sh1 = c.shards[Math.floor(rng.next() * c.shards.length)];
          const sh2 = c.shards[Math.floor(rng.next() * c.shards.length)];
          const d1 = sh1.sp * eB * 0.88 * P, d2 = sh2.sp * eB * 0.88 * P;
          const ex = Math.cos(sh1.a) * d1, ey = Math.sin(sh1.a) * d1;
          const fx = Math.cos(sh2.a) * d2, fy = Math.sin(sh2.a) * d2;
          const pts = boltPath(rng, ex, ey, fx, fy, 0.2, 3);
          drawBolt(s, pts, 0.024, cols[2], core, fade * 0.65);
          s.glow(ex, ey, 0.045, cols[2], fade * 0.4, 2);
        }
      }
      // 彩色火花：带拖尾
      eachParticle(c.sparks, t, (q, st) => {
        const ba = Math.pow(1 - st.age, 1.5) * q.b * fade;
        if (ba <= 0.02) return;
        const ca = Math.cos(q.dir), sa = Math.sin(q.dir);
        const col = cols[q.kind];
        s.line(st.x - ca * 0.08, st.y - sa * 0.08, st.x, st.y, q.size * 0.55, col, ba * 0.6, true, 0.75);
        s.glow(st.x, st.y, q.size * 1.7, col, ba * 0.7, 2);
        if (ba > 0.25) s.glint(st.x, st.y, q.size * 0.8, core, ba * 0.7, q.dir);
      });
      eachParticle(c.embers, t, (q, st) => {
        const ba = (1 - st.age) * 0.55 * fade;
        if (ba <= 0.02) return;
        s.glow(st.x, st.y, 0.03, cols[1], ba, 2);
        s.glint(st.x, st.y, 0.035, mix(cols[1], core, 0.5), ba * 0.8, q.dir || 0);
      });
    }

    // 对撞烟尘
    if (t > 0.78) {
      const sm = smoothstep(0.78, 0.88, t) * (1 - smoothstep(0.92, 1, t));
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + 0.4;
        s.puff(Math.cos(a) * 0.3, Math.sin(a) * 0.3, 0.12 + 0.08 * sm, '#332a3d', sm * 0.2, 0.4, i * 5.1, 0.35);
      }
    }
  },
});

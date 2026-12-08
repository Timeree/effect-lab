import { defineEffect, TAU, clamp, smoothstep, pulse, ease, mix, spawn, eachParticle, boltPath, drawBolt } from '../../core/index.js';

// GID-026 元素聚爆：冰 / 火 / 雷三系元素螺旋聚拢，对撞引发三色爆发
// 节奏 = 三臂聚拢(0~0.55) → 对撞白闪(0.55) → 三瓣冲击 + 冰晶/余烬/电弧(0.55~1)

export default defineEffect({
  id: 'exp.026',
  name: 'GID-026 元素聚爆',
  category: 'experimental',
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
      parts: spawn(r, 14, (rr) => ({ r0: rr.range(0.5, 0.95), ph: rr.range(-0.25, 0.25), size: rr.range(0.012, 0.028), b: rr.range(0.5, 1) })),
    }));
    c.shards = spawn(c.fork('shards'), Math.max(0, Math.round(c.p.shards)), (rr) => ({
      a: rr.angle(), sp: rr.range(0.55, 1.3), len: rr.range(0.08, 0.2), w: rr.range(0.012, 0.026), kind: rr.int(0, 2),
    }));
    c.embers = spawn(c.fork('embers'), 16, (rr) => {
      const a = rr.angle(), v = rr.range(0.4, 1.1);
      return { delay: rr.range(0.56, 0.64), life: rr.range(0.3, 0.5), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.3, drag: 1.6, g: -0.5 };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const cols = [c.color('ice'), c.color('fire'), c.color('bolt')];
    const core = c.color('core');
    const P = p.power;
    const e = clamp(t / 0.55);
    const ee = e * e;

    // 三系元素螺旋臂：外粗内细，边聚拢边绕紧；对撞后臂被"消耗"退场
    const armFade = 1 - smoothstep(0.55, 0.72, t);
    for (let k = 0; k < 3; k++) {
      const st = c.streams[k], col = cols[k];
      const rMax = 0.95, wind = TAU * 1.1, rot = ee * TAU * 0.9;
      const armA = e * armFade * 0.5;
      if (armA > 0.01) {
        let px = 0, py = 0;
        for (let j = 0; j <= 13; j++) {
          const r = rMax * (1 - (j / 13) * 0.86);
          const a = st.a0 + (1 - r / rMax) * wind + rot;
          const x = Math.cos(a) * r, y = Math.sin(a) * r;
          if (j > 0) s.line(px, py, x, y, 0.018 - 0.009 * (j / 13), col, armA * smoothstep(0.12, 0.34, r), true, 0.3);
          px = x; py = y;
        }
        for (const q of st.parts) {
          const r = q.r0 * (1 - ee);
          const a = st.a0 + (1 - r / q.r0) * wind + rot + q.ph;
          const x = Math.cos(a) * r, y = Math.sin(a) * r;
          s.glow(x, y, q.size * 1.6, col, q.b * (0.2 + 0.55 * e) * armFade * smoothstep(0.1, 0.26, r), 2);
          s.line(x, y, Math.cos(a - 0.1) * (r + 0.04), Math.sin(a - 0.1) * (r + 0.04), q.size, col, q.b * 0.35 * e * armFade, true, 0.6);
        }
        const ah = st.a0 + (1 - 0.13 / rMax) * wind + rot;
        s.glow(Math.cos(ah) * 0.13, Math.sin(ah) * 0.13, 0.05, mix(col, core, 0.5), (0.35 + 0.4 * e) * armFade, 2);
      }
    }

    // 核心蓄能：随聚拢增亮、高频颤动；对撞后冷却熄灭
    s.glow(0, 0, 0.08 + 0.18 * e, core, (0.3 + 0.8 * e * e) * (0.85 + 0.15 * Math.sin(TAU * 7 * t)) * (1 - smoothstep(0.6, 0.85, t)), 2.4);

    // 对撞白闪
    const flash = pulse(0.53, 0.565, 0.62, 0.75);
    if (flash > 0.01) {
      s.glow(0, 0, 0.65 * P, core, flash * 1.0, 1.8);
      s.glint(0, 0, 0.45 * P * flash, core, flash);
    }

    // 三瓣冲击环：沿三系来向扩张的弧段
    const age = clamp((t - 0.55) / 0.4);
    if (age > 0 && age < 1) {
      const r = (0.05 + 0.72 * ease.outCubic(age)) * P;
      for (let k = 0; k < 3; k++) {
        const a = c.streams[k].a0 + TAU * 0.9;
        s.arc(0, 0, r, 0.04 - 0.016 * age, a - 0.62, a + 0.62, cols[k], Math.pow(1 - age, 1.5) * 0.7, 0.35);
      }
      s.ring(0, 0, r * 0.7, 0.012, core, Math.pow(1 - age, 2) * 0.3, 0.6);
    }

    // 爆发产物：冰晶 / 电弧 / 余烬
    const eB = ease.outCubic(clamp((t - 0.55) / 0.38));
    const fade = 1 - smoothstep(0.62, 0.97, t);
    if (eB > 0 && fade > 0.01) {
      for (const sh of c.shards) {
        const col = cols[sh.kind];
        const d = sh.sp * eB * 0.85 * P;
        const x = Math.cos(sh.a) * d, y = Math.sin(sh.a) * d;
        const d2 = Math.max(0.02, d - sh.len * (1 - eB * 0.4));
        const x2 = Math.cos(sh.a) * d2, y2 = Math.sin(sh.a) * d2;
        s.line(x2, y2, x, y, sh.w * 1.2, col, fade * 0.95, true, 0.3);
        s.glint(x, y, 0.045, mix(col, core, 0.4), fade * 0.8, sh.a);
      }
      const nArc = Math.round(p.arcs);
      if (nArc > 0 && c.shards.length > 1) {
        const rng = c.rngAt(c.frame);
        for (let i = 0; i < nArc; i++) {
          const sh1 = c.shards[Math.floor(rng.next() * c.shards.length)];
          const sh2 = c.shards[Math.floor(rng.next() * c.shards.length)];
          const d1 = sh1.sp * eB * 0.85 * P, d2 = sh2.sp * eB * 0.85 * P;
          const pts = boltPath(rng, Math.cos(sh1.a) * d1, Math.sin(sh1.a) * d1, Math.cos(sh2.a) * d2, Math.sin(sh2.a) * d2, 0.18, 3);
          drawBolt(s, pts, 0.018, cols[2], core, fade * 0.5);
        }
      }
    }
    eachParticle(c.embers, t, (sp, st) => {
      s.glow(st.x, st.y, 0.025, cols[1], (1 - st.age) * 0.45, 2);
    });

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

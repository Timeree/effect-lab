import { defineEffect, TAU, ease, smoothstep, energyRamp, boltPath, drawBolt, spawn, eachParticle, mix, scale } from '../../core/index.js';

// 等离子爆炸：蓝白核心闪光 + 向外扩张的电环 + 放射锯齿闪电 + 等离子团块，
// 四散的等离子余烬、次级紫色冲击环与逐帧闪动的电弧节点
export default defineEffect({
  id: 'explosion.plasma',
  name: '等离子爆炸',
  category: 'explosion',
  desc: '电光感爆炸：蓝白核心闪光、扩张电环、放射锯齿闪电、等离子团块与飞散余烬',
  frames: 14,
  fps: 16,
  params: { color: '#4da6ff', core: '#ffffff', color2: '#a05cff', arcs: 8, radius: 0.6, style: 'arc' },
  schema: [
    { key: 'color', label: '电光色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'color2', label: '等离子色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['arc', '放射电弧'], ['orb', '等离子团']] },
    { key: 'arcs', label: '电弧数', type: 'range', min: 0, max: 16, step: 1 },
    { key: 'radius', label: '半径', type: 'range', min: 0.3, max: 0.8, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    const r = c.fork('blobs');
    c.blobs = [];
    for (let i = 0; i < 6; i++) c.blobs.push({ a: (i / 6) * TAU + r.range(-0.4, 0.4), d: r.range(0.2, 0.5), size: r.range(0.35, 0.55) });
    // 等离子余烬：沿径向漂散，带拖尾与逐帧明灭
    c.motes = spawn(c.fork('motes'), 22, (r) => {
      const a = r.angle(), v = r.range(0.6, 1.9);
      return {
        a, x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.5,
        delay: r.range(0.04, 0.28), life: r.range(0.34, 0.7), tw: r.range(8, 18), ph: r.range(0, TAU), w: r.range(0.014, 0.03),
      };
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), col2 = c.color('color2');
    const orb = p.style === 'orb';
    const grow = ease.outCubic(Math.min(1, t / 0.45));
    const R = p.radius;
    const fade = 1 - smoothstep(0.5, 1, t);
    const fr = c.rngAt(c.frame);
    // 等离子团块：标量场 → 能量色带
    const pr = R * (orb ? 0.85 : 0.5) * (0.35 + 0.65 * grow);
    const heat = 1 - smoothstep(orb ? 0.4 : 0.2, orb ? 0.95 : 0.7, t);
    if (heat > 0.01) {
      s.eachIn(0, 0, pr * 1.2, (x, y, px, py) => {
        let h = 1 - (x * x + y * y) / (pr * pr * 0.45);
        for (const b of c.blobs) {
          const dx = x - Math.cos(b.a) * b.d * pr, dy = y - Math.sin(b.a) * b.d * pr, r = b.size * pr;
          const k = 1 - (dx * dx + dy * dy) / (r * r);
          if (k > h) h = k;
        }
        if (h <= 0) return;
        const n = noise.fbm2(x * 5 + 3, y * 5 + 9, 3);
        const flutter = 0.86 + 0.14 * Math.sin(t * 30 + x * 6 + y * 4); // 高频闪动
        s.heatPx(px, py, Math.pow(h, 0.7) * (0.45 + 1.1 * n) * heat * (orb ? 1.5 : 1.1) * flutter);
      });
      s.emit(energyRamp(col2, core, 0.4));
    }
    // 向外扩张的电环 + 次级紫色冲击环
    const ra = 1 - smoothstep(0.2, 0.8, t);
    if (ra > 0) {
      const rr = R * (0.25 + 1.05 * ease.outCubic(Math.min(1, t / 0.75)));
      s.ring(0, 0, rr, 0.08, col, ra * 0.7, 0.8);
      s.ring(0, 0, rr, 0.03, core, ra * (0.85 + 0.15 * fr.next()), 0.8);
    }
    if (t > 0.16 && t < 0.92) {
      const u = (t - 0.16) / 0.76;
      const rr2 = R * (0.2 + 1.25 * ease.outCubic(u));
      s.ring(0, 0, rr2, 0.022, col2, Math.pow(1 - u, 1.7) * 0.4, 0.8);
      if (u < 0.6) s.ring(0, 0, rr2 * 0.94, 0.01, mix(col, core, 0.4), Math.pow(1 - u, 2) * 0.3, 0.8);
    }
    // 放射锯齿闪电：每 2 帧重新随机
    const n = Math.round(p.arcs), k = Math.floor(c.frame / 2);
    for (let i = 0; i < n; i++) {
      const r = c.rngAt(k * 32 + i);
      const a = (i / n) * TAU + r.range(-0.3, 0.3), len = R * (0.55 + 0.5 * r.next()) * grow;
      const pts = boltPath(r, 0, 0, Math.cos(a) * len, Math.sin(a) * len, 0.22, 3);
      drawBolt(s, pts, 0.028, col, core, fade * (0.75 + 0.25 * r.next()));
      // 电弧末端节点闪光
      if (fade > 0.1 && r.next() > 0.35) {
        const ex = Math.cos(a) * len, ey = Math.sin(a) * len, ga = fade * (0.4 + 0.4 * r.next());
        s.glow(ex, ey, 0.06, mix(col2, core, 0.4), ga, 2);
        if (r.next() > 0.5) s.glint(ex, ey, 0.05, core, ga * 0.8, r.next() * Math.PI);
      }
    }
    // 核心闪光
    const fl = 1 - smoothstep(0, 0.22, t);
    if (fl > 0) {
      s.glow(0, 0, R * 0.95, col, fl * 0.9, 1.5);
      s.glow(0, 0, R * 0.5, core, fl * 1.2, 2);
      s.glint(0, 0, R * 1.1 * fl, core, fl * 0.8, fr.next() * Math.PI);
    }
    // 等离子余烬：短拖尾 + 星芒
    eachParticle(c.motes, t, (sp, st) => {
      const life = 1 - st.age;
      const tw = 0.4 + 0.6 * Math.sin(st.age * sp.tw + sp.ph);
      const a = Math.max(0, life) * tw * fade * 0.9;
      if (a <= 0.01) return;
      const cc = mix(col, col2, 0.4 + 0.3 * Math.sin(st.age * 6 + sp.ph));
      s.line(st.x, st.y, st.x - sp.vx * 0.028, st.y - sp.vy * 0.028, sp.w, cc, a, true, 0.85);
      if (tw > 0.64) s.glint(st.x, st.y, sp.w * 1.6, core, a * 0.85, st.age * 5);
    });
    // 迟滞的电离雾
    const haze = smoothstep(0.45, 0.65, t) * (1 - smoothstep(0.82, 1, t));
    if (haze > 0.01) {
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * TAU + t * 2;
        s.puff(Math.cos(a) * R * 0.42, Math.sin(a) * R * 0.42, 0.08 + 0.05 * haze, scale(col2, 0.8), haze * 0.08, 0.5, i * 3.7 + t * 2, 0.4, true);
      }
    }
  },
});

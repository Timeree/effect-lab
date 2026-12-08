import { defineEffect, TAU, fract, clamp, smoothstep, spawn, eachParticle, boltPath, drawBolt } from '../../core/index.js';

// 空间裂缝：锯齿状的裂隙从中间撕开，露出暗色缝隙与炽亮边缘
export default defineEffect({
  id: 'exp.076',
  name: 'GID-076 空间裂缝',
  category: 'experimental',
  desc: '锯齿状空间裂隙周期性撕开又闭合，炽亮边缘包裹暗色裂缝，碎屑向外飘散',
  loop: true,
  fps: 16,
  frames: 16,
  bleed: true,
  params: { color: '#ff4fd8', color2: '#7b5cff', core: '#ffffff', width: 0.075 },
  schema: [
    { key: 'color', label: '裂缝色', type: 'color' },
    { key: 'color2', label: '外缘色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'width', label: '裂口宽度', type: 'range', min: 0.02, max: 0.14, step: 0.005 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.32 },
  init(c) {
    const r = c.fork('rift');
    c.path = boltPath(r, -0.08, -0.98, 0.13, 0.98, 0.22, 5);
    const rb = c.fork('branches');
    c.branches = [];
    for (let i = 0; i < 4; i++) {
      const idx = 4 + Math.floor(rb.next() * Math.max(1, c.path.length - 8));
      const p0 = c.path[Math.min(c.path.length - 2, idx)];
      const side = p0[0] < 0 ? 1 : -1;
      const ang = (side > 0 ? 0 : Math.PI) + rb.range(-0.7, 0.7);
      const len = rb.range(0.18, 0.42);
      const ex = clamp(p0[0] + Math.cos(ang) * len, -0.95, 0.95);
      const ey = clamp(p0[1] + Math.sin(ang) * len * 0.7, -0.95, 0.95);
      c.branches.push({
        pts: boltPath(rb, p0[0], p0[1], ex, ey, 0.16, 3),
        ph: rb.angle(),
        w: rb.range(0.45, 1),
      });
    }
    c.motes = spawn(c.fork('shards'), 26, (q) => ({
      x: q.range(-0.1, 0.12),
      y: q.range(-0.9, 0.9),
      vx: q.range(-0.38, 0.38),
      vy: q.range(-0.22, 0.22),
      delay: q.range(0.04, 0.32),
      life: q.range(0.45, 0.8),
      size: q.range(0.008, 0.03),
    }));
    // 从裂口飞溅出的细小电弧火花
    c.sparks = spawn(c.fork('sparks'), 20, (q) => ({
      x: q.range(-0.12, 0.14),
      y: q.range(-0.92, 0.92),
      vx: q.range(-0.5, 0.5),
      vy: q.range(-0.38, 0.38),
      delay: q.range(0, 0.55),
      life: q.range(0.22, 0.48),
      size: q.range(0.006, 0.016),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), col2 = c.color('color2'), core = c.color('core');
    const maxW = clamp(p.width, 0.02, 0.14);
    // 0 闭合 → 1 撕开 → 0 闭合
    const open = smoothstep(0, 0.22, t) * (1 - smoothstep(0.78, 1, t));
    const crackle = 0.7 + 0.3 * Math.sin(t * TAU * 3);
    const flash = smoothstep(0.3, 0.48, t) * (1 - smoothstep(0.5, 0.68, t));
    s.glow(0, 0, 0.4 + 0.35 * open, col2, 0.05 + open * 0.22, 2);
    // 主裂缝：沿折线分段绘制，宽度中间粗两端尖
    const path = c.path;
    for (let i = 1; i < path.length; i++) {
      const a0 = path[i - 1], a1 = path[i];
      const my = (a0[1] + a1[1]) * 0.5;
      const env = 0.3 + 0.7 * Math.sin(Math.PI * clamp((my + 0.98) / 1.96));
      const w = (0.006 + maxW * open) * env * (0.85 + 0.15 * crackle);
      if (w < 0.0025) continue;
      s.line(a0[0], a0[1], a1[0], a1[1], w * 5.5, col2, (0.05 + 0.12 * open) * env, true, 0.2);
      s.line(a0[0], a0[1], a1[0], a1[1], w * 2.6, col, 0.14 + 0.5 * open, true, 0.15);
      s.line(a0[0], a0[1], a1[0], a1[1], w, [0.025, 0.012, 0.05], 0.82, false, 0.1);
      s.line(a0[0], a0[1], a1[0], a1[1], Math.max(w * 0.28, 0.0025), core, 0.24 + 0.55 * open, true, 0.1);
    }
    // 分叉裂纹：张开时闪烁
    const jit = c.rngAt((c.frame | 0) * 11 + 2);
    const jf = 0.78 + 0.44 * jit.next();
    for (const b of c.branches) {
      const al = open * (0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * TAU * 2 + b.ph))) * jf;
      if (al < 0.02) continue;
      for (let i = 1; i < b.pts.length; i++) {
        const a0 = b.pts[i - 1], a1 = b.pts[i];
        const w = (0.004 + maxW * open * 0.4) * b.w;
        s.line(a0[0], a0[1], a1[0], a1[1], w * 3.2, col2, al * 0.28, true, 0.3);
        s.line(a0[0], a0[1], a1[0], a1[1], w, col, al * 0.8, true, 0.4);
      }
    }
    // 沿裂口上下游走的能量脉冲（两端淡出，避免循环跳变）
    const pu = fract(t);
    const pulseEnv = Math.sin(Math.PI * pu);
    if (pulseEnv > 0.02) {
      const pulseY = -0.98 + pu * 1.96;
      for (let i = 1; i < path.length; i++) {
        const my = (path[i - 1][1] + path[i][1]) * 0.5;
        const dp = Math.exp(-Math.pow((my - pulseY) / 0.12, 2));
        if (dp < 0.02) continue;
        s.line(path[i - 1][0], path[i - 1][1], path[i][0], path[i][1],
          Math.max(0.004, 0.026 * open), core, dp * pulseEnv * 0.45, true, 0.15);
      }
    }
    // 逐帧从裂缝边缘迸出的细电弧
    if (open > 0.15) {
      const cr = c.rngAt((c.frame | 0) * 37 + 5);
      const span = Math.max(1, path.length - 4);
      for (let i = 0; i < 3; i++) {
        const idx = 2 + Math.floor(cr.next() * span);
        const p0 = path[idx];
        const ang = cr.next() * TAU;
        const len = 0.035 + cr.next() * 0.11;
        const ex = p0[0] + Math.cos(ang) * len;
        const ey = p0[1] + Math.sin(ang) * len * 0.8;
        const pts = boltPath(cr, p0[0], p0[1], ex, ey, 0.14, 2);
        drawBolt(s, pts, 0.005, col2, core, open * (0.18 + 0.14 * cr.next()));
      }
    }
    // 撕开瞬间的中心爆闪
    if (flash > 0.01) {
      s.glow(0, 0, 0.55, col, flash * 0.55, 2);
      s.glint(0, 0, 0.28, core, flash, t * TAU);
    }
    // 被撕裂甩出的碎屑
    eachParticle(c.motes, t, (m, st) => {
      const al = Math.sin(Math.PI * st.age) * (0.25 + 0.75 * open);
      if (al < 0.02) return;
      const x = m.x + m.vx * st.age * 0.9;
      const y = m.y + m.vy * st.age;
      s.glow(x, y, st.size * 3.2, col, al * 0.35, 2);
      s.glint(x, y, st.size, core, al * 0.7, m.delay * TAU);
    });
    // 电弧火花：带着短拖尾向外飞散
    eachParticle(c.sparks, t, (m, st) => {
      const al = Math.sin(Math.PI * st.age) * open;
      if (al < 0.02) return;
      const x = m.x + m.vx * st.age * 0.9;
      const y = m.y + m.vy * st.age;
      s.line(x - m.vx * 0.03, y - m.vy * 0.03, x, y, 0.008, col2, al * 0.5, true, 0.8);
      s.add(x, y, core, al * 0.65);
    });
  },
});

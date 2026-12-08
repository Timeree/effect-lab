import {
  defineEffect, TAU, ease, smoothstep, clamp, spawn, eachParticle,
  ramp, mix, scale,
} from '../../core/index.js';

// GID-077 AOE 预警：地面预警圈持续充能，延迟后引爆超大范围火球、冲击波与放射裂纹
export default defineEffect({
  id: 'exp.077',
  name: 'GID-077 AOE 预警',
  category: 'experimental',
  desc: '地面预警圈脉动充能，延迟引爆后超大范围火球、双层冲击波与放射裂纹铺满画面',
  loop: true,
  frames: 24,
  fps: 15,
  bleed: true,
  params: {
    color: '#ff5f2e', core: '#fff2b8', warn: '#ffd23a',
    radius: 0.9, delay: 0.45, spokes: 8, sparks: 18,
  },
  schema: [
    { key: 'color', label: '爆炸色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'warn', label: '预警色', type: 'color' },
    { key: 'radius', label: '爆炸半径', type: 'range', min: 0.6, max: 1.1, step: 0.01 },
    { key: 'delay', label: '延迟', type: 'range', min: 0.25, max: 0.7, step: 0.01 },
    { key: 'spokes', label: '预警刻度', type: 'int', min: 0, max: 16, step: 1 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const charge = clamp(Number(c.p.delay) || 0.45, 0.2, 0.8);
    c.sparks = spawn(c.fork('sparks'), clamp(Math.round(c.p.sparks), 0, 30), (r) => {
      const a = r.angle(), v = r.range(0.9, 2.1);
      return {
        delay: charge + r.range(0, 0.06), life: r.range(0.2, 0.38),
        x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.8,
      };
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), warn = c.color('warn');
    const R = clamp(Number(p.radius) || 0.9, 0.5, 1.2);
    const charge = clamp(Number(p.delay) || 0.45, 0.2, 0.8);
    const rw = R * 0.66;
    const q = clamp(t / charge);
    const after = clamp((t - charge) / Math.max(0.05, 1 - charge));
    const charging = t < charge;

    // ---------- 常驻地面标记：保证循环首尾都有一层同样的底 ----------
    s.glow(0, 0, rw * 0.96, warn, 0.07 + 0.035 * (0.5 + 0.5 * Math.sin(t * TAU)), 2.2);
    s.ring(0, 0, rw, 0.018, warn, 0.3, 0.9);
    s.ring(0, 0, rw * 0.5, 0.012, warn, 0.14, 0.9);
    for (let i = 0; i < 4; i++) {
      const a = i * (TAU / 4) + Math.PI / 4;
      const x0 = Math.cos(a) * rw, y0 = Math.sin(a) * rw;
      const x1 = Math.cos(a) * rw * 1.12, y1 = Math.sin(a) * rw * 1.12;
      s.line(x0, y0, x1, y1, 0.016, warn, 0.34, true);
    }
    s.line(-0.05, 0, 0.05, 0, 0.01, warn, 0.26, true);
    s.line(0, -0.05, 0, 0.05, 0.01, warn, 0.26, true);

    // ---------- 蓄：旋转刻度环 + 倒计时收缩环 + 扫掠指针 ----------
    if (charging && q < 1) {
      const on = smoothstep(0, 0.12, q);
      const pulse = 0.5 + 0.5 * Math.sin(t * TAU * 8);
      const spin = t * TAU; // 一圈整数，循环无缝
      const n = 16;
      for (let i = 0; i < n; i++) {
        const a0 = spin + (i / n) * TAU;
        const a = on * (0.2 + 0.35 * q) * (i % 2 ? 0.55 : 1);
        s.arc(0, 0, rw, 0.032, a0, a0 + (TAU / n) * 0.52, warn, a, 0.7);
      }
      // 收缩的倒计时环
      const rr = rw * (1 - 0.72 * ease.inOutQuad(q));
      if (rr > 0.02) {
        s.ring(0, 0, rr, 0.014 + 0.012 * (1 - q), mix(warn, core, 0.2 + 0.5 * q), on * (0.35 + 0.35 * pulse), 0.8);
      }
      // 扫掠指针（大范围警示扇形）
      const ang = spin * 2;
      s.arc(0, 0, rw * 0.48, rw * 0.55, ang - 0.55, ang, warn, on * 0.09, 0.95);
      s.line(0, 0, Math.cos(ang) * rw, Math.sin(ang) * rw, 0.014, mix(warn, core, 0.4), on * 0.5, true, 0.95);
      // 刻度辐条
      const ns = clamp(Math.round(p.spokes), 0, 16);
      for (let i = 0; i < ns; i++) {
        const a = spin + (i / ns) * TAU;
        const ca = Math.cos(a), sa = Math.sin(a);
        s.line(ca * rw * 0.86, sa * rw * 0.86, ca * rw * 1.03, sa * rw * 1.03,
          0.013, warn, on * (0.25 + 0.3 * q), true);
      }
      // 中心蓄能
      s.glow(0, 0, rw * (0.25 + 0.35 * q), mix(warn, core, 0.35 + 0.5 * q), on * (0.4 + 0.9 * q * q), 1.8);
      s.glint(0, 0, 0.06 + 0.18 * q, core, on * (0.3 + 0.5 * q), t * TAU, 0.1);
    }

    // ---------- 爆：延迟引爆 ----------
    if (t >= charge) {
      const boom = smoothstep(0, 0.05, after) * (1 - smoothstep(0.55, 0.82, after));
      if (after < 0.18) {
        const fl = 1 - smoothstep(0, 0.16, after);
        s.glow(0, 0, R * 1.25, core, fl * 0.55, 1.5);
        s.glow(0, 0, R * 0.6, core, fl * 0.9, 1.9);
        s.glint(0, 0, R * 0.85, core, fl * 0.75, t * TAU, 0.09);
      }

      // 膨胀火球（噪声热度场）
      const out = ease.outCubic(clamp(after / 0.55));
      const Rr = R * (0.28 + 0.9 * out);
      if (boom > 0.002 && Rr > 0.02) {
        s.eachIn(0, 0, Rr * 1.06, (x, y, px, py) => {
          const d = Math.hypot(x, y);
          const u = d / Rr;
          if (u >= 1) return;
          const ang = Math.atan2(y, x);
          const n = noise.fbm2(x * 4.6 + 11, y * 4.6 - 7, 3);
          const lob = 0.72 + 0.5 * Math.max(0, Math.sin(ang * 7 + t * TAU * 2));
          let h = Math.pow(1 - u, 1.4) * (0.28 + 0.8 * n) * lob * 0.9;
          const shell = Math.exp(-Math.pow((u - 0.8) / 0.14, 2)) * (0.25 + 0.55 * n);
          if (shell > h) h = shell;
          if (h > 0) s.heatPx(px, py, h * 1.35 * boom);
        });
        const fire = ramp([
          [0, scale(col, 0.22), 0],
          [0.16, scale(col, 0.72), 0.5],
          [0.45, col, 0.9],
          [0.72, mix(col, core, 0.55), 1],
          [1, core, 1],
        ]);
        s.emit(fire);
        s.glow(0, 0, Rr * 0.18, core, boom * 0.7, 1.7);
      }

      // 双层冲击波环
      const sr = clamp(after / 0.62);
      if (sr < 1) {
        const rr = R * (0.2 + 1.35 * ease.outCubic(sr));
        const a = (1 - smoothstep(0.28, 0.95, sr)) * boom;
        const w = 0.09 * (1 - 0.5 * sr) + 0.012;
        if (a > 0.004) {
          s.ring(0, 0, rr, w * 2.1, mix(col, warn, 0.25), a * 0.35, 1);
          s.ring(0, 0, rr, w, col, a * 0.7, 0.85);
          s.ring(0, 0, rr * 0.94, w * 0.32, core, a * 0.5, 0.7);
        }
        const rr2 = R * (0.1 + 0.9 * ease.outCubic(clamp(sr * 0.85)));
        const a2 = (1 - smoothstep(0.3, 1, sr)) * boom * 0.3;
        if (a2 > 0.004 && rr2 > 0.02) s.ring(0, 0, rr2, 0.03, mix(col, warn, 0.5), a2, 0.85);
      }

      // 地面放射裂纹
      if (boom > 0.004) {
        const cr = c.rngAt(4242);
        for (let i = 0; i < 12; i++) {
          const ang = cr.angle();
          const len = R * (0.55 + 0.8 * cr.next());
          const ca = Math.cos(ang), sa = Math.sin(ang);
          s.line(ca * R * 0.12, sa * R * 0.12, ca * len, sa * len,
            0.018 * (1 - 0.4 * after), mix(col, core, 0.4), boom * 0.32, true, 0.9);
        }
      }

      // 火星
      eachParticle(c.sparks, t, (sp, st) => {
        const a = (1 - st.age) * boom;
        if (a <= 0.01) return;
        s.line(st.x, st.y, st.x - sp.vx * 0.03, st.y - sp.vy * 0.03, 0.02, mix(col, core, 0.7), a, true, 0.85);
        s.glint(st.x, st.y, 0.05, core, a * 0.8, st.rot, 0.13);
      });
    }
  },
});

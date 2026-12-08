import { defineEffect, TAU, ease, smoothstep, spawn, eachParticle, sdHex } from '../../core/index.js';

// 能量爆裂：利落的科幻能量爆 —— 细而尖的星芒 + 菱形/六边形亮芯 + 细环 + 粒子火花
export default defineEffect({
  id: 'explosion.energy',
  name: '能量爆裂',
  category: 'explosion',
  desc: '利落的科幻能量爆：细而尖的星芒、菱形或六边形亮芯、细环与粒子火花',
  frames: 12,
  fps: 18,
  params: { color: '#5cf2c8', core: '#ffffff', spikes: 14, radius: 0.6, style: 'spikes' },
  schema: [
    { key: 'color', label: '能量色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['spikes', '星芒'], ['diamond', '菱形'], ['hex', '六边形']] },
    { key: 'spikes', label: '星芒数', type: 'range', min: 4, max: 24, step: 1 },
    { key: 'radius', label: '半径', type: 'range', min: 0.3, max: 0.8, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const r = c.fork('spikes'), n = Math.round(c.p.spikes);
    c.sp = [];
    for (let i = 0; i < n; i++) c.sp.push({ rot: r.range(-0.5, 0.5) * (TAU / n), len: r.range(0.55, 1), w: r.range(0.7, 1.25) });
    c.sparks = spawn(c.fork('sparks'), 16, (r) => {
      const a = r.angle(), v = r.range(1.4, 2.8);
      return { delay: r.range(0, 0.05), life: r.range(0.35, 0.75), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3.5 };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const grow = ease.outCubic(Math.min(1, t / 0.3));
    const fade = Math.pow(1 - t, 1.3);
    const R = p.radius;
    s.glow(0, 0, R * 0.75, col, fade * 0.7, 1.5);
    // 细环
    const rr = R * (0.2 + 0.75 * ease.outCubic(Math.min(1, t / 0.7)));
    const ra = 1 - smoothstep(0.3, 0.9, t);
    if (ra > 0) s.ring(0, 0, rr, 0.035, col, ra * 0.9, 0.7);
    // 星芒：比 flash.burst 更多更细
    const n = c.sp.length;
    for (let i = 0; i < n; i++) {
      const sp = c.sp[i];
      const a = (i / n) * TAU + sp.rot, len = R * sp.len * (0.35 + 0.65 * grow) * (1 - 0.3 * t);
      const ca = Math.cos(a), sa = Math.sin(a), r0 = R * 0.1;
      s.line(ca * r0, sa * r0, ca * len, sa * len, 0.045 * sp.w, col, fade, true, 0.85);
      s.line(ca * r0, sa * r0, ca * len * 0.65, sa * len * 0.65, 0.02, core, fade, true, 0.6);
    }
    // 亮芯：硬边菱形 / 六边形 / 圆
    const cr = R * 0.36 * (0.45 + 0.55 * grow) * (1 - 0.55 * t);
    if (cr > 0.01) {
      s.eachIn(0, 0, cr * 1.5, (x, y, px, py) => {
        let d;
        if (p.style === 'diamond') d = (Math.abs(x) + Math.abs(y)) / cr;
        else if (p.style === 'hex') d = sdHex(x, y) / cr;
        else d = Math.hypot(x, y) / cr;
        if (d >= 1) return;
        const inner = d < 0.58, k = inner ? core : col;
        s.addPx(px, py, k[0], k[1], k[2], fade * (inner ? 1 : 0.95));
      });
    }
    eachParticle(c.sparks, t, (sp, st) => {
      const a = (1 - st.age) * fade;
      s.line(st.x, st.y, st.x - sp.vx * 0.035, st.y - sp.vy * 0.035, 0.03, core, a, true, 0.8);
    });
  },
});

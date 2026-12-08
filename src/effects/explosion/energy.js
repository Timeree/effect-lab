import { defineEffect, TAU, ease, smoothstep, spawn, eachParticle, sdHex, mix } from '../../core/index.js';

// 能量爆裂：利落的科幻能量爆 —— 细而尖的星芒 + 菱形/六边形亮芯 + 细环 + 粒子火花，
// 逐帧颤动的芒尖、拖尾电浆离子与延迟扩散的次级冲击环
export default defineEffect({
  id: 'explosion.energy',
  name: '能量爆裂',
  category: 'explosion',
  desc: '利落的科幻能量爆：细而尖的星芒、菱形或六边形亮芯、细环、粒子火花与次级冲击环',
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
    for (let i = 0; i < n; i++) c.sp.push({ rot: r.range(-0.5, 0.5) * (TAU / n), len: r.range(0.55, 1), w: r.range(0.7, 1.25), tw: r.range(6, 14), ph: r.range(0, TAU) });
    c.sparks = spawn(c.fork('sparks'), 16, (r) => {
      const a = r.angle(), v = r.range(1.4, 2.8);
      return { delay: r.range(0, 0.05), life: r.range(0.35, 0.75), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3.5, tw: r.range(8, 18), ph: r.range(0, TAU) };
    });
    // 缓慢外飘的离子微光
    c.ions = spawn(c.fork('ions'), 10, (r) => {
      const a = r.angle(), v = r.range(0.4, 1.1);
      return { delay: r.range(0.06, 0.3), life: r.range(0.4, 0.7), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.2, tw: r.range(6, 12), ph: r.range(0, TAU) };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const grow = ease.outCubic(Math.min(1, t / 0.3));
    const fade = Math.pow(1 - t, 1.3);
    const R = p.radius;
    const fr = c.rngAt(c.frame);
    s.glow(0, 0, R * 0.75, col, fade * 0.7, 1.5);
    // 细环 + 延迟次级环
    const rr = R * (0.2 + 0.75 * ease.outCubic(Math.min(1, t / 0.7)));
    const ra = 1 - smoothstep(0.3, 0.9, t);
    if (ra > 0) s.ring(0, 0, rr, 0.035, col, ra * 0.9, 0.7);
    if (t > 0.22 && t < 0.95) {
      const u = (t - 0.22) / 0.73;
      const r2 = R * (0.3 + 0.95 * ease.outCubic(u));
      s.ring(0, 0, r2, 0.016, mix(col, core, 0.3), Math.pow(1 - u, 1.7) * 0.4, 0.8);
    }
    // 星芒：比 flash.burst 更多更细，芒尖逐帧明灭
    const n = c.sp.length;
    for (let i = 0; i < n; i++) {
      const sp = c.sp[i];
      const a = (i / n) * TAU + sp.rot + Math.sin(t * 3 + sp.ph) * 0.03;
      const len = R * sp.len * (0.35 + 0.65 * grow) * (1 - 0.3 * t) * (0.94 + 0.06 * fr.next());
      const ca = Math.cos(a), sa = Math.sin(a), r0 = R * 0.1;
      const tip = 0.75 + 0.25 * Math.sin(t * 24 + sp.ph);
      s.line(ca * r0, sa * r0, ca * len, sa * len, 0.045 * sp.w, col, fade * tip, true, 0.85);
      s.line(ca * r0, sa * r0, ca * len * 0.65, sa * len * 0.65, 0.02, core, fade * tip, true, 0.6);
      if (t < 0.45 && tip > 0.82) s.glint(ca * len, sa * len, 0.05 * sp.w, core, fade * (tip - 0.7) * 1.4, a);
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
    // 火花：短拖尾 + 芒闪
    eachParticle(c.sparks, t, (sp, st) => {
      const a = (1 - st.age) * fade;
      if (a <= 0.01) return;
      const tw = 0.5 + 0.5 * Math.sin(st.age * sp.tw + sp.ph);
      s.line(st.x, st.y, st.x - sp.vx * 0.035, st.y - sp.vy * 0.035, 0.03, core, a, true, 0.8);
      if (tw > 0.7) s.glint(st.x, st.y, 0.03, core, a * tw, st.age * 5);
    });
    // 外飘离子：细弱余辉
    eachParticle(c.ions, t, (sp, st) => {
      const a = (1 - st.age) * fade * 0.7;
      if (a <= 0.01) return;
      const tw = 0.4 + 0.6 * Math.sin(st.age * sp.tw + sp.ph);
      s.line(st.x, st.y, st.x - sp.vx * 0.02, st.y - sp.vy * 0.02, 0.014, mix(col, core, 0.4), a * tw, true, 0.85);
    });
  },
});

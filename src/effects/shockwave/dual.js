import { defineEffect, TAU, smoothstep, ease, mix, spawn, clamp } from '../../core/index.js';

// 双重冲击波：两道不同颜色的环先后向外扩散，
// 叠加贴环飞驰的火花、湍流细边、逆向内环与逐帧明暗抖动。
export default defineEffect({
  id: 'shockwave.dual',
  name: '双重冲击波',
  category: 'shockwave',
  desc: '两道不同颜色的环先后向外扩散，后一道略小，环上带火花与湍流细边',
  fps: 16,
  frames: 14,
  params: { color: '#ffb347', color2: '#6fd3ff', radius: 0.84, gap: 0.28, width: 0.13, sparks: 14, debris: 10 },
  schema: [
    { key: 'color', label: '第一道环', type: 'color' },
    { key: 'color2', label: '第二道环', type: 'color' },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.3, max: 0.9, step: 0.01 },
    { key: 'gap', label: '间隔', type: 'range', min: 0, max: 0.6, step: 0.01 },
    { key: 'width', label: '环宽', type: 'range', min: 0.03, max: 0.3, step: 0.005 },
    { key: 'sparks', label: '环上火花', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'debris', label: '飞散碎屑', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const n = clamp(Math.round(c.p.sparks), 0, 24);
    c.sparks = spawn(c.fork('sparks'), n, (r, i) => ({
      a: r.angle(), rad: r.range(0.98, 1.08), sz: r.range(0.012, 0.032),
      sp: r.range(-1.4, 1.4), delay: r.range(0, 0.4), which: i & 1, i,
    }));
    c.debris = spawn(c.fork('debris'), clamp(Math.round(c.p.debris), 0, 24), (r, i) => ({
      a: r.angle(), out: r.range(0.02, 0.16), sz: r.range(0.018, 0.042),
      delay: r.range(0, 0.45), drift: r.range(-1.6, 1.6), which: i & 1, i,
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), col2 = c.color('color2');
    const fr = c.rngAt(c.frame);
    const gl = 0.82 + 0.36 * fr.next(); // 整帧明暗抖动（离散帧间变化）
    const radiusAt = (tt, k) => p.radius * k * (0.08 + 0.92 * ease.outCubic(tt));

    // 一道环：tt 为它自己的进度（0..1）
    const ringAt = (tt, rc, k, idx) => {
      if (tt <= 0 || tt >= 1) return;
      const fade = 1 - smoothstep(0.4, 1, tt);
      const R = radiusAt(tt, k);
      const w = p.width * (1 - 0.6 * tt);
      // 主环 + 亮芯 + 外侧柔光
      s.ring(0, 0, R, w, rc, fade * gl, 0.75, true);
      s.ring(0, 0, R, w * 0.4, mix(rc, [1, 1, 1], 0.75), fade * gl, 0.75, true);
      s.ring(0, 0, R + w * 0.55, w * 0.5, rc, fade * 0.22 * gl, 1, true);
      // 逆向内环：缓慢向里收，和主环交错
      const Rr = R * (0.78 - 0.1 * tt);
      s.ring(0, 0, Rr, w * 0.18, mix(rc, [1, 1, 1], 0.35), fade * 0.22 * gl, 1, true);
      s.ring(0, 0, R * 0.8, w * 0.3, rc, fade * 0.3 * gl, 1, true); // 内侧余波

      // 湍流细边：贴在环外侧的蠕动能量丝（内层清晰 + 外层域扭曲柔光）
      const segs = 40;
      let lx = 0, ly = 0, ox = 0, oy = 0;
      for (let i = 0; i <= segs; i++) {
        const a = (i / segs) * TAU;
        const nz = noise.n2(Math.cos(a) * 2.2 + idx * 11.3 + 4.1, Math.sin(a) * 2.2 - t * 2.4 + idx * 7.7);
        const rr = R * (1 + (nz - 0.5) * 0.075);
        const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
        if (i > 0) s.line(lx, ly, x, y, 0.012, rc, fade * 0.22 * gl, true, 0.35);
        // 外侧更宽更淡的扭曲光带，随环推进被拉伸
        const nzo = noise.n2(Math.cos(a) * 3.1 - idx * 5.3, Math.sin(a) * 3.1 - t * 2.4 + idx * 2.2);
        const ro = R * (1.06 + (nzo - 0.5) * 0.16);
        const xo = Math.cos(a) * ro, yo = Math.sin(a) * ro;
        if (i > 0) s.line(ox, oy, xo, yo, 0.03, rc, fade * 0.07 * gl, true, 0.4);
        lx = x; ly = y; ox = xo; oy = yo;
      }
    };
    ringAt(t, col, 1, 0);
    ringAt((t - p.gap) / (1 - p.gap), col2, 0.84, 1);

    // 贴环火花：沿各自环面前沿飞驰、逐帧明灭
    for (const sp of c.sparks) {
      const tt = sp.which === 0 ? t : (t - p.gap) / (1 - p.gap);
      if (tt <= 0 || tt >= 1) continue;
      const vis = smoothstep(sp.delay, sp.delay + 0.04, tt) * (1 - smoothstep(sp.delay + 0.16, sp.delay + 0.3, tt));
      if (vis <= 0.01) continue;
      const fade = 1 - smoothstep(0.4, 1, tt);
      const R = radiusAt(tt, sp.which === 0 ? 1 : 0.84) * sp.rad;
      const rc = sp.which === 0 ? col : col2;
      const a = sp.a + sp.sp * tt;
      const x = Math.cos(a) * R, y = Math.sin(a) * R;
      const f = c.rngAt(c.frame * 131 + sp.i * 977 + 7).next();
      const tw = 0.55 + 0.45 * Math.sin((tt * 4 + sp.delay) * TAU);
      const al = vis * fade * (0.45 + 0.55 * f) * (0.6 + 0.4 * tw);
      s.glow(x, y, sp.sz * 2.2, rc, al * 1.1, 1.8);
      s.glint(x, y, sp.sz * 2.6, mix(rc, [1, 1, 1], 0.5), al, a);
      const a0 = a - 0.05 - sp.sp * 0.03;
      s.line(Math.cos(a0) * R, Math.sin(a0) * R, x, y, sp.sz * 0.8, mix(rc, [1, 1, 1], 0.2), al * 0.7, true, 0.85);
    }

    // 飞散碎屑：脱离环面后被甩向外侧的火星与碎块，逐帧明灭
    for (const d of c.debris) {
      const tt = d.which === 0 ? t : (t - p.gap) / (1 - p.gap);
      const u = tt - d.delay;
      if (u <= 0 || tt >= 1) continue;
      const fade = 1 - smoothstep(0.4, 1, tt);
      const out = ease.outCubic(clamp(u * 2.2));
      const R = radiusAt(tt, d.which === 0 ? 1 : 0.84) * (1 + d.out * out);
      const a = d.a + d.drift * 0.12 * u;
      const x = Math.cos(a) * R, y = Math.sin(a) * R;
      const f = c.rngAt(c.frame * 97 + d.i * 613 + 19).next();
      const al = fade * (1 - smoothstep(0.02, 0.35, u)) * (0.5 + 0.5 * f);
      if (al <= 0.01) continue;
      const rc = d.which === 0 ? col : col2;
      // 沿切线方向的短拖尾，强化"被环甩出"的动势
      const ta = a - d.drift * 0.05;
      s.line(Math.cos(ta) * R * 0.985, Math.sin(ta) * R * 0.985, x, y, d.sz * 0.9, mix(rc, [1, 1, 1], 0.3), al * 0.8, true, 0.7);
      s.glow(x, y, d.sz * 1.6, rc, al * 0.8, 2);
    }

    // 中心闪光：随帧闪烁的起点
    const fl = (1 - smoothstep(0, 0.3, t)) * (0.85 + 0.15 * fr.next());
    if (fl > 0.01) {
      s.glow(0, 0, 0.35, col, fl * 0.9, 1.6);
      s.glow(0, 0, 0.18, mix(col, [1, 1, 1], 0.5), fl * 1.2, 1.8);
      s.glint(0, 0, 0.24 * fl + 0.06, [1, 1, 1], fl, Math.PI / 4, 0.1);
    }
  },
});

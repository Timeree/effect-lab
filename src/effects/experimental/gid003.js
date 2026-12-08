import { defineEffect, TAU, ease, smoothstep, pulse, spawn, eachParticle, ramp, mix, scale, hueShift, boltPath, drawBolt } from '../../core/index.js';

const SMOKE = [0.72, 0.72, 0.78];

// GID-003 湮灭炮焰 —— 「枪口火焰」(muzzle.gun) 的炫酷增强版：
// 保留亮芯 + 向前火舌 + 侧向分叉 + 硝烟的轮廓,升级为多段色带热场、
// 内层高温火舌、炮口马赫锥闪光、噼啪电弧、冲击环与火星拖尾
export default defineEffect({
  id: 'exp.003',
  name: 'GID-003 湮灭炮焰',
  category: 'experimental',
  desc: '增强版枪口火焰：多层热场火舌、马赫锥闪光、噼啪电弧、火星拖尾与冲击环',
  fps: 20,
  frames: 8,
  params: { color: '#ff8a2a', core: '#fff4c8', accent: '#7fd4ff', style: 'classic', prongs: 2, length: 0.95, width: 0.19, smoke: 0.6, arcs: 3 },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '电弧色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['classic', '经典'], ['star', '星形'], ['cone', '锥形']] },
    { key: 'prongs', label: '分叉数', type: 'int', min: 0, max: 4, step: 1 },
    { key: 'length', label: '火舌长度', type: 'range', min: 0.3, max: 1.2, step: 0.01 },
    { key: 'width', label: '火舌宽度', type: 'range', min: 0.06, max: 0.35, step: 0.01 },
    { key: 'smoke', label: '硝烟', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'arcs', label: '电弧数', type: 'int', min: 0, max: 6, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), 12, (r) => {
      const a = -Math.PI / 2 + r.range(-0.7, 0.7), v = r.range(1.2, 2.6);
      return { delay: r.range(0, 0.12), life: r.range(0.35, 0.7), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.6, g: 1.4 };
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口位置与原版一致
    const fr = c.rngAt(c.frame); // 每帧重新随机 → 闪烁
    const fire = 1 - smoothstep(0.05, 0.7, t);
    const L = p.length * (0.5 + 0.5 * fire) * (0.85 + 0.3 * fr.next());
    const W = p.width * (0.65 + 0.35 * fire);
    const tongues = [];
    if (p.style === 'star') {
      const m = Math.max(4, p.prongs * 2);
      for (let i = 0; i < m; i++) {
        const a = dir + (i / m) * TAU, long = i % 2 === 0;
        const back = 1 - 0.6 * Math.max(0, -Math.cos(a - dir));
        tongues.push([Math.cos(a), Math.sin(a), L * back * (long ? 0.85 : 0.5) * (0.8 + 0.4 * fr.next()), W * (long ? 0.8 : 0.55)]);
      }
    } else {
      tongues.push([cd, sd, L, W]);
      for (let i = 0; i < p.prongs; i++) {
        const side = i % 2 ? 1 : -1, k = Math.floor(i / 2);
        const a = dir + side * (0.62 + 0.22 * k) * (0.85 + 0.3 * fr.next());
        tongues.push([Math.cos(a), Math.sin(a), L * (0.72 - 0.14 * k) * (0.8 + 0.4 * fr.next()), W * 0.7]);
      }
    }
    const cone = p.style === 'cone';
    const fireRamp = ramp([
      [0, scale(hueShift(col, -30), 0.3), 0],
      [0.16, scale(hueShift(col, -18), 0.65), 0.9],
      [0.4, col, 1],
      [0.68, mix(col, core, 0.55), 1],
      [0.88, mix(col, core, 0.85), 1],
      [1, core, 1],
    ]);
    s.each((x, y, px, py) => {
      const rx = x - ox, ry = y - oy;
      let v = 0, vi = 0; // vi：内层高温火舌
      if (cone) {
        const al = rx * cd + ry * sd, ac = -rx * sd + ry * cd;
        const u = al / (L * (0.6 + 0.7 * noise.n2(al * 7 + 3, ac * 7 + 9)));
        if (u > 0 && u < 1) {
          const e = Math.abs(ac) / (W * 2.4 * (0.25 + 0.75 * u));
          if (e < 1) { v = (1 - e * e) * (1 - u * u); vi = Math.max(0, 1 - Math.abs(ac) / (W * 0.8 * (0.25 + 0.75 * u))) * (1 - u * u); }
        }
      } else {
        for (let i = 0; i < tongues.length; i++) {
          const tg = tongues[i], al = rx * tg[0] + ry * tg[1];
          if (al < 0 || al >= tg[2]) continue;
          const u = al / tg[2];
          const q = Math.abs(-rx * tg[1] + ry * tg[0]) / (tg[3] * Math.pow(1 - u, 0.7) + 1e-4);
          if (q < 1) {
            v = Math.max(v, (1 - q * q) * (1 - 0.45 * u));
            const qi = Math.abs(-rx * tg[1] + ry * tg[0]) / (tg[3] * 0.42 * Math.pow(1 - u, 0.7) + 1e-4);
            if (qi < 1) vi = Math.max(vi, (1 - qi * qi) * (1 - 0.5 * u));
          }
        }
      }
      v *= fire * (0.7 + 0.6 * noise.n2(rx * 8 + 5, ry * 8 + 9));
      vi *= fire * (0.7 + 0.6 * noise.n2(rx * 8 + 5, ry * 8 + 9));
      const h = v * 1.6 + vi * 1.3;
      if (h > 0.02) s.heatPx(px, py, h);
    });
    if (fire > 0.04) {
      s.heatGlow(ox, oy, W * 1.7 * (0.4 + 0.6 * fire), 1.5 * fire, 1);
      s.emit(fireRamp);
      s.glow(ox + cd * 0.1, oy + sd * 0.1, 0.45 * (0.5 + 0.5 * fire), col, 0.45 * fire, 2);
      // 马赫锥：炮口处的蓝白冲击闪光
      const mf = fire * (0.55 + 0.45 * fr.next());
      s.glow(ox, oy, 0.16, acc, 0.8 * mf, 2);
      s.glow(ox, oy, 0.07, core, mf, 2);
      // 电弧：从炮口噼啪窜出
      const na = Math.max(0, Math.round(p.arcs));
      for (let i = 0; i < na; i++) {
        const r = c.rngAt(c.frame * 8 + i);
        const a0 = dir + r.range(-0.9, 0.9), a1 = a0 + r.range(-0.7, 0.7);
        const d1 = r.range(0.18, 0.42);
        const pts = boltPath(r, ox + Math.cos(a0) * 0.05, oy + Math.sin(a0) * 0.05, ox + Math.cos(a1) * d1, oy + Math.sin(a1) * d1, 0.2, 3);
        drawBolt(s, pts, 0.03, acc, core, 0.75 * fire);
      }
    }
    // 炮口冲击环
    if (t < 0.6) {
      const u = Math.min(1, t / 0.6);
      s.ring(ox, oy, 0.06 + 0.4 * ease.outCubic(u), 0.03 + 0.04 * u, acc, Math.max(0, (1 - u) * 0.5 * fire + 0.08), 0.6);
    }
    // 火星拖尾
    eachParticle(c.sparks, t, (sp, st) => {
      const a = 1 - st.age;
      s.line(st.x, st.y, st.x - sp.vx * 0.045, st.y - sp.vy * 0.045, 0.028, mix(col, core, 0.4), Math.max(0, a * fire + 0.15), true, 0.85);
    });
    // 硝烟（原版两缕 + 一缕侧向小烟）
    const sm = p.smoke * pulse(t, 0.15, 0.42, 0.62, 0.98);
    if (sm > 0.01) {
      const d = 0.14 + 0.4 * ease.outQuad(t);
      s.puff(ox + cd * d, oy + sd * d, 0.09 + 0.1 * t, SMOKE, sm * 0.7, 0.45, 2.3, 0.4);
      s.puff(ox + cd * d * 0.45, oy + sd * d * 0.45, 0.07 + 0.05 * t, SMOKE, sm * 0.45, 0.45, 5.1, 0.4);
      s.puff(ox + cd * d * 0.7 + 0.06, oy + sd * d * 0.7 - 0.03, 0.05 + 0.07 * t, SMOKE, sm * 0.35, 0.5, 7.7, 0.4);
    }
  },
});

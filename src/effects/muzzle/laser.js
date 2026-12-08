import { defineEffect, clamp, ease, smoothstep, pulse, mix, scale, spawn, eachParticle } from '../../core/index.js';

// 激光炮口：快速闪光 + 短而粗的光束 + 镜头光斑 + 电离蒸汽与飞溅火星
export default defineEffect({
  id: 'muzzle.laser',
  name: '激光炮口',
  category: 'muzzle',
  desc: '激光炮口：快速闪光、短而粗的层叠光束、镜头光斑与电离蒸汽火星',
  fps: 20,
  frames: 6,
  params: { color: '#ff4d6d', core: '#ffffff', length: 0.8, width: 0.2, sparks: 10 },
  schema: [
    { key: 'color', label: '激光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'length', label: '光束长度', type: 'range', min: 0.3, max: 1.2, step: 0.01 },
    { key: 'width', label: '光束粗细', type: 'range', min: 0.06, max: 0.4, step: 0.01 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 20, step: 1 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.35 },
  init(c) {
    // 炮口电离火星：沿光束方向溅出，带一点下坠与明灭
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => {
      const a = -Math.PI / 2 + r.range(-0.7, 0.7), v = r.range(0.9, 2.2);
      return {
        delay: r.range(0, 0.18), life: r.range(0.3, 0.6), x: 0, y: 0.45,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.3, g: 0.65,
        tw: r.range(9, 20), ph: r.range(0, Math.PI * 2),
      };
    });
    c.vapor = spawn(c.fork('vapor'), 5, (r) => ({
      a: -Math.PI / 2 + r.range(-0.55, 0.55), d: r.range(0.08, 0.28), w: r.range(0.05, 0.09),
      delay: r.range(0.12, 0.3), seed: r.range(0, 9),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口：画面中心偏左，随方向旋转
    const fr = c.rngAt(c.frame);
    const k = (1 - smoothstep(0, 0.9, t)) * (0.9 + 0.1 * fr.next()); // 闪光包络
    const L = p.length * (0.55 + 0.45 * ease.outCubic(clamp(t / 0.3))) * (0.97 + 0.03 * fr.next());
    const W = p.width * (0.35 + 0.65 * k);
    // 光束：外层柔和鞘 + 亮芯 + 末端圆头 + 两侧衍射细纹
    if (k > 0.05) {
      const tx = ox + cd * L, ty = oy + sd * L;
      s.line(ox, oy, tx, ty, W * 2.6, col, 0.13 * k, true, 0.9, 1);
      s.line(ox, oy, tx, ty, W * 1.55, col, 0.22 * k, true, 0.85, 0.9);
      s.glow(tx, ty, W * 1.1, mix(col, core, 0.4), 0.8 * k, 2);
      s.each((x, y, px, py) => {
        const rx = x - ox, ry = y - oy;
        const al = rx * cd + ry * sd, ac = -rx * sd + ry * cd;
        const d = al < 0 ? Math.hypot(al, ac) : al > L ? Math.hypot(al - L, ac) : Math.abs(ac);
        const q = d / (W * 0.5);
        if (q >= 2.4) return;
        const ripple = 0.9 + 0.1 * noise.n2(al * 9 - t * 26, ac * 8 + 3);
        const v = Math.exp(-q * q * 0.9) * k * ripple, h = Math.exp(-q * q * 6) * k;
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
        if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
      });
      // 衍射条纹：沿光束缓慢流动的细边
      const off = W * 1.05, px2 = -sd * off, py2 = cd * off;
      for (let side = -1; side <= 1; side += 2) {
        const a2 = 0.16 * k * (0.7 + 0.3 * Math.sin(t * 30 + side));
        s.line(ox + px2 * side + cd * L * 0.12, oy + py2 * side + sd * L * 0.12, ox + px2 * side + cd * L * 0.92, oy + py2 * side + sd * L * 0.92, W * 0.16, mix(col, core, 0.35), a2, true, 0.7);
      }
    }
    // 闪光与镜头光斑
    if (k < 0.03) {
      // 光束熄灭后仍留一点电离蒸汽
      drawVapor(c, ox, oy, t, p);
      drawSparks(c, t, col, core, 0.35);
      return;
    }
    s.glow(ox, oy, 0.3 + 0.2 * k, col, 0.8 * k, 2);
    s.glow(ox, oy, 0.14, core, 1.2 * k, 2);
    s.glint(ox, oy, 0.62 * k, core, k, 0);
    s.glint(ox, oy, 0.34 * k, col, k, Math.PI / 4);
    const fl = 0.7 + 0.3 * fr.next();
    s.glint(ox + cd * L * 0.6, oy + sd * L * 0.6, 0.17 * k * fl, col, 0.7 * k, 0);
    s.glint(ox + cd * L * 1.05, oy + sd * L * 1.05, 0.14 * k, core, 0.7 * k, fr.next());
    // 第二圈扩散环与束口冲击环
    s.ring(ox, oy, 0.1 + 0.3 * ease.outCubic(t), 0.035, col, k * 0.8, 0.8);
    if (t < 0.45) {
      const u = clamp(t / 0.45);
      s.ring(ox, oy, 0.34 * ease.outCubic(u) + 0.03, 0.02, core, (1 - u) * 0.55 * k, 0.7);
    }
    drawSparks(c, t, col, core, k);
    drawVapor(c, ox, oy, t, p);
  },
});

function drawSparks(c, t, col, core, k) {
  const { s } = c;
  eachParticle(c.sparks, t, (sp, st) => {
    const tw = 0.4 + 0.6 * Math.sin(st.age * sp.tw + sp.ph);
    const a = (1 - st.age) * tw * (0.4 + 0.6 * k);
    if (a <= 0.01) return;
    s.line(st.x, st.y, st.x - sp.vx * 0.03, st.y - sp.vy * 0.03, 0.022, mix(col, core, 0.45), a, true, 0.85);
    if (tw > 0.65) s.glint(st.x, st.y, 0.028 + 0.015 * tw, core, a * 1.2, st.age * 5);
  });
}

function drawVapor(c, ox, oy, t, p) {
  const { s, noise } = c;
  const col = c.color('color');
  const sm = pulse(t, 0.12, 0.35, 0.55, 0.98) * 0.55;
  if (sm <= 0.01) return;
  const dir = -Math.PI / 2;
  for (const v of c.vapor) {
    const u = clamp((t - v.delay) / (1 - v.delay));
    if (u <= 0) continue;
    const a = dir + v.a + (noise.n2(v.seed, t * 3) - 0.5) * 0.15;
    const d = v.d * (0.5 + 0.7 * ease.outCubic(u));
    s.puff(ox + Math.cos(a) * d, oy + Math.sin(a) * d - u * 0.08, v.w * (0.7 + 0.6 * u), scale(mix(col, [0.78, 0.84, 0.9], 0.72), 0.9), sm * (1 - u) * 0.5, 0.6, v.seed + u * 1.5, 0.45);
  }
}

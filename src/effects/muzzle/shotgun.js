import { defineEffect, clamp, ease, smoothstep, pulse, ramp, mix, scale, hueShift, spawn, eachParticle } from '../../core/index.js';

const SMOKE = [0.72, 0.72, 0.78];

// 霰弹炮口：宽锥火团 + 四散的弹丸拖线 + 未燃尽火药火星与多层硝烟
export default defineEffect({
  id: 'muzzle.shotgun',
  name: '霰弹炮口',
  category: 'muzzle',
  desc: '霰弹炮口：宽锥形火团、四散的弹丸拖线与飞溅的火药火星，随后飘出多层硝烟',
  fps: 20,
  frames: 8,
  params: { color: '#ff9a3c', core: '#fff6d6', spread: 55, pellets: 7, smoke: 0.6, sparks: 14 },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'spread', label: '散布角', type: 'range', min: 20, max: 100, step: 1 },
    { key: 'pellets', label: '弹丸数', type: 'int', min: 0, max: 16, step: 1 },
    { key: 'smoke', label: '硝烟', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.25 },
  init(c) {
    const r = c.fork('shot'), half = (c.p.spread * Math.PI) / 360, n = c.p.pellets;
    c.half = half;
    c.blobs = spawn(r, 14, () => ({ a: r.range(-1, 1) * half, d: r.range(0.1, 0.62), w: r.range(0.07, 0.13), ph: r.range(0, 6) }));
    c.pellets = spawn(r, n, (rr, i) => ({
      a: (((i + 0.5) / Math.max(1, n)) * 2 - 1) * half * 0.9 + rr.range(-0.05, 0.05), v: rr.range(0.75, 1), len: rr.range(0.1, 0.2),
      w: rr.range(0.85, 1.15),
    }));
    // 未燃尽的火药火星：沿锥角喷出，带一点重力下坠与逐帧明灭
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (rr) => {
      const a = -Math.PI / 2 + rr.range(-1, 1) * half * 0.95, v = rr.range(1.3, 3.1);
      return {
        delay: rr.range(0, 0.12), life: rr.range(0.3, 0.6), x: 0, y: 0.45,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.5, g: 0.9,
        tw: rr.range(8, 18), ph: rr.range(0, Math.PI * 2),
      };
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口：画面中心偏左，随方向旋转
    const fr = c.rngAt(c.frame);
    const flick = 0.86 + 0.14 * fr.next();
    const fire = 1 - smoothstep(0.04, 0.66, t);
    const half = Math.max(0.08, (p.spread * Math.PI) / 360), REACH = 0.64;
    if (fire > 0.03) {
      // 宽锥火团：向前张开的实心扇形，边缘被噪声打毛
      s.each((x, y, px, py) => {
        const rx = x - ox, ry = y - oy;
        const al = rx * cd + ry * sd, ac = -rx * sd + ry * cd;
        if (al <= 0) return;
        const n = noise.n2(al * 8 + 3, ac * 8 + 9);
        const u = al / (REACH * (0.6 + 0.7 * n));
        if (u >= 1) return;
        const ang = Math.abs(Math.atan2(ac, al)) / half;
        if (ang >= 1) return;
        const edge = smoothstep(1, 0.7, ang + (n - 0.5) * 0.5);
        let v = edge * (1 - u * u) * fire;
        // 锥内热核：靠近轴线与炮口的位置更亮
        v += edge * Math.max(0, 1 - ang * 2.2) * Math.pow(1 - u, 2.2) * fire * 0.55;
        if (v > 0.02) s.heatPx(px, py, v * 1.25 * flick);
      });
      const grow = ease.outCubic(Math.min(1, t * 2.5));
      for (const b of c.blobs) {
        const a = dir + b.a, d = b.d * (0.45 + 0.55 * grow);
        s.heatGlow(ox + Math.cos(a) * d, oy + Math.sin(a) * d, b.w * (0.6 + 0.4 * fire), 0.85 * fire * (0.7 + 0.3 * Math.sin(t * 22 + b.ph)), 1);
      }
      s.heatGlow(ox, oy, 0.19 * (0.5 + 0.5 * fire), 1.45 * fire, 1);
      const fireRamp = ramp([
        [0, scale(hueShift(col, -30), 0.28), 0],
        [0.16, scale(hueShift(col, -16), 0.62), 0.92],
        [0.4, col, 1],
        [0.68, mix(col, core, 0.55), 1],
        [0.88, mix(col, core, 0.82), 1],
        [1, core, 1],
      ]);
      s.emit(fireRamp, false, 0.92);
      s.glow(ox + cd * 0.12, oy + sd * 0.12, 0.5 * (0.5 + 0.5 * fire), col, 0.4 * fire, 2);
      // 炮口马赫锥与冲击环
      s.glow(ox, oy, 0.14, mix(col, core, 0.45), 0.9 * fire * flick, 2);
      s.glow(ox, oy, 0.06, core, 0.75 * fire, 2);
      if (t < 0.5) {
        const u = clamp(t / 0.5);
        s.ring(ox, oy, 0.05 + 0.4 * ease.outCubic(u), 0.025 + 0.035 * u, mix(col, core, 0.35), (1 - u) * 0.5 * fire, 0.65);
      }
    }
    // 弹丸拖线：亮头 + 尾焰 + 微弱烟迹
    const pf = 1 - smoothstep(0.45, 0.95, t);
    if (pf > 0.01) {
      const head = 0.2 + 0.75 * ease.outCubic(t);
      for (const q of c.pellets) {
        const a = dir + q.a, ca = Math.cos(a), sa = Math.sin(a);
        const d1 = head * q.v, d0 = Math.max(0.02, d1 - q.len), dm = d0 + (d1 - d0) * 0.5;
        const hx = ox + ca * d1, hy = oy + sa * d1;
        s.line(ox + ca * d0, oy + sa * d0, hx, hy, 0.045 * q.w, col, pf, true, 0.85);
        s.line(ox + ca * dm, oy + sa * dm, hx, hy, 0.03 * q.w, core, pf, true, 0.5);
        if (t > 0.2) s.puff(ox + ca * d0, oy + sa * d0, 0.045 + 0.03 * t, SMOKE, pf * 0.18, 0.45, q.v * 4, 0.4);
      }
    } else {
      // 拖线消失后留一点飘散的硝烟颗粒
      for (const q of c.pellets) {
        const a = dir + q.a, ca = Math.cos(a), sa = Math.sin(a), d = 0.95 * q.v;
        const a2 = (1 - smoothstep(0.7, 1, t)) * 0.16;
        if (a2 > 0.01) s.puff(ox + ca * d, oy + sa * d, 0.05 + 0.04 * t, SMOKE, a2, 0.5, q.w * 7, 0.45);
      }
    }
    // 火药火星：短拖尾 + 星芒闪烁
    eachParticle(c.sparks, t, (sp, st) => {
      const life = 1 - st.age;
      const tw = 0.45 + 0.55 * Math.sin(st.age * sp.tw + sp.ph);
      const a = Math.max(0, life) * tw * (0.5 + 0.5 * fire + 0.2);
      if (a <= 0.01) return;
      s.line(st.x, st.y, st.x - sp.vx * 0.028, st.y - sp.vy * 0.028, 0.022, mix(col, core, 0.45), a, true, 0.85);
      if (tw > 0.62) s.glint(st.x, st.y, 0.03 + 0.02 * tw, core, (a - 0.25) * 1.4, st.age * 5);
    });
    // 硝烟：沿锥角散开，多层小烟团缓慢翻滚
    const sm = p.smoke * pulse(t, 0.15, 0.42, 0.62, 0.98);
    if (sm > 0.01) {
      const d = 0.12 + 0.38 * ease.outQuad(t);
      for (let i = -1; i <= 1; i++) {
        const a = dir + i * half * 0.72, k = Math.abs(i);
        const drift = (noise.n2(t * 4 + i, 5.5) - 0.5) * 0.06;
        s.puff(ox + Math.cos(a) * d + drift, oy + Math.sin(a) * d, (0.1 + 0.09 * t) * (1 - 0.25 * k), SMOKE, sm * (0.6 - 0.15 * k), 0.45, 1.3 + i * 2.7, 0.4);
        if (t > 0.3) {
          s.puff(ox + Math.cos(a) * d * 0.62, oy + Math.sin(a) * d * 0.62 - 0.03, (0.07 + 0.05 * t) * (1 - 0.2 * k), scale(SMOKE, 0.82), sm * (0.34 - 0.08 * k), 0.5, 4.1 + i * 1.9, 0.4);
        }
      }
      // 烟火交界处的暖色回照
      s.glow(ox + cd * d * 0.7, oy + sd * d * 0.7, 0.24, col, sm * 0.16, 2);
    }
  },
});

import { defineEffect, ease, smoothstep, pulse, energyRamp, spawn } from '../../core/index.js';

const SMOKE = [0.72, 0.72, 0.78];

// 霰弹炮口：宽锥火团 + 四散的弹丸拖线
export default defineEffect({
  id: 'muzzle.shotgun',
  name: '霰弹炮口',
  category: 'muzzle',
  desc: '霰弹炮口：宽锥形火团加上四散的弹丸拖线，随后飘出硝烟',
  fps: 20,
  frames: 8,
  params: { color: '#ff9a3c', core: '#fff6d6', spread: 55, pellets: 7, smoke: 0.6 },
  schema: [
    { key: 'color', label: '火焰色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'spread', label: '散布角', type: 'range', min: 20, max: 100, step: 1 },
    { key: 'pellets', label: '弹丸数', type: 'int', min: 0, max: 16, step: 1 },
    { key: 'smoke', label: '硝烟', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.25 },
  init(c) {
    const r = c.fork('shot'), half = (c.p.spread * Math.PI) / 360, n = c.p.pellets;
    c.blobs = spawn(r, 12, () => ({ a: r.range(-1, 1) * half, d: r.range(0.1, 0.62), w: r.range(0.07, 0.13) }));
    c.pellets = spawn(r, n, (rr, i) => ({
      a: (((i + 0.5) / n) * 2 - 1) * half * 0.9 + rr.range(-0.05, 0.05), v: rr.range(0.75, 1), len: rr.range(0.1, 0.2),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口：画面中心偏左，随方向旋转
    const fr = c.rngAt(c.frame);
    const fire = 1 - smoothstep(0.05, 0.62, t);
    const half = (p.spread * Math.PI) / 360, REACH = 0.62;
    if (fire > 0.04) {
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
        const v = smoothstep(1, 0.7, ang + (n - 0.5) * 0.5) * (1 - u * u) * fire;
        if (v > 0.02) s.heatPx(px, py, v * 1.35);
      });
      const grow = ease.outCubic(Math.min(1, t * 2.5));
      for (const b of c.blobs) {
        const a = dir + b.a, d = b.d * (0.45 + 0.55 * grow);
        s.heatGlow(ox + Math.cos(a) * d, oy + Math.sin(a) * d, b.w * (0.6 + 0.4 * fire), 0.9 * fire * (0.7 + 0.3 * fr.next()), 1);
      }
      s.heatGlow(ox, oy, 0.19 * (0.5 + 0.5 * fire), 1.5 * fire, 1);
      s.emit(energyRamp(col, core));
      s.glow(ox + cd * 0.12, oy + sd * 0.12, 0.5 * (0.5 + 0.5 * fire), col, 0.4 * fire, 2);
    }
    // 弹丸拖线
    const pf = 1 - smoothstep(0.45, 0.95, t);
    if (pf > 0.01) {
      const head = 0.2 + 0.75 * ease.outCubic(t);
      for (const q of c.pellets) {
        const a = dir + q.a, ca = Math.cos(a), sa = Math.sin(a);
        const d1 = head * q.v, d0 = Math.max(0.02, d1 - q.len), dm = d0 + (d1 - d0) * 0.5;
        s.line(ox + ca * d0, oy + sa * d0, ox + ca * d1, oy + sa * d1, 0.045, col, pf, true, 0.85);
        s.line(ox + ca * dm, oy + sa * dm, ox + ca * d1, oy + sa * d1, 0.03, core, pf, true, 0.5);
      }
    }
    // 硝烟：沿锥角散开
    const sm = p.smoke * pulse(t, 0.15, 0.42, 0.62, 0.98);
    if (sm > 0.01) {
      const d = 0.12 + 0.35 * ease.outQuad(t);
      for (let i = -1; i <= 1; i++) {
        const a = dir + i * half * 0.75, k = Math.abs(i);
        s.puff(ox + Math.cos(a) * d, oy + Math.sin(a) * d, (0.1 + 0.09 * t) * (1 - 0.25 * k), SMOKE, sm * (0.6 - 0.15 * k), 0.45, 1.3 + i * 2.7, 0.4);
      }
    }
  },
});

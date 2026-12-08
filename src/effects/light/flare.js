import { defineEffect, TAU, spawn, mix } from '../../core/index.js';

// 镜头光晕：横向拉丝 + 十字星芒 + 沿对角线排列的鬼影光斑
// 增强：拉丝被周期噪声打碎成流动细纹、核心/芒刺逐帧明灭、
//      沿拉丝漂移的光尘、鬼影随循环旋摆呼吸并带内圈高光。
const tP = 2; // 噪声流动的整数周期 → 循环首尾无缝

export default defineEffect({
  id: 'light.flare',
  name: '镜头光晕',
  category: 'light',
  desc: '横向拉丝的镜头光晕，带流动细纹、旋摆鬼影与沿丝漂移的光尘',
  loop: true,
  fps: 16,
  params: { color: '#6fb6ff', core: '#ffffff', color2: '#ff7ad9', streak: 1, ghosts: 5, pulse: 0.5, dust: 12 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'color2', label: '鬼影色', type: 'color' },
    { key: 'streak', label: '拉丝强度', type: 'range', min: 0, max: 2, step: 0.01 },
    { key: 'ghosts', label: '鬼影数', type: 'range', min: 0, max: 8, step: 1 },
    { key: 'pulse', label: '脉动', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'dust', label: '光尘数', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 10, dither: 0.6, bloom: 0.25 },
  init(c) {
    c.dust = spawn(c.fork('dust'), Math.max(0, Math.round(c.p.dust)), (r) => ({
      y: r.range(-0.06, 0.06), ph: r.next(), cyc: r.int(1, 2), sz: r.range(0.01, 0.024),
      b: r.range(0.3, 0.9), wob: r.range(0.008, 0.025), wf: r.int(1, 3), wa: r.angle(),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), col2 = c.color('color2');
    const fr = c.rngAt(c.frame); // 每帧独立：核心/芒刺逐帧跳动
    const fl = 0.82 + 0.36 * fr.next();
    const k = 1 - p.pulse * (0.5 - 0.5 * Math.cos(t * TAU));
    const sl = 0.75 + 0.25 * Math.sin(t * TAU);
    const P = tP;
    const coreJ = (fr.next() - 0.5) * 0.006; // 核心逐帧微抖
    const spikeRot = fr.angle() * 0.02;
    s.each((x, y, px, py) => {
      const ax = Math.abs(x), ay = Math.abs(y);
      // 周期噪声打碎拉丝：沿 x 流动的明暗细纹，避免像静态渐变
      const tex = 0.62 + 0.7 * noise.pfbm2(x * 3.4 + 7, 0.5 - t * P, P, 2);
      const wy = (noise.pfbm2(x * 2.2 + 1.7, 3.1 + t * P, P, 2) - 0.5) * 0.012;
      const ay2 = Math.abs(y - wy);
      // 横向拉丝：中间粗、两端细
      const fx = Math.max(0, 1 - ax / 0.98);
      let v = Math.max(0, 1 - ay2 / (0.02 + 0.075 * fx * fx)) * fx * p.streak * sl;
      v += Math.max(0, 1 - ay2 / 0.035) * fx * fx * fx * 0.8 * p.streak;
      v *= 0.55 + 0.45 * tex;
      // 纵向短芒
      const fy = Math.max(0, 1 - ay / 0.55);
      v += Math.max(0, 1 - ax / (0.02 + 0.05 * fy * fy)) * fy * 0.8;
      // 斜向细芒
      const u = Math.abs(x - y) * 0.7071, w = Math.abs(x + y) * 0.7071;
      const fd = Math.max(0, 1 - Math.max(u, w) / 0.36);
      v += (Math.max(0, 1 - u / 0.035) + Math.max(0, 1 - w / 0.035)) * fd * 0.4;
      // 核心
      const d = Math.hypot(x - coreJ, y);
      const fc = Math.max(0, 1 - d / 0.3);
      const cc = fc * fc;
      v = v * k * fl;
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      if (cc > 0.01) s.addPx(px, py, core[0], core[1], core[2], cc * k * fl);
    });
    // 沿拉丝漂移的光尘：整数圈横向流动 + 上下摇曳，两端淡出
    for (const d of c.dust) {
      const u = (d.ph + t * d.cyc) % 1;
      const x = -0.95 + 1.9 * u;
      const y = d.y + Math.sin(TAU * (t * d.wf + d.ph) + d.wa) * d.wob;
      const env = Math.sin(Math.PI * u);
      const a = env * env * d.b * (0.5 + 0.7 * fr.next()) * fl;
      const c2 = mix(col, core, 0.35 + 0.4 * (1 - env));
      s.line(x - 0.05 * d.cyc, y, x, y, d.sz * 0.5, c2, a * 0.6, true, 0.85);
      s.glow(x, y, d.sz * 1.3, a > 0.5 ? core : col, a * 0.45, 2);
    }
    // 核心双层星芒 + 逐帧自转/大小跳动
    s.glow(coreJ, 0, 0.12, core, 0.7 * fl, 2);
    s.glint(coreJ, 0, 0.26 + 0.03 * fr.next(), core, 0.6 * k * fl, spikeRot, 0.05);
    s.glint(coreJ, 0, 0.17, col, 0.35 * k * fl, Math.PI / 4);
    // 鬼影：沿对角线排开，随循环轻微旋摆与呼吸
    const n = Math.round(p.ghosts);
    const rng = c.rngAt(0);
    const ga = rng.range(0.35, 0.8), gd = rng.range(0.17, 0.21); // 鬼影连线方向与间距（种子决定）
    const sway = 0.012 * Math.sin(t * TAU * 2);
    for (let i = 1; i <= n; i++) {
      const rad = i * gd;
      const gx = Math.cos(ga + sway * i) * rad, gy = Math.sin(ga + sway * i) * rad;
      const r = 0.06 + 0.035 * ((i * 7) % 3);
      const cc = i % 2 ? col2 : col;
      const breath = 0.8 + 0.2 * Math.sin(TAU * (t + i * 0.17));
      const a = (0.75 - i * 0.06) * k * breath * fl;
      const grd = 0.8 + 0.4 * fr.next();
      if (i % 3 === 0) {
        s.ring(gx, gy, r * grd, r * 0.5, cc, a * 1.25, 0.5, true);
        s.ring(gx, gy, r * 0.72, r * 0.16, mix(cc, core, 0.5), a * 0.5, 0.6, true);
      } else {
        s.disc(gx, gy, r * grd, cc, a * 0.55, 0.6, true);
        s.disc(gx, gy, r * 0.4, mix(cc, core, 0.6), a * 0.4, 0.6, true);
      }
      s.disc(-gx, -gy, r * 0.7, cc, a * 0.4, 0.6, true);
    }
  },
});

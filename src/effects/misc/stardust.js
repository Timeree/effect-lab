import { defineEffect, TAU, clamp, spawn, mix } from '../../core/index.js';

// GID-028 星屑漩涡：旋涡星系 —— 双旋臂星屑 + 星云辉光 + 高速微粒 + 温暖核心
// 在原骨架上叠加：噪声域扭曲让旋臂翻涌、逐帧星点明灭、流动拖尾粒子、
// 反向内旋星屑层与核心呼吸 / 扭曲小环。
// 旋转均为整圈数，噪声沿时间平移整数周期，保证循环无缝。

export default defineEffect({
  id: 'misc.stardust',
  name: '星屑漩涡',
  category: 'misc',
  desc: '旋涡星系：双旋臂星屑环绕、星云辉光、高速微粒与温暖核心，叠加湍流翻涌与流动粒子，可循环',
  loop: true,
  fps: 12,
  frames: 20,
  params: { color: '#9fc8ff', warm: '#ffd9a0', nebula1: '#8a5cff', nebula2: '#3fd8c8', dust: 1, turns: 2, stars: 1, turb: 0.6, glow: 1 },
  schema: [
    { key: 'color', label: '星屑冷色', type: 'color' },
    { key: 'warm', label: '核心暖色', type: 'color' },
    { key: 'nebula1', label: '星云色 A', type: 'color' },
    { key: 'nebula2', label: '星云色 B', type: 'color' },
    { key: 'dust', label: '星屑密度', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'turns', label: '旋臂转速(圈/循环)', type: 'int', min: 1, max: 3, step: 1 },
    { key: 'stars', label: '背景星量', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'turb', label: '湍流翻涌', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'glow', label: '星云浓度', type: 'range', min: 0, max: 2, step: 0.05 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.12 },
  init(c) {
    const W = Math.max(1, Math.round(c.p.turns));
    c.dust = spawn(c.fork('dust'), 190, (r, i) => {
      const arm = i % 2;
      const q = Math.pow(r.next(), 0.72);
      const rad = 0.1 + 0.76 * q;
      const spread = 0.07 + 0.22 * q;
      return {
        rad, a: arm * Math.PI + 4.4 * q + r.gauss() * spread, w: W,
        size: r.range(0.008, 0.022),
        b: r.range(0.35, 1),
        f: r.int(2, 4), ph: r.range(0, 1),
        warm: Math.max(0, 1 - rad / 0.4) * r.range(0.3, 1),
      };
    });
    c.fast = spawn(c.fork('fast'), 22, (r) => ({
      rad: r.range(0.15, 0.7), a: r.angle(), size: r.range(0.01, 0.02), b: r.range(0.4, 0.9),
    }));
    c.neb = spawn(c.fork('neb'), 9, (r, i) => {
      const q = 0.25 + 0.55 * r.next();
      return {
        rad: 0.12 + 0.74 * q, a: (i % 2) * Math.PI + 4.4 * q + r.range(-0.2, 0.2),
        size: r.range(0.07, 0.13), c: i % 2, b: r.range(0.5, 1), ph: r.range(0, 1),
      };
    });
    c.bg = spawn(c.fork('bg'), 30, (r) => {
      const a = r.angle(), rad = r.range(0.3, 0.85);
      return { x: Math.cos(a) * rad, y: Math.sin(a) * rad, s: r.range(0.012, 0.026), f: r.int(1, 3), ph: r.range(0, 1), b: r.range(0.2, 0.5) };
    });
    // 沿旋臂流动的拖尾微粒
    c.motes = spawn(c.fork('motes'), 26, (r) => ({
      rad: r.range(0.12, 0.86), a: r.angle(), w: W,
      len: r.range(0.5, 1.4), sz: r.range(0.01, 0.022),
      b: r.range(0.35, 1), ph: r.range(0, 1), f: r.int(3, 6),
    }));
    // 反向内旋的内圈星屑
    c.inner = spawn(c.fork('inner'), 30, (r) => ({
      rad: r.range(0.06, 0.34), a: r.angle(), w: -(W + 1),
      sz: r.range(0.008, 0.02), b: r.range(0.3, 0.9), ph: r.range(0, 1), f: r.int(3, 6),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), warm = c.color('warm');
    const n1 = c.color('nebula1'), n2 = c.color('nebula2');
    const W = Math.max(1, Math.round(p.turns));
    const turb = clamp(p.turb), glow = clamp(p.glow, 0, 2);
    const breath = 1 + 0.04 * Math.sin(TAU * 2 * t + 0.6); // 星系整体呼吸
    const P = 5; // 噪声时间周期

    const fr = c.rngAt(c.frame * 89 + 7); // 逐帧随机：明灭 / 抖动
    const sparkR = c.rngAt(c.frame * 151 + 11);
    const bgR = c.rngAt(c.frame * 23 + 3);
    const dR = c.rngAt(c.frame * 149 + 19);

    // 背景星（缓慢闪烁 + 逐帧明灭）
    const nBg = Math.round(c.bg.length * clamp(p.stars));
    for (let i = 0; i < nBg; i++) {
      const st = c.bg[i];
      const tw = 0.4 + 0.6 * Math.sin(TAU * (st.f * t + st.ph));
      s.glint(st.x, st.y, st.s, col, st.b * tw * (0.55 + 0.8 * bgR.next()));
    }

    // 星云辉光：位置 / 尺度被噪声域扭曲，逐帧脉动 → 翻涌而非刚体转
    for (const n of c.neb) {
      const nz = noise.pfbm2(n.rad * 4.5 + n.ph * 11 + 2, -t * P, P, 2);
      const nz2 = noise.pfbm2(n.rad * 9 + 5, -t * (P * 2) + 7, P * 2, 2);
      const a = n.a + t * TAU * W + (nz - 0.5) * 0.55 * turb;
      const rad = n.rad * (1 + (nz2 - 0.5) * 0.1 * turb) * breath;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      const pul = 0.6 + 0.4 * Math.sin(TAU * (2 * t + n.ph)) * (0.7 + 0.6 * fr.next());
      const cc = n.c ? n2 : n1;
      const al = 0.085 * n.b * pul * glow;
      const seed = n.rad * 31 + n.ph * 7;
      s.puff(x, y, n.size * (0.9 + 0.2 * nz), cc, al, 0.5, seed, 0.5, true);
      // 内层更亮的小团，制造翻涌的明暗团块
      s.puff(x + (nz2 - 0.5) * 0.05, y + (nz - 0.5) * 0.05, n.size * 0.42, mix(cc, warm, 0.25), al * 0.9, 0.6, seed + 3.7, 0.55, true);
    }
    // 星系整体薄雾，让星云有底色而不是只剩星点
    s.glow(0, 0, 0.56 * breath, mix(n1, n2, 0.5), 0.05 * glow, 2);

    // 星屑：单像素星点 + 闪烁 + 切向拖尾；亮星加星芒
    const nD = Math.round(c.dust.length * clamp(p.dust));
    for (let i = 0; i < nD; i++) {
      const d = c.dust[i];
      const nz = noise.pfbm2(d.rad * 6 + d.a * 0.35 + 3, -t * P, P, 2);
      const nz2 = noise.pfbm2(d.rad * 11 + 7, -t * (P * 2) + 4, P * 2, 2);
      const a = d.a + t * TAU * d.w + (nz - 0.5) * 0.3 * turb;
      const rad = d.rad * (1 + (nz2 - 0.5) * 0.045 * turb) * breath;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      const tw = 0.55 + 0.45 * Math.sin(TAU * (d.f * t + d.ph));
      const jf = 0.5 + 0.9 * dR.next();
      const c2 = mix(col, warm, d.warm);
      const al = d.b * tw * jf * 0.72;
      s.add(x, y, c2, al);
      if (d.b > 0.55) {
        const a2 = a - (0.16 + 0.35 * d.b) * (0.6 + 0.4 * jf);
        s.line(x, y, Math.cos(a2) * rad, Math.sin(a2) * rad, d.size * 0.9, c2, al * 0.6, true, 0.7);
      }
      if (d.b > 0.8) s.glint(x, y, 0.012 + d.size * 1.2, c2, al * 0.8, a);
    }

    // 沿旋臂流动的拖尾微粒：带短拖尾、随帧明灭
    const nMo = Math.round(c.motes.length * (0.4 + 0.6 * clamp(p.dust)));
    const mR = c.rngAt(c.frame * 173 + 5);
    for (let i = 0; i < nMo; i++) {
      const m = c.motes[i];
      const nz = noise.pfbm2(m.rad * 5 + m.ph * 6 + 1, -t * P, P, 2);
      const a = m.a + t * TAU * m.w + (nz - 0.5) * 0.5 * turb;
      const rad = m.rad * (1 + (nz - 0.5) * 0.06 * turb) * breath;
      const al = m.b * (0.45 + 0.75 * mR.next());
      const a2 = a - m.len * 0.16;
      s.line(Math.cos(a) * rad, Math.sin(a) * rad, Math.cos(a2) * rad, Math.sin(a2) * rad, m.sz, mix(col, warm, 0.45), al, true, 0.75);
      s.glow(Math.cos(a) * rad, Math.sin(a) * rad, m.sz * 2.2, m.f % 3 ? col : warm, al * 0.4, 2);
    }

    // 高速微粒（比旋臂多转一圈）
    const fR = c.rngAt(c.frame * 57 + 9);
    for (const f of c.fast) {
      const a = f.a + t * TAU * (W + 1);
      const rad = f.rad * breath;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      const al = f.b * (0.55 + 0.7 * fR.next());
      s.line(x, y, Math.cos(a - 0.16) * rad, Math.sin(a - 0.16) * rad, f.size, mix(col, warm, 0.5), al * 0.75, true, 0.6);
    }

    // 反向内旋的内圈星屑（与旋臂反方向，制造多层感）
    const iR = c.rngAt(c.frame * 131 + 21);
    for (const d of c.inner) {
      const nz = noise.pfbm2(d.rad * 8 + d.ph * 5 + 6, -t * P, P, 2);
      const a = d.a + t * TAU * d.w + (nz - 0.5) * 0.5 * turb;
      const rad = d.rad * (1 + (nz - 0.5) * 0.07 * turb) * breath;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad;
      const tw = 0.5 + 0.5 * Math.sin(TAU * (d.f * t + d.ph));
      const al = d.b * tw * (0.45 + 0.6 * iR.next()) * 0.75;
      const c2 = mix(warm, col, 0.35);
      s.add(x, y, c2, al);
      const a2 = a + 0.22;
      s.line(x, y, Math.cos(a2) * rad, Math.sin(a2) * rad, d.sz * 0.8, c2, al * 0.6, true, 0.7);
    }

    // 星系核心：呼吸 + 逐帧脉动
    const pulse = 0.78 + 0.22 * Math.sin(TAU * 2 * t) * (0.8 + 0.4 * fr.next());
    s.glow(0, 0, 0.17 * breath, warm, 0.7 * pulse, 2.2);
    s.glow(0, 0, 0.055 * breath, '#fff7e8', 0.85 * pulse * (0.85 + 0.3 * fr.next()), 2.5);
    s.glint(0, 0, 0.1 * breath, '#fff7e8', 0.65 * (0.7 + 0.4 * fr.next()), t * Math.PI);
    s.ring(0, 0, 0.07 * breath, 0.012, warm, 0.3 * pulse, 0.6);

    // 核心周围的扭曲小环（分段弧，半径被噪声/逐帧抖动打散）
    const segs = 22;
    for (let j = 0; j < segs; j++) {
      const a0 = (j / segs) * TAU - t * TAU;
      const wob = 0.005 * Math.sin(j * 2.3 + t * TAU * 2) + (sparkR.next() - 0.5) * 0.005;
      s.arc(0, 0, (0.105 + wob) * breath, 0.01, a0, a0 + (TAU / segs) * 1.25, mix(warm, col, 0.3), 0.22 * pulse, 0.6);
    }

    // 每帧随机闪出的星芒，散布在星臂上
    for (let k = 0; k < 3; k++) {
      const a = sparkR.angle(), rad = (0.15 + 0.6 * sparkR.next()) * breath;
      s.glint(Math.cos(a) * rad, Math.sin(a) * rad, 0.018 + 0.022 * sparkR.next(), k % 2 ? col : warm, 0.3 + 0.35 * sparkR.next(), a);
    }
  },
});

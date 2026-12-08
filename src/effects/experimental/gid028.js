import { defineEffect, TAU, clamp, spawn, mix } from '../../core/index.js';

// GID-028 星屑漩涡：旋涡星系 —— 双旋臂星屑 + 星云辉光 + 高速微粒 + 温暖核心
// 星屑 / 星云整体刚体旋转（整圈数），高速微粒多转一圈，全部整周期 → 无缝。

export default defineEffect({
  id: 'exp.028',
  name: 'GID-028 星屑漩涡',
  category: 'experimental',
  desc: '旋涡星系：双旋臂星屑环绕、星云辉光、高速微粒与温暖核心，可循环',
  loop: true,
  fps: 12,
  frames: 20,
  params: { color: '#9fc8ff', warm: '#ffd9a0', nebula1: '#8a5cff', nebula2: '#3fd8c8', dust: 1, turns: 2, stars: 1 },
  schema: [
    { key: 'color', label: '星屑冷色', type: 'color' },
    { key: 'warm', label: '核心暖色', type: 'color' },
    { key: 'nebula1', label: '星云色 A', type: 'color' },
    { key: 'nebula2', label: '星云色 B', type: 'color' },
    { key: 'dust', label: '星屑密度', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'turns', label: '旋臂转速(圈/循环)', type: 'int', min: 1, max: 3, step: 1 },
    { key: 'stars', label: '背景星量', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.12 },
  init(c) {
    c.dust = spawn(c.fork('dust'), 150, (r, i) => {
      const arm = i % 2;
      const q = Math.pow(r.next(), 0.72);
      const rad = 0.1 + 0.76 * q;
      const spread = 0.07 + 0.22 * q;
      return {
        rad, a: arm * Math.PI + 4.4 * q + r.gauss() * spread, w: Math.max(1, Math.round(c.p.turns)),
        size: r.range(0.008, 0.022),
        b: r.range(0.35, 1),
        f: r.int(2, 4), ph: r.range(0, 1),
        warm: Math.max(0, 1 - rad / 0.4) * r.range(0.3, 1),
      };
    });
    c.fast = spawn(c.fork('fast'), 18, (r) => ({
      rad: r.range(0.15, 0.7), a: r.angle(), size: r.range(0.01, 0.02), b: r.range(0.4, 0.9),
    }));
    c.neb = spawn(c.fork('neb'), 6, (r, i) => {
      const q = 0.25 + 0.55 * r.next();
      return {
        rad: 0.12 + 0.74 * q, a: (i % 2) * Math.PI + 4.4 * q + r.range(-0.2, 0.2),
        size: r.range(0.07, 0.12), c: i % 2, b: r.range(0.5, 1), ph: r.range(0, 1),
      };
    });
    c.bg = spawn(c.fork('bg'), 26, (r) => {
      const a = r.angle(), rad = r.range(0.3, 0.85);
      return { x: Math.cos(a) * rad, y: Math.sin(a) * rad, s: r.range(0.012, 0.026), f: r.int(1, 3), ph: r.range(0, 1), b: r.range(0.2, 0.5) };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), warm = c.color('warm');
    const n1 = c.color('nebula1'), n2 = c.color('nebula2');
    const W = Math.max(1, Math.round(p.turns));

    // 背景星
    const nBg = Math.round(c.bg.length * clamp(p.stars));
    for (let i = 0; i < nBg; i++) {
      const st = c.bg[i];
      s.glint(st.x, st.y, st.s, col, st.b * (0.4 + 0.6 * Math.sin(TAU * (st.f * t + st.ph))));
    }

    // 星云辉光（随旋臂旋转 + 呼吸）—— 很淡的背景雾
    for (const n of c.neb) {
      const a = n.a + t * TAU * W;
      const x = Math.cos(a) * n.rad, y = Math.sin(a) * n.rad;
      const pul = 0.7 + 0.3 * Math.sin(TAU * (2 * t + n.ph));
      s.puff(x, y, n.size, n.c ? n2 : n1, 0.03 * n.b * pul, 0.45, n.rad * 31 + n.ph * 7, 0.4, true);
    }

    // 星屑：单像素星点 + 闪烁；亮星加星芒
    const nD = Math.round(c.dust.length * clamp(p.dust));
    for (let i = 0; i < nD; i++) {
      const d = c.dust[i];
      const a = d.a + t * TAU * d.w;
      const x = Math.cos(a) * d.rad, y = Math.sin(a) * d.rad;
      const tw = 0.55 + 0.45 * Math.sin(TAU * (d.f * t + d.ph));
      const c2 = mix(col, warm, d.warm);
      s.add(x, y, c2, d.b * tw * 0.55);
      if (d.b > 0.78) s.glint(x, y, 0.012 + d.size * 1.2, c2, d.b * tw * 0.7, a);
    }

    // 高速微粒（比旋臂多转一圈）
    for (const f of c.fast) {
      const a = f.a + t * TAU * (W + 1);
      const x = Math.cos(a) * f.rad, y = Math.sin(a) * f.rad;
      s.line(x, y, Math.cos(a - 0.16) * f.rad, Math.sin(a - 0.16) * f.rad, f.size, mix(col, warm, 0.5), f.b * 0.7, true, 0.6);
    }

    // 星系核心
    s.glow(0, 0, 0.16, warm, 0.75, 2.2);
    s.glow(0, 0, 0.05, '#fff7e8', 0.9, 2.5);
    s.glint(0, 0, 0.1, '#fff7e8', 0.75, t * Math.PI);
    s.ring(0, 0, 0.07, 0.012, warm, 0.4, 0.6);
  },
});

import { defineEffect, TAU, clamp, smoothstep, spawn, polar } from '../../core/index.js';

// GID-030 脉冲星扫射：中子星双极射电束持续扫过天区 —— 快速脉动 + 束内高速结点 + 残余星云环 + 背景星
// 扫射整圈数、脉动整数频率、结点整程数、星云静态 → 循环无缝。
// 增强：束缘噪声湍流撕裂、束内火花粒子、逐帧明灭抖动、星云湍流。

export default defineEffect({
  id: 'light.pulsar',
  name: '脉冲星扫射',
  category: 'light',
  desc: '脉冲星：双极射电束持续扫射、快速脉动、残余星云环与背景星空，可循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#7fd8ff', hot: '#ffffff', nebula: '#8a5cff', turns: 1, pulseRate: 6, beamWidth: 1, stars: 0.8 },
  schema: [
    { key: 'color', label: '射电束色', type: 'color' },
    { key: 'hot', label: '星体亮色', type: 'color' },
    { key: 'nebula', label: '星云色', type: 'color' },
    { key: 'turns', label: '扫射圈数/循环', type: 'int', min: 1, max: 3, step: 1 },
    { key: 'pulseRate', label: '脉动频率', type: 'int', min: 2, max: 10, step: 1 },
    { key: 'beamWidth', label: '束宽', type: 'range', min: 0.4, max: 2, step: 0.01 },
    { key: 'stars', label: '背景星量', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.15 },
  init(c) {
    c.stars = spawn(c.fork('stars'), 30, (r) => {
      const a = r.angle(), rad = r.range(0.3, 0.85);
      return { x: Math.cos(a) * rad, y: Math.sin(a) * rad, s: r.range(0.012, 0.028), f: r.int(1, 3), ph: r.range(0, 1), b: r.range(0.2, 0.5) };
    });
    // 沿束飞出的火花：phase 决定沿束位置，spd 为整数圈数 → 首尾无缝
    c.sparks = spawn(c.fork('sparks'), 26, (r) => ({
      ph: r.range(0, 1), side: r.sign(), off: r.range(-0.07, 0.07), spd: r.int(1, 2),
      sz: r.range(0.014, 0.034), white: r.range(0, 1),
    }));
    // 背景尘埃：静态分布 + 逐帧闪烁与轻微呼吸
    c.dust = spawn(c.fork('dust'), 22, (r) => ({
      a: r.angle(), rr: r.range(0.18, 0.92), tw: r.range(0.5, 1.7), ph: r.range(0, 1), sz: r.range(0.006, 0.014),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), hot = c.color('hot'), neb = c.color('nebula');
    const turns = Math.max(1, Math.round(p.turns));
    const F = Math.max(1, Math.round(p.pulseRate));
    // 逐帧离散随机：束宽/亮度抖动，让射线不再像平滑旋转的几何体
    const fr = c.rngAt(c.frame);
    const sig = 0.05 * Math.max(0.2, p.beamWidth) * (0.82 + 0.34 * fr.next());
    const nebFlick = 0.72 + 0.56 * fr.next();
    const beamGain = 0.88 + 0.24 * fr.next();
    const b0 = t * TAU * turns + 0.07 * Math.sin(TAU * t); // 束轴（带轻微章动）

    // 背景星（叠加逐帧闪烁）
    const nS = Math.round(c.stars.length * clamp(p.stars));
    for (let i = 0; i < nS; i++) {
      const st = c.stars[i];
      const tw = 0.55 + 0.75 * fr.next();
      s.glint(st.x, st.y, st.s, col, st.b * (0.4 + 0.6 * Math.sin(TAU * (st.f * t + st.ph))) * tw);
    }

    // 背景尘埃（逐帧明灭，半径轻微呼吸）
    for (const d of c.dust) {
      const rr = d.rr * (1 + 0.035 * Math.sin(TAU * (t + d.ph)));
      const a = d.a + 0.04 * Math.sin(TAU * (t * 2 + d.ph));
      const al = d.tw * 0.22 * (0.35 + 0.65 * Math.max(0, Math.sin(TAU * (t * 2 + d.ph)))) * (0.5 + 0.8 * fr.next());
      s.glow(Math.cos(a) * rr, Math.sin(a) * rr, d.sz * 2.4, neb, al, 2);
    }

    // 射电束 + 残余星云（同一趟逐像素）
    s.each((x, y, px, py) => {
      const r = Math.hypot(x, y);
      if (r > 1) return;
      const aa = Math.atan2(y, x);
      // 倾斜椭圆残余星云环：噪声调制亮度并随帧流动 → 云气蠕动
      const de = Math.hypot(x, y / 0.42);
      const ring = Math.exp(-Math.pow((de - 0.72) / 0.05, 2)) * 0.08;
      if (ring > 0.004) {
        const nv0 = c.noise.pfbm2(x * 3.5 + 0.7, y * 3.5 + t * 3, 3, 2);
        const nv = ring * (0.28 + 1.25 * nv0) * (0.62 + 0.55 * Math.sin(aa * 7 + t * TAU * 2)) * nebFlick;
        if (nv > 0.005) s.addPx(px, py, neb[0], neb[1], neb[2], Math.min(0.6, nv));
      }
      if (r < 0.015) return;
      // 束缘湍流：把方位角按噪声微扰，边缘被撕出蠕动毛刺
      const warp = (c.noise.pfbm2(x * 2.2 + 5.1, y * 2.2 - t * 3, 3, 2) - 0.5) * (0.05 + 0.06 * r);
      let da = aa - b0 + warp;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const sw = sig * (0.35 + r);
      const b1 = Math.exp(-(da * da) / (2 * sw * sw));
      const da2 = da > 0 ? da - Math.PI : da + Math.PI;
      const b2 = Math.exp(-(da2 * da2) / (2 * sw * sw));
      const falloff = smoothstep(0.035, 0.16, r) * (1 - smoothstep(0.72, 0.98, r));
      const pulse = (0.55 + 0.45 * Math.sin(TAU * F * t - r * 6)) * beamGain;
      const v = (b1 + b2) * falloff * pulse;
      if (v > 0.01) {
        s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
        // 白热内芯：束中央的细亮线
        const cw = 0.012 * (0.35 + r);
        const core1 = Math.exp(-(da * da) / (2 * cw * cw)) + Math.exp(-(da2 * da2) / (2 * cw * cw));
        const cv = core1 * falloff * pulse * 0.7;
        if (cv > 0.02) s.addPx(px, py, hot[0], hot[1], hot[2], Math.min(1, cv));
      }
    });

    // 沿束飞出的火花 + 短拖尾（逐帧明灭）
    for (const sp of c.sparks) {
      const u = (t * sp.spd + sp.ph) % 1;
      const rr = 0.1 + 0.82 * u;
      const a = b0 + sp.side * Math.PI + sp.off * (0.6 + rr);
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const al = Math.sin(Math.PI * u) * (0.45 + 0.55 * fr.next());
      const xp = Math.cos(a) * (rr - 0.055), yp = Math.sin(a) * (rr - 0.055);
      s.line(xp, yp, x, y, sp.sz * 0.45, col, al * 0.55, true, 0.6);
      s.glow(x, y, sp.sz * 1.7, sp.white > 0.5 ? hot : col, al * 0.5, 2);
      if (sp.white > 0.55) s.glint(x, y, sp.sz * 1.3, hot, al * 0.8, a);
    }

    // 束内高速结点（随束旋转、向外奔跑 + 拖尾 + 逐帧闪变）
    for (let k = 0; k < 5; k++) {
      const u = (k / 5 + t * 2) % 1;
      const rr = 0.16 + 0.72 * u;
      const [x, y] = polar(b0, rr);
      const al = Math.sin(Math.PI * u) * (0.45 + 0.55 * fr.next());
      const [xp, yp] = polar(b0, rr - 0.05);
      s.line(xp, yp, x, y, 0.012, col, al * 0.5, true, 0.6);
      s.glow(x, y, 0.04, col, al * 0.35, 2);
      s.glint(x, y, 0.036, hot, al * 0.5, b0);
    }

    // 中子星：快速脉动 + 十字星芒
    const pg = (0.7 + 0.3 * Math.sin(TAU * F * t)) * (0.9 + 0.16 * fr.next());
    s.glow(0, 0, 0.09, col, 0.7 * pg, 2.4);
    s.glow(0, 0, 0.035, hot, 1.2, 2.5);
    s.disc(0, 0, 0.018, hot, 1, 0.3, true);
    s.glint(0, 0, 0.09, hot, 0.65, t * Math.PI + 0.15 * (fr.next() - 0.5));
  },
});

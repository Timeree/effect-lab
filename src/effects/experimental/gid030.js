import { defineEffect, TAU, clamp, smoothstep, spawn, polar } from '../../core/index.js';

// GID-030 脉冲星扫射：中子星双极射电束持续扫过天区 —— 快速脉动 + 束内高速结点 + 残余星云环 + 背景星
// 扫射整圈数、脉动整数频率、结点整程数、星云静态 → 循环无缝。

export default defineEffect({
  id: 'exp.030',
  name: 'GID-030 脉冲星扫射',
  category: 'experimental',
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
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), hot = c.color('hot'), neb = c.color('nebula');
    const turns = Math.max(1, Math.round(p.turns));
    const F = Math.max(1, Math.round(p.pulseRate));
    const sig = 0.05 * Math.max(0.2, p.beamWidth);
    const b0 = t * TAU * turns + 0.07 * Math.sin(TAU * t); // 束轴（带轻微章动）

    // 背景星
    const nS = Math.round(c.stars.length * clamp(p.stars));
    for (let i = 0; i < nS; i++) {
      const st = c.stars[i];
      s.glint(st.x, st.y, st.s, col, st.b * (0.4 + 0.6 * Math.sin(TAU * (st.f * t + st.ph))));
    }

    // 射电束 + 残余星云（同一趟逐像素）
    s.each((x, y, px, py) => {
      const r = Math.hypot(x, y);
      if (r > 1) return;
      // 倾斜椭圆残余星云环（静态纹理）
      const de = Math.hypot(x, y / 0.42);
      const ring = Math.exp(-Math.pow((de - 0.72) / 0.045, 2)) * 0.075;
      const aa = Math.atan2(y, x);
      const nv = ring * (0.65 + 0.35 * Math.sin(aa * 7 + 2));
      if (nv > 0.005) s.addPx(px, py, neb[0], neb[1], neb[2], nv);
      if (r < 0.015) return;
      // 双极束：绕束轴的高斯截面（锥形，近窄远宽）+ 沿束传播的脉动波
      let da = aa - b0;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      const sw = sig * (0.35 + r);
      const b1 = Math.exp(-(da * da) / (2 * sw * sw));
      let da2 = aa - b0 - Math.PI;
      da2 = Math.atan2(Math.sin(da2), Math.cos(da2));
      const b2 = Math.exp(-(da2 * da2) / (2 * sw * sw));
      const falloff = smoothstep(0.035, 0.16, r) * (1 - smoothstep(0.72, 0.98, r));
      const pulse = 0.55 + 0.45 * Math.sin(TAU * F * t - r * 6);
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

    // 束内高速结点（随束旋转、向外奔跑）
    for (let k = 0; k < 4; k++) {
      const u = (k / 4 + t * 3) % 1;
      const [x, y] = polar(b0, 0.16 + 0.72 * u);
      s.glow(x, y, 0.035, col, Math.sin(Math.PI * u) * 0.35, 2);
      s.glint(x, y, 0.032, hot, Math.sin(Math.PI * u) * 0.5, b0);
    }

    // 中子星：快速脉动 + 十字星芒
    const pg = 0.7 + 0.3 * Math.sin(TAU * F * t);
    s.glow(0, 0, 0.09, col, 0.7 * pg, 2.4);
    s.glow(0, 0, 0.035, hot, 1.2, 2.5);
    s.disc(0, 0, 0.018, hot, 1, 0.3, true);
    s.glint(0, 0, 0.09, hot, 0.65, t * Math.PI);
  },
});

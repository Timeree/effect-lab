import { defineEffect, TAU, smoothstep, pulse, spawn, mix, clamp } from '../../core/index.js';

// 闪烁警示：信标 / 警报灯
// 增强：每次闪光向外推出冲击环、核心/星芒逐帧抖动、
//      环绕火花随闪光包络明灭，旋转警灯补上扫过的弧高光。
export default defineEffect({
  id: 'flash.blink',
  name: '闪烁警示',
  category: 'flash',
  desc: '信标、警报灯：常亮闪烁、频闪、旋转警灯三种样式，带外扩冲击环与环绕火花',
  loop: true,
  fps: 16,
  params: { color: '#ff3b4e', core: '#ffffff', count: 2, radius: 0.5, sparks: 10, style: 'blink' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['blink', '闪烁'], ['strobe', '频闪'], ['siren', '旋转警灯']] },
    { key: 'count', label: '次数/循环', type: 'range', min: 1, max: 8, step: 1 },
    { key: 'radius', label: '大小', type: 'range', min: 0.2, max: 0.7, step: 0.01 },
    { key: 'sparks', label: '环绕火花', type: 'int', min: 0, max: 20, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => ({
      a: r.angle(), w: r.int(1, 2) * r.sign(), rr: r.range(0.45, 1.5), sz: r.range(0.012, 0.028),
      ph: r.next(), b: r.range(0.4, 1), wob: r.range(0.01, 0.05),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame); // 每帧独立：亮度/星芒逐帧跳动
    const fl = 0.84 + 0.32 * fr.next();
    const n = Math.max(1, Math.round(p.count));
    const ph0 = c.rngAt(0).next();
    const cyc = ((t + ph0) * n) % 1; // 种子定起始相位；n = 每循环闪烁次数
    const R = p.radius;
    let env = 0; // 当前闪光包络 → 驱动环绕火花亮度
    if (p.style === 'strobe') {
      // 每个周期两次短促的强闪
      const on = Math.max(pulse(cyc, 0, 0.04, 0.1, 0.2), pulse(cyc, 0.3, 0.34, 0.4, 0.52));
      env = on;
      s.glow(0, 0, R * 1.25, col, on * fl, 1.5);
      s.glow(0, 0, R * 0.5, core, on * 1.3 * fl, 2);
      s.glint(0, 0, R * 1.5, core, on * fl, Math.PI / 4 + fr.angle() * 0.02, 0.08);
      // 两段脉冲各推出一圈外扩冲击环
      for (const st of [0.05, 0.34]) {
        const u = clamp((cyc - st) / 0.42, 0, 1);
        if (cyc > st && u < 1) {
          const al = Math.pow(1 - u, 1.8) * 0.55 * fl;
          s.ring(0, 0, R * (0.35 + 1.4 * u), 0.03 + 0.04 * u, col, al, 0.7);
          s.ring(0, 0, R * (0.35 + 1.4 * u) * 0.92, 0.015, core, al * 0.7, 0.7);
        }
      }
    } else if (p.style === 'siren') {
      const a = t * TAU; // 整圈 → 无缝
      env = 0.55 + 0.45 * Math.sin(TAU * 2 * t);
      s.each((x, y, px, py) => {
        const d = Math.hypot(x, y);
        if (d > R * 1.7) return;
        const ca = Math.cos(Math.atan2(y, x) - a);
        const beam = Math.pow(Math.max(0, ca), 5) + Math.pow(Math.max(0, -ca), 5);
        const v = beam * Math.max(0, 1 - d / (R * 1.7)) * (0.5 + 0.5 * (1 - d / (R * 1.7))) * fl;
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], v);
      });
      s.glow(0, 0, R * 0.32, core, fl, 2);
      // 随旋转扫过的窄弧高光
      s.arc(0, 0, R * 0.85, 0.02, a - 0.4, a + 0.4, core, 0.35 * fl, 0.8);
      s.arc(0, 0, R * 0.85, 0.02, a + Math.PI - 0.4, a + Math.PI + 0.4, core, 0.25 * fl, 0.8);
    } else {
      const on = smoothstep(0, 0.08, cyc) * (1 - smoothstep(0.45, 0.62, cyc));
      env = on;
      s.glow(0, 0, R, col, on * 0.9 * fl, 2);
      s.glow(0, 0, R * 0.36, core, on * fl, 2);
      s.glint(0, 0, R * 1.35, col, on * 0.85 * fl, fr.angle() * 0.02, 0.06);
      // 信标每次亮起向外推出冲击环
      const u = clamp((cyc - 0.06) / 0.5, 0, 1);
      if (cyc > 0.06 && u < 1) {
        const al = Math.pow(1 - u, 1.8) * 0.5 * fl;
        s.ring(0, 0, R * (0.4 + 1.5 * u), 0.035 + 0.04 * u, col, al, 0.7);
        s.ring(0, 0, R * (0.4 + 1.5 * u) * 0.9, 0.016, core, al * 0.7, 0.7);
      }
    }
    // 环绕火花：整数圈轨道，亮度跟随闪光包络；只在内圈附近明灭
    for (const sp of c.sparks) {
      const a = sp.a + t * TAU * sp.w;
      const rr = R * sp.rr * (1 + 0.12 * Math.sin(TAU * (t + sp.ph)));
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const al = clamp(env * (0.6 + 0.6 * fr.next()) * sp.b, 0, 1);
      if (al < 0.05) continue;
      const c2 = mix(col, core, 0.35);
      const da = a - 0.28 * Math.sign(sp.w);
      s.line(x, y, Math.cos(da) * rr, Math.sin(da) * rr, sp.sz * 0.35, c2, al * 0.85, true, 0.75);
      s.glow(x, y, sp.sz * 1.2, core, al * 0.55, 2);
    }
  },
});

import { defineEffect, TAU, smoothstep, spawn, mix } from '../../core/index.js';

// 能量环绕：环绕角色的流动能量焰，带环绕星屑与升腾余烬
// 增强：焰带边缘被噪声撕出火舌、半径/强度逐帧明灭、星屑拖尾、
//      余烬沿环升腾并在整循环内淡入淡出。
export default defineEffect({
  id: 'light.aura',
  name: '能量环绕',
  category: 'light',
  desc: '被噪声撕出火舌的流动能量焰，带拖尾星屑与升腾余烬',
  loop: true,
  fps: 16,
  params: { color: '#7d5cff', core: '#efe6ff', radius: 0.5, width: 0.28, intensity: 1.1, sparks: 10, embers: 12, style: 'ring' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['ring', '环绕'], ['rise', '升腾']] },
    { key: 'radius', label: '环绕半径', type: 'range', min: 0.2, max: 0.8, step: 0.01 },
    { key: 'width', label: '焰宽', type: 'range', min: 0.08, max: 0.5, step: 0.01 },
    { key: 'intensity', label: '强度', type: 'range', min: 0.2, max: 2, step: 0.01 },
    { key: 'sparks', label: '星屑数', type: 'range', min: 0, max: 30, step: 1 },
    { key: 'embers', label: '升腾余烬', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.3 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), Math.round(c.p.sparks), (r) => ({
      a: r.angle(), turns: r.pick([1, 1, 2]) * r.sign(), rr: r.range(-0.1, 0.32), size: r.range(0.06, 0.12), ph: r.next(),
    }));
    c.embers = spawn(c.fork('embers'), Math.max(0, Math.round(c.p.embers)), (r) => ({
      a: r.angle(), rad: r.range(0.4, 1.0), rise: r.range(0.22, 0.55), w: r.int(1, 2),
      sway: r.range(0.02, 0.06), ph: r.next(), sz: r.range(0.01, 0.024), b: r.range(0.4, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame); // 每帧独立：亮度/火舌逐帧跳动
    const fl = 0.85 + 0.3 * fr.next();
    const R0 = Math.max(0.1, p.radius), W = Math.max(0.02, p.width), P = 4; // 整数周期 → 首尾无缝
    const rise = p.style === 'rise';
    const reach = W * 1.35 + 0.03;
    s.each((x, y, px, py) => {
      const d = Math.hypot(x, y);
      if (d > R0 + reach || d < Math.max(0, R0 - reach)) return;
      const a0 = Math.atan2(y, x);
      // 角度域湍流：焰带整体轻微扭动
      const aw = (noise.pfbm2(Math.cos(a0) * 2 + 11, Math.sin(a0) * 2 - t * P, P, 2) - 0.5) * 0.18;
      const a = a0 + aw * (rise ? 0.4 : 1);
      let n;
      if (rise) n = noise.pfbm2(x * 4 + 5, y * 3 + t * P, P, 3);
      else n = noise.pfbm2(Math.cos(a) * 2.2 + 5, Math.sin(a) * 2.2 + 5 - t * P, P, 3);
      // 内外缘被噪声撕出的火舌 → 焰宽不规则
      const tongue = noise.pfbm2(Math.cos(a) * 4.5 + 2, Math.sin(a) * 4.5 - t * P, P, 2) - 0.5;
      const bandW = W * (1 + 0.22 * tongue);
      const band = d < R0 ? smoothstep(R0 - bandW, R0, d) : 1 - smoothstep(R0, R0 + bandW, d);
      const v = band * band * Math.pow(n, 1.7) * 2.1 * p.intensity * fl;
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
      const k = v * v * 0.55;
      if (k > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, k));
      // 主半径处的细亮脊：让能量环有清晰边界
      const rim = Math.exp(-Math.pow((d - R0) / (W * 0.2), 2)) * 0.16 * p.intensity * fl;
      if (rim > 0.01) {
        const rc = mix(col, core, 0.6);
        s.addPx(px, py, rc[0], rc[1], rc[2], rim);
      }
    });
    // 环绕星屑：整数圈轨道 + 短拖尾 + 逐帧闪烁
    for (const sp of c.sparks) {
      const a = sp.a + sp.turns * t * TAU; // 整数圈 → 无缝
      const rr = R0 + sp.rr + 0.02 * Math.sin(TAU * (t * 2 + sp.ph));
      const tw = 0.5 + 0.5 * Math.sin((t + sp.ph) * TAU);
      const x = Math.cos(a) * rr, y = Math.sin(a) * rr;
      const da = a - Math.sign(sp.turns) * 0.18;
      const c2 = mix(col, core, 0.45);
      s.line(Math.cos(da) * rr, Math.sin(da) * rr, x, y, sp.size * 0.25, c2, (0.3 + 0.55 * tw) * fl, true, 0.7);
      s.glint(x, y, sp.size * (0.4 + 0.6 * tw), core, (0.35 + 0.65 * tw) * fl, a);
    }
    // 升腾余烬：整循环上升一次，两端淡入淡出
    for (const e of c.embers) {
      const u = (e.ph + t) % 1;
      const ang = e.a + t * TAU * e.w + Math.sin(TAU * (t + e.ph)) * 0.25;
      const rr = R0 * e.rad * (0.9 + 0.12 * Math.sin(TAU * (t * 2 + e.ph)));
      const x = Math.cos(ang) * rr + Math.sin(TAU * (t * 2 + e.ph)) * e.sway;
      const y = Math.sin(ang) * rr - e.rise * u + Math.sin(TAU * (t + e.ph)) * e.sway * 0.5;
      const env = Math.sin(Math.PI * u);
      const a = env * env * e.b * (0.5 + 0.7 * fr.next()) * fl;
      const c2 = mix(col, core, 0.45);
      s.line(x, y + 0.035, x, y, e.sz * 0.5, c2, a * 0.8, true, 0.85);
      s.glow(x, y, e.sz * 1.4, a > 0.5 ? core : col, a * 0.5, 2);
    }
  },
});

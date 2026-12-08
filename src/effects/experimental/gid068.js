import { defineEffect, TAU, fract, clamp, smoothstep, spawn, ramp, mix, scale } from '../../core/index.js';

// GID-068 升级光柱：竖直光柱 + 升腾光粒 + 地面扩散光环 + 顶部星芒
export default defineEffect({
  id: 'exp.068',
  name: 'GID-068 升级光柱',
  category: 'experimental',
  desc: '一道竖直光柱从天而降，光粒沿柱体不断上浮，地面光环扩散，顶部星光炸开',
  loop: true,
  fps: 16,
  frames: 18,
  params: { color: '#ffd23f', core: '#fffbe6', width: 0.24, height: 1.6, sparkles: 16, radius: 0.55 },
  schema: [
    { key: 'color', label: '光柱色', type: 'color' },
    { key: 'core', label: '光芯色', type: 'color' },
    { key: 'width', label: '光柱宽度', type: 'range', min: 0.1, max: 0.4, step: 0.01 },
    { key: 'height', label: '光柱高度', type: 'range', min: 0.9, max: 2, step: 0.01 },
    { key: 'sparkles', label: '光粒数', type: 'range', min: 0, max: 30, step: 1 },
    { key: 'radius', label: '地面光环', type: 'range', min: 0.3, max: 0.85, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.28 },
  init(c) {
    c.sparkles = spawn(c.fork('sparkles'), Math.round(c.p.sparkles), (r) => ({
      ph: r.next(), x: r.range(-0.85, 0.85), amp: r.range(0.02, 0.07),
      size: r.range(0.03, 0.06), tw: r.next(),
    }));
    // 绕光柱螺旋上升的能量丝屑
    c.embers = spawn(c.fork('embers'), 14, (r) => ({
      ph: r.next(), turn: r.pick([1, -1]), a0: r.angle(),
      rr: r.range(0.9, 1.7), size: r.range(0.012, 0.03), tw: r.next(),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const W = clamp(p.width, 0.08, 0.45), H = clamp(p.height, 0.8, 2.1);
    const Rg = clamp(p.radius, 0.25, 0.9);
    const base = 0.76, top = base - H;
    const beat = 0.5 + 0.5 * Math.sin(t * TAU * 2);
    // 光柱主体：用热度场映射色带，边缘自然淡出，中心保持饱和亮芯
    s.eachIn(0, base - H * 0.5, H * 0.6 + 0.6, (x, y, px, py) => {
      if (y > base || y < top) return;
      const u = (base - y) / H;
      const taper = 1 - 0.88 * smoothstep(0.68, 1, u);
      const w = W * (0.9 + 0.1 * Math.sin(u * 3 - t * TAU * 2)) * (1 - 0.22 * smoothstep(0.5, 1, u)) * taper;
      if (w <= 0.005 || Math.abs(x) >= w) return;
      const dx = Math.abs(x) / w;
      const n = noise.pfbm2(x * 5 + 7, y * 2 - t * 4, 4, 2);
      const scan = Math.pow(0.5 + 0.5 * Math.sin(y * 9 - t * TAU * 3), 4);
      const vert = smoothstep(0, 0.04, u) * (1 - 0.75 * smoothstep(0.62, 1, u));
      const h = Math.pow(1 - dx, 1.5) * (0.55 + 0.6 * n) * (0.72 + 0.35 * scan) * vert * 0.95;
      if (h > 0.02) s.heatPx(px, py, h);
    });
    const beamRamp = ramp([
      [0, scale(col, 0.3), 0],
      [0.1, scale(col, 0.55), 0.12],
      [0.3, col, 0.55],
      [0.55, mix(col, core, 0.45), 0.92],
      [0.82, core, 1],
      [1, core, 1],
    ]);
    s.emit(beamRamp);
    // 地面光环：椭圆呼吸圈 + 一个向外扩散的波
    s.eachIn(0, base, Rg + 0.12, (x, y, px, py) => {
      const d = Math.hypot(x / Rg, (y - base) / (Rg * 0.34));
      if (d > 1.15) return;
      const rim = Math.max(0, 1 - Math.abs(d - 1) / 0.09);
      const fill = Math.pow(Math.max(0, 1 - d), 2.6) * 0.12 * (0.6 + 0.4 * beat);
      if (fill > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(0.6, fill));
      if (rim > 0.01) {
        s.addPx(px, py, col[0], col[1], col[2], Math.min(1, rim * (0.3 + 0.4 * beat)));
        s.addPx(px, py, core[0], core[1], core[2], Math.min(0.5, rim * rim * 0.4 * beat));
      }
      const u = fract(t + 0.25);
      const rr = 0.25 + 0.75 * u;
      const band = Math.max(0, 1 - Math.abs(d - rr) / 0.045) * Math.sin(u * Math.PI) * 0.45;
      if (band > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(0.7, band));
    });
    s.glow(0, base, W * 1.8, col, 0.35 + 0.18 * beat, 1.8);
    s.glow(0, base, W * 0.9, core, 0.5 + 0.2 * beat, 2);
    // 顶部炸开的星芒
    const flare = 0.65 + 0.35 * Math.sin(t * TAU * 2 + 0.7);
    s.glow(0, top + 0.06, W * 1.25, col, 0.32 * flare, 1.9);
    s.glow(0, top + 0.06, W * 0.6, core, 0.5 * flare, 2);
    // 沿光柱上浮的光粒
    for (const sp of c.sparkles) {
      const u = fract(t + sp.ph);
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const x = sp.x * W * (1 - 0.2 * u) + Math.sin((u * 2 + sp.tw) * TAU) * sp.amp;
      const y = base - 0.08 - u * H * 0.92;
      const tw = 0.55 + 0.45 * Math.sin((u * 3 + sp.tw) * TAU);
      const a = fade * tw;
      s.glow(x, y, sp.size * 2.2, col, a * 0.45, 1.7);
      if (sp.tw > 0.35) s.glint(x, y, sp.size * 1.3, core, a * 0.7, sp.tw * TAU, 0.16);
      else s.add(x, y, core, a * 0.85);
    }
    // 绕柱螺旋上升的能量丝屑：相邻采样点连成短拖尾
    for (const e of c.embers) {
      const u = fract(t + e.ph);
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const a = e.a0 + e.turn * u * TAU;
      const rr = W * e.rr * (1 - 0.18 * u);
      const x = Math.cos(a) * rr;
      const y = base - 0.06 - u * H * 0.9;
      const aa = a - e.turn * 0.36;
      const x0 = Math.cos(aa) * rr * 1.02;
      const y0 = base - 0.06 - (u - 0.045) * H * 0.9;
      const tw = 0.5 + 0.5 * Math.sin((u * 3 + e.tw) * TAU);
      s.line(x0, y0, x, y, e.size * 0.8, mix(col, core, 0.35), fade * tw * 0.5, true, 0.85);
      s.add(x, y, core, fade * tw * 0.6);
    }
    // 地面爆开的短射线，随节拍一明一灭
    const burst = Math.pow(0.5 + 0.5 * Math.sin(t * TAU * 2), 3);
    for (let i = 0; i < 6; i++) {
      const a = t * TAU + i * (TAU / 6);
      const r0 = Rg * 0.72, r1 = Rg * (0.92 + 0.24 * burst);
      const x0 = Math.cos(a) * r0, y0 = base + Math.sin(a) * r0 * 0.34;
      const x1 = Math.cos(a) * r1, y1 = base + Math.sin(a) * r1 * 0.34;
      s.line(x0, y0, x1, y1, 0.014, col, 0.08 + 0.32 * burst, true, 0.65);
      if (burst > 0.35) s.add(x1, y1, core, burst * 0.35);
    }
  },
});

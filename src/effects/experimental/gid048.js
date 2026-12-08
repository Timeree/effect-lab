import { defineEffect, TAU, clamp, fract, smoothstep, spawn } from '../../core/index.js';

// GID-048 横向沙尘暴：水平拉伸的尘雾底子 + 被风抽成横线的沙粒
export default defineEffect({
  id: 'exp.048',
  name: 'GID-048 横向沙尘暴',
  category: 'experimental',
  desc: '沙尘被强风抽成水平流线横扫画面，近处沙粒带拖尾、远处尘雾层层涌动',
  loop: true,
  bleed: true,
  fps: 16,
  frames: 20,
  params: {
    color: '#e0b877', dust: '#ffe6b8',
    grains: 100, density: 0.7, length: 0.26, tilt: 0.06, flow: 1,
  },
  schema: [
    { key: 'color', label: '沙尘色', type: 'color' },
    { key: 'dust', label: '沙粒色', type: 'color' },
    { key: 'grains', label: '沙粒数', type: 'int', min: 8, max: 120, step: 1 },
    { key: 'density', label: '尘雾浓度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'length', label: '拖尾长度', type: 'range', min: 0.04, max: 0.45, step: 0.01 },
    { key: 'tilt', label: '气流倾角', type: 'range', min: -0.35, max: 0.35, step: 0.01 },
    { key: 'flow', label: '风速档', type: 'int', min: 1, max: 3, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.1 },
  init(c) {
    const n = clamp(Math.round(c.p.grains), 0, 120);
    c.grains = spawn(c.fork('sand'), n, (r) => ({
      y: r.range(-1.05, 1.05),
      ph: r.next(),
      turns: r.int(1, 2),
      len: r.range(0.5, 1.5),
      w: r.range(0.012, 0.032),
      a: r.range(0.3, 0.72),
      bobW: r.int(1, 3),
      bobA: r.range(0.008, 0.04),
      tone: r.range(0.7, 1.1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), dust = c.color('dust');
    const density = clamp(p.density, 0, 1);
    const lenBase = clamp(p.length, 0.04, 0.45);
    const tilt = clamp(p.tilt, -0.35, 0.35);
    const flow = clamp(Math.round(p.flow), 1, 3);
    const P = 4;
    // 远层尘雾：横向拉长的可平铺噪声，形成一层层流动沙幕
    if (density > 0.002) {
      s.each((x, y, px, py) => {
        const veil = 0.06 * density * (0.55 + 0.45 * smoothstep(-1, 1, y));
        s.overPx(px, py, col[0] * 0.75, col[1] * 0.75, col[2] * 0.75, veil);
        const n1 = noise.pfbm2(x * 1.05 + t * P * flow, y * 4.6 + 2.3, P, 3);
        const n2 = noise.pfbm2(x * 2.2 + t * P * flow * 2 - 4.7, y * 7.4 - 1.1, P, 2);
        const v = n1 * 0.7 + n2 * 0.3;
        const band = 0.55 + 0.45 * smoothstep(-1, 1, y);
        const a = smoothstep(0.32, 0.7, v) * density * 0.8 * band;
        if (a <= 0.004) return;
        const light = 0.5 + 0.5 * smoothstep(0.4, 0.9, v);
        const r = col[0] * (0.82 + 0.5 * light);
        const g = col[1] * (0.82 + 0.5 * light);
        const b = col[2] * (0.82 + 0.5 * light);
        s.overPx(px, py, r, g, b, a);
        s.addPx(px, py, r, g, b, a * 0.45);
      });
    }
    // 近层沙粒：从左向右高速掠过，带渐隐拖尾和轻微上下浮动
    for (const gr of c.grains) {
      const u = fract(t * gr.turns * flow + gr.ph);
      const x = -1.35 + u * 2.7;
      const y = gr.y + tilt * (x - gr.ph) * 0.5 + gr.bobA * Math.sin((t * gr.bobW + gr.ph) * TAU);
      if (y < -1.12 || y > 1.12) continue;
      const len = lenBase * gr.len * (0.6 + 0.4 * u);
      const a = gr.a * (0.35 + 0.65 * Math.sin(Math.PI * u));
      const cc = [dust[0] * gr.tone, dust[1] * gr.tone, dust[2] * gr.tone];
      s.line(x - len, y - tilt * len * 0.5, x, y, gr.w, cc, a, true, 0.9, 0.5);
      s.glow(x, y, gr.w * 3.5 + 0.015, col, a * 0.3, 1.8);
    }
  },
});

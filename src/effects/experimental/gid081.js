import { defineEffect, TAU, clamp, mod, smoothstep } from '../../core/index.js';

// GID-081 扫描脉冲：粗亮扫描带反复掠屏，叠细扫描线与横向数据流
export default defineEffect({
  id: 'exp.081',
  name: 'GID-081 扫描脉冲',
  category: 'experimental',
  desc: '粗亮扫描带自下而上掠过全屏，带尾拖着细扫描线与横向数据流',
  loop: true,
  frames: 20,
  fps: 18,
  bleed: true,
  params: {
    color: '#38f0c8', hot: '#eaffff', accent: '#2a7dff',
    bands: 2, thickness: 0.07, density: 0.55, glow: 0.6,
  },
  schema: [
    { key: 'color', label: '扫描色', type: 'color' },
    { key: 'hot', label: '亮带色', type: 'color' },
    { key: 'accent', label: '数据流色', type: 'color' },
    { key: 'bands', label: '扫描带数', type: 'int', min: 1, max: 4, step: 1 },
    { key: 'thickness', label: '亮带粗细', type: 'range', min: 0.02, max: 0.16, step: 0.005 },
    { key: 'density', label: '扫描线密度', type: 'range', min: 0.1, max: 1, step: 0.01 },
    { key: 'glow', label: '辉光强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.25 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), hot = c.color('hot'), accent = c.color('accent');
    const nB = clamp(Math.round(p.bands), 1, 4);
    const th = clamp(Number(p.thickness) || 0.07, 0.015, 0.18);
    const dens = clamp(Number(p.density) || 0.55, 0.05, 1);
    const glow = clamp(Number(p.glow), 0, 1);
    const scan = t * TAU * 2;
    const data = t * TAU * 3;
    const seedPh = c.rngAt(707).next() * TAU; // 换种子改变纹样相位
    const scanS = scan + seedPh * 0.7;
    const dataS = data + seedPh;

    s.each((x, y, px, py) => {
      // 背景细扫描线 + 横向数据流
      const sl = Math.pow(0.5 + 0.5 * Math.sin(y * TAU * 9 + scanS), 3);
      const dash = Math.pow(0.5 + 0.5 * Math.sin(x * TAU * 4 + y * TAU * 21 - dataS), 10);
      let v = 0.035 + dens * (0.05 + 0.16 * sl + 0.1 * dash);
      let hotK = 0;

      // 粗亮扫描带：相位在首尾都位于画面外
      for (let i = 0; i < nB; i++) {
        const ph = mod(t + i / nB, 1);
        const by = -1.28 + 2.56 * ph;
        const dy = (y - by) / th;
        const band = Math.exp(-dy * dy);
        v += band * (0.4 + 0.45 * glow);
        if (band > hotK) hotK = band;
        // 带尾的细回波线
        const dy2 = (y - (by - 0.09 - 0.05 * glow)) / 0.02;
        v += Math.exp(-dy2 * dy2) * 0.16 * (1 - ph) * glow;
        // 带前的高速数据线
        const dy3 = (y - (by + 0.07)) / 0.012;
        v += Math.exp(-dy3 * dy3) * 0.1 * Math.sin(x * TAU * 3 + data * 1.5) ** 2;
      }

      const k = clamp(hotK, 0, 1);
      const r = col[0] + (hot[0] - col[0]) * k;
      const g = col[1] + (hot[1] - col[1]) * k;
      const b = col[2] + (hot[2] - col[2]) * k;
      // 数据流染色
      const dr = accent[0] * dash * 0.16 * dens;
      const dg = accent[1] * dash * 0.16 * dens;
      const db = accent[2] * dash * 0.16 * dens;
      const a = clamp(v * 0.82, 0, 0.92);
      s.addPx(px, py, r + dr, g + dg, b + db, a);
    });

    // 全屏呼吸底色，避免纯黑空屏
    const tint = 0.018 + 0.018 * (0.5 + 0.5 * Math.sin(t * TAU));
    s.rect(0, 0, 2.2, 2.2, accent, tint, true);

    // 灯管式横向高光线（跟随最强扫描带）
    for (let i = 0; i < nB; i++) {
      const ph = mod(t + i / nB, 1);
      const by = -1.28 + 2.56 * ph;
      if (by < -1.05 || by > 1.05) continue;
      const a = 0.3 * glow * (1 - smoothstep(0.85, 1, ph));
      s.rect(0, by, 2.2, 0.004, hot, a, true);
    }
  },
});

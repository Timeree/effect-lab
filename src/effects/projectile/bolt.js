import { defineEffect, TAU, spawn, mix } from '../../core/index.js';

// 激光弹：细长的能量弹（亮芯 + 外鞘），弹头朝上居中
// 叠加：逐帧能量明灭、沿弹体上行的亮带、尾部泄漏的火花
export default defineEffect({
  id: 'projectile.bolt',
  name: '激光弹',
  category: 'projectile',
  desc: '弹头朝上、居中悬停的细长能量弹：亮芯加外鞘；光弹、细针、波动三种样式',
  loop: true,
  fps: 10,
  frames: 8,
  params: { color: '#ff4d6d', core: '#ffffff', length: 0.5, width: 0.1, style: 'bolt' },
  schema: [
    { key: 'color', label: '能量色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['bolt', '光弹'], ['needle', '细针'], ['wave', '波动']] },
    { key: 'length', label: '弹体长度', type: 'range', min: 0.2, max: 0.9, step: 0.01 },
    { key: 'width', label: '弹体粗细', type: 'range', min: 0.05, max: 0.22, step: 0.005 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.35 },
  init(c) {
    // 从弹尾泄漏、向下飞散的火花（整数圈 → 无缝）
    c.sparks = spawn(c.fork('sparks'), 12, (r) => ({
      ph: r.next(), side: r.sign(), d: r.range(0.16, 0.52), w: r.int(1, 2),
      sz: r.range(0.01, 0.026), b: r.range(0.25, 0.85),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const needle = p.style === 'needle', wave = p.style === 'wave';
    const L = p.length * (needle ? 2.6 : 2.0), W = p.width * (needle ? 0.8 : 1.5);
    const tipY = -L / 2; // 弹尖朝上，整体居中
    const fr = c.rngAt(c.frame * 29 + 5);
    const jitter = fr.range(-0.005, 0.005), gain = 0.84 + 0.3 * fr.next(); // 逐帧偏移与明暗
    s.each((x, y, px, py) => {
      x += jitter;
      const al = y - tipY; // 距弹尖的距离（向下为正）
      if (al < -W || al > L) return;
      const u = al / L;
      let v, h;
      if (wave) {
        // 正弦波带：越靠后摆幅越大、越淡
        const xc = Math.sin(al * 13 + t * TAU * 3) * W * 1.5 * Math.min(1, u * 3) * (1 - 0.5 * u);
        const q = (x - xc) / (W * 0.5);
        v = Math.exp(-q * q) * Math.pow(1 - u, 0.7);
        h = Math.exp(-q * q * 5) * Math.pow(1 - u, 1.6);
      } else if (needle) {
        // 细针：细长，尾部收尖
        const q = x / (W * 0.5 * (1 - 0.75 * u) + 1e-4);
        v = Math.exp(-q * q) * Math.pow(1 - u, 1.2);
        h = Math.exp(-q * q * 4) * Math.pow(1 - u, 2.5);
      } else {
        // 光弹：胶囊形的亮芯 + 外鞘
        const d = al < 0 ? Math.hypot(al, x) : al > L * 0.8 ? Math.hypot(al - L * 0.8, x) : Math.abs(x);
        const q = d / (W * 0.5);
        v = Math.exp(-q * q * 0.8) * (1 - 0.55 * u);
        h = Math.exp(-q * q * 5) * (1 - 0.75 * u);
      }
      // 沿弹体向上流动的能量亮带
      const pulse = 0.5 + 0.5 * Math.sin(al * 22 - t * TAU * 2);
      v *= 0.7 + 0.5 * pulse;
      h *= 0.65 + 0.65 * pulse;
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v * gain));
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h * gain));
    });
    s.glow(0, tipY + L * 0.3, W * 2.6, col, 0.4 * gain, 2);
    s.glow(0, tipY + L * 0.8, W * 1.1, core, 0.12 * gain, 2); // 内层焰心
    s.glint(0, tipY, W * 1.3, core, 0.85 + 0.2 * fr.next(), 0);
    // 弹尾泄漏的火花：向外飞散并淡出，两端不可见 → 无缝
    for (const sp of c.sparks) {
      const u = (t * sp.w + sp.ph) % 1;
      const yy = tipY + L + sp.d * u;
      const xx = sp.side * (0.02 + 0.09 * u) + Math.sin(u * TAU + sp.ph * TAU) * 0.03;
      const u2 = Math.max(0, u - 0.05);
      const yy2 = tipY + L + sp.d * u2;
      const xx2 = sp.side * (0.02 + 0.09 * u2) + Math.sin(u2 * TAU + sp.ph * TAU) * 0.03;
      const al = Math.sin(Math.PI * u) * sp.b * (0.6 + 0.5 * fr.next());
      s.line(xx, yy, xx2, yy2, sp.sz * 0.9, mix(col, core, 0.4), al * 0.6, true, 0.75);
      if (sp.b > 0.55) s.glow(xx, yy, sp.sz * 1.4, col, al * 0.35, 2);
    }
  },
});

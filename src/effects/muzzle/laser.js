import { defineEffect, clamp, ease, smoothstep } from '../../core/index.js';

// 激光炮口：快速闪光 + 短而粗的光束 + 镜头光斑
export default defineEffect({
  id: 'muzzle.laser',
  name: '激光炮口',
  category: 'muzzle',
  desc: '激光炮口：快速闪光、短而粗的光束与十字镜头光斑',
  fps: 20,
  frames: 6,
  params: { color: '#ff4d6d', core: '#ffffff', length: 0.8, width: 0.2 },
  schema: [
    { key: 'color', label: '激光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'length', label: '光束长度', type: 'range', min: 0.3, max: 1.2, step: 0.01 },
    { key: 'width', label: '光束粗细', type: 'range', min: 0.06, max: 0.4, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.35 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口：画面中心偏左，随方向旋转
    const k = 1 - smoothstep(0, 0.9, t); // 闪光包络
    const L = p.length * (0.55 + 0.45 * ease.outCubic(clamp(t / 0.3)));
    const W = p.width * (0.35 + 0.65 * k);
    // 光束：亮芯 + 外鞘，末端圆头
    if (k > 0.05) {
      s.each((x, y, px, py) => {
        const rx = x - ox, ry = y - oy;
        const al = rx * cd + ry * sd, ac = -rx * sd + ry * cd;
        const d = al < 0 ? Math.hypot(al, ac) : al > L ? Math.hypot(al - L, ac) : Math.abs(ac);
        const q = d / (W * 0.5);
        if (q >= 2.4) return;
        const v = Math.exp(-q * q * 0.9) * k, h = Math.exp(-q * q * 6) * k;
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
        if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
      });
    }
    // 闪光与镜头光斑
    if (k < 0.03) return;
    s.glow(ox, oy, 0.3 + 0.2 * k, col, 0.8 * k, 2);
    s.glow(ox, oy, 0.14, core, 1.2 * k, 2);
    s.glint(ox, oy, 0.62 * k, core, k, 0);
    s.glint(ox, oy, 0.34 * k, col, k, Math.PI / 4);
    s.glint(ox + cd * L * 0.6, oy + sd * L * 0.6, 0.17 * k, col, 0.75 * k, 0);
    s.glint(ox + cd * L * 1.05, oy + sd * L * 1.05, 0.12 * k, core, 0.6 * k, 0);
    s.ring(ox, oy, 0.1 + 0.3 * ease.outCubic(t), 0.035, col, k * 0.8, 0.8);
  },
});

import { defineEffect, TAU } from '../../core/index.js';

const STEEL = [0.72, 0.76, 0.84], STEEL_HI = [0.95, 0.97, 1], HOT = [1, 0.86, 0.62];

// 子弹：弹头朝上、居中悬停，尾迹向下拖曳，轻微呼吸起伏
export default defineEffect({
  id: 'projectile.bullet',
  name: '子弹',
  category: 'projectile',
  desc: '弹头朝上、居中悬停的子弹，尾迹向下拖曳并有轻微呼吸；曳光弹、实心弹、重弹三种样式',
  loop: true,
  fps: 10,
  frames: 8,
  params: { color: '#ffb347', core: '#fff8e0', length: 0.55, width: 0.09, style: 'tracer' },
  schema: [
    { key: 'color', label: '曳光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['tracer', '曳光弹'], ['slug', '实心弹'], ['heavy', '重弹']] },
    { key: 'length', label: '尾迹长度', type: 'range', min: 0.2, max: 0.9, step: 0.01 },
    { key: 'width', label: '弹头粗细', type: 'range', min: 0.04, max: 0.16, step: 0.005 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const heavy = p.style === 'heavy', slug = p.style === 'slug';
    const W = p.width * (heavy ? 2.6 : 2.0);
    const L = p.length * (slug ? 1.1 : 1.8);
    const BL = heavy ? 0.56 : 0.48; // 弹体长度
    const bob = 0.025 * Math.sin(t * TAU); // 悬停呼吸
    const tipY = -(BL + L) / 2 + bob; // 弹尖朝上
    const tailY = tipY + BL; // 弹尾
    // 尾迹：从弹尾向下收细、变淡
    s.each((x, y, px, py) => {
      const al = y - tailY;
      if (al < 0 || al > L) return;
      const u = al / L;
      const q = Math.abs(x) / (W * (0.9 - 0.62 * u) + 1e-4);
      if (q >= 1) return;
      const k = (1 - q * q) * Math.pow(1 - u, heavy ? 0.8 : 1.25);
      s.addPx(px, py, col[0], col[1], col[2], k * 0.6);
      const h = Math.max(0, 1 - q * 2) * Math.pow(1 - u, 2.4);
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], h * 0.5);
    });
    s.glow(0, tailY - 0.02, W * 3.2, col, 0.35, 2);
    if (slug) {
      // 实心弹：钢制弹体 + 圆弧弹尖 + 高光 + 灼热尖端
      s.line(0, tailY, 0, tipY + BL * 0.34, W * 1.5, STEEL, 1, false);
      s.disc(0, tipY + BL * 0.34, W * 0.78, STEEL, 1, 0.45, false);
      s.line(-W * 0.4, tailY - 0.02, -W * 0.4, tipY + BL * 0.5, W * 0.34, STEEL_HI, 1, false);
      s.disc(0, tipY + BL * 0.26, W * 0.34, HOT, 1, 0.3, true);
    } else {
      // 曳光弹：发光弹体 + 弹尖小帽
      s.line(0, tailY - 0.02, 0, tipY + 0.04, W * 1.1, core, 0.92, true);
      s.disc(0, tipY + 0.05, W * 0.62, [1, 1, 1], 1, 0.45, true);
      s.glow(0, tipY + 0.12, W * 2.4, col, 0.5, 2);
      if (heavy) {
        // 重弹：弹尖前的弓形激波 + 两侧拖出的火星
        s.arc(0, tipY + BL * 0.42, W * 1.6, 0.05, -2.45, -0.7, col, 0.8, 0.5);
        s.line(-W * 1.15, tipY + BL * 0.72, -W * 2.1, tipY + BL * 1.5, 0.05, col, 0.75, true, 0.4);
        s.line(W * 1.15, tipY + BL * 0.72, W * 2.1, tipY + BL * 1.5, 0.05, col, 0.75, true, 0.4);
        s.glint(0, tipY - W * 0.4, 0.2, core, 0.9, 0);
      }
    }
  },
});

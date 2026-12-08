import { defineEffect, TAU, spawn, mix } from '../../core/index.js';

const STEEL = [0.72, 0.76, 0.84], STEEL_HI = [0.95, 0.97, 1], HOT = [1, 0.86, 0.62];

// 子弹：弹头朝上、居中悬停，尾迹向下拖曳，轻微呼吸起伏
// 叠加：逐帧明灭、向下飘散的余烬火星、尾部火舌与弹尖闪光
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
  init(c) {
    // 沿尾迹洒落的余烬：整数圈 → 首尾无缝
    c.embers = spawn(c.fork('embers'), 16, (r) => ({
      ph: r.next(), x0: r.range(-0.6, 0.6), sway: r.range(0.02, 0.08), w: r.int(1, 2),
      sz: r.range(0.01, 0.026), b: r.range(0.25, 0.7), c: r.range(0, 1),
    }));
    // 尾迹边缘跳动的火舌
    c.licks = spawn(c.fork('licks'), 6, (r) => ({
      ph: r.next(), x0: r.range(-0.5, 0.5), len: r.range(0.18, 0.42), w: r.int(1, 2),
    }));
  },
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
    // 逐帧独立随机：明灭与闪光（帧间跳变，循环回到同一帧时复现）
    const fr = c.rngAt(c.frame * 53 + 11);
    const gain = 0.82 + 0.34 * fr.next();
    // 尾迹：从弹尾向下收细、变淡
    s.each((x, y, px, py) => {
      const al = y - tailY;
      if (al < 0 || al > L) return;
      const u = al / L;
      const q = Math.abs(x) / (W * (0.9 - 0.62 * u) + 1e-4);
      if (q >= 1) return;
      const k = (1 - q * q) * Math.pow(1 - u, heavy ? 0.8 : 1.25);
      s.addPx(px, py, col[0], col[1], col[2], k * 0.6 * gain);
      const h = Math.max(0, 1 - q * 2) * Math.pow(1 - u, 2.4);
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], h * 0.5 * gain);
    });
    s.glow(0, tailY - 0.02, W * 3.2, col, 0.34 * gain, 2);
    // 尾迹边缘的细小火舌：两端淡入淡出 → 无缝
    for (const li of c.licks) {
      const u = (t * li.w + li.ph) % 1;
      const yy = tailY + L * 1.06 * u;
      const xx = li.x0 * W * 1.5 + Math.sin(u * TAU * li.w + li.ph * TAU) * 0.014;
      const al = Math.sin(Math.PI * u) * 0.4 * gain;
      s.line(xx, yy, xx, yy + li.len * 0.3, 0.018, mix(col, core, 0.35), al, true, 0.9);
    }
    if (slug) {
      // 实心弹：钢制弹体 + 圆弧弹尖 + 高光 + 灼热尖端
      s.line(0, tailY, 0, tipY + BL * 0.34, W * 1.5, STEEL, 1, false);
      s.disc(0, tipY + BL * 0.34, W * 0.78, STEEL, 1, 0.45, false);
      s.line(-W * 0.4, tailY - 0.02, -W * 0.4, tipY + BL * 0.5, W * 0.34, STEEL_HI, 1, false);
      s.disc(0, tipY + BL * 0.26, W * 0.34, HOT, 1, 0.3, true);
      // 钢体上随帧跳动的反光
      s.glint(-W * 0.4, tipY + BL * (0.5 + 0.18 * fr.next()), W * 0.9, STEEL_HI, 0.35 + 0.3 * fr.next(), 0, 0.18);
    } else {
      // 曳光弹：发光弹体 + 弹尖小帽
      s.line(0, tailY - 0.02, 0, tipY + 0.04, W * 1.1, core, 0.92, true);
      s.disc(0, tipY + 0.05, W * 0.62, [1, 1, 1], 1, 0.45, true);
      s.glow(0, tipY + 0.12, W * 2.4, col, 0.5 * gain, 2);
      // 弹尖十字闪光逐帧变化
      s.glint(0, tipY + 0.02, W * (1.2 + 0.5 * fr.next()), core, 0.5 + 0.4 * fr.next(), fr.next() * Math.PI);
      if (heavy) {
        // 重弹：弹尖前的弓形激波 + 两侧拖出的火星
        s.arc(0, tipY + BL * 0.42, W * 1.6, 0.05, -2.45, -0.7, col, 0.8, 0.5);
        s.line(-W * 1.15, tipY + BL * 0.72, -W * 2.1, tipY + BL * 1.5, 0.05, col, 0.75, true, 0.4);
        s.line(W * 1.15, tipY + BL * 0.72, W * 2.1, tipY + BL * 1.5, 0.05, col, 0.75, true, 0.4);
        s.glint(0, tipY - W * 0.4, 0.2, core, 0.9, 0);
      }
    }
    // 余烬：从弹尾向下洒落、闪烁后消散
    for (const e of c.embers) {
      const u = (t * e.w + e.ph) % 1;
      const yy = tailY + L * 1.28 * u;
      const xx = e.x0 * W * 1.3 + e.sway * Math.sin(u * TAU * e.w + e.ph * TAU);
      const al = Math.sin(Math.PI * u) * e.b * (0.55 + 0.55 * fr.next());
      s.glow(xx, yy, e.sz * (1 + 0.8 * u), mix(col, core, e.c), al * 0.5, 2);
      if (e.b > 0.52) s.glint(xx, yy, e.sz * 1.6, core, al * 0.5, e.ph * 3);
    }
  },
});

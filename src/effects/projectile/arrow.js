import { defineEffect, TAU, mod, spawn } from '../../core/index.js';

// 魔法箭：弹头朝上居中悬停，身后拖着向下飘散的星屑
export default defineEffect({
  id: 'projectile.arrow',
  name: '魔法箭',
  category: 'projectile',
  desc: '弹头朝上、居中悬停的魔法箭，身后拖着向下飘散的星屑；光箭、星矢、箭羽三种样式',
  loop: true,
  fps: 9,
  frames: 8,
  params: { color: '#c58bff', core: '#ffffff', trail: 0.9, style: 'arrow' },
  schema: [
    { key: 'color', label: '魔法色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['arrow', '光箭'], ['star', '星矢'], ['chevron', '箭羽']] },
    { key: 'trail', label: '星屑尾迹', type: 'range', min: 0.2, max: 1.4, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.dust = spawn(c.fork('dust'), 18, (r, i) => ({
      delay: (i + r.next()) / 18, x: r.range(-0.26, 0.26), size: r.range(0.13, 0.22), ph: r.next(), k: r.int(1, 3),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const star = p.style === 'star', chev = p.style === 'chevron';
    const bob = 0.024 * Math.sin(t * TAU); // 悬停呼吸
    const tipY = -0.55 + bob; // 箭尖朝上
    const tailY = tipY + 0.8; // 箭尾
    const life = 0.6; // 星屑寿命：占一个循环的比例
    const DT = 0.3 + p.trail * 0.55; // 星屑下飘距离
    // 逐帧独立随机：闪烁抖动 / 箭尖迸出的火花
    const fr = c.rngAt(c.frame * 41 + 9);
    // 星屑尾迹：从箭尾向下飘散，闪烁、变小、消散
    for (const d of c.dust) {
      const age = mod(t - d.delay, 1);
      if (age > life) continue;
      const k = age / life;
      const tw = 0.5 + 0.5 * Math.sin((t * d.k + d.ph) * TAU); // 整数次闪烁 → 无缝
      const jf = 0.7 + 0.5 * fr.next();
      s.glint(d.x * (0.3 + 0.7 * k), tailY + DT * age, d.size * (1 - 0.55 * k) * (0.55 + 0.45 * tw), k < 0.4 ? core : col, (1 - k) * (0.45 + 0.55 * tw) * jf, d.ph * 3);
    }
    // 箭尖附近逐帧迸出的小火花：围绕箭尖旋转并明灭
    for (let i = 0; i < 4; i++) {
      const a = fr.angle();
      const rr = 0.12 + 0.16 * fr.next();
      const sx = Math.cos(a) * rr, sy = tipY + 0.1 + Math.sin(a) * rr * 0.8;
      const al = 0.25 + 0.45 * fr.next();
      s.glint(sx, sy, 0.03 + 0.04 * fr.next(), i % 2 ? core : col, al, a);
    }
    // 箭头
    if (star) {
      s.line(0, tipY + 0.1, 0, tipY + 0.1 + p.trail * 0.9, 0.07, col, 0.7, true, 0.95);
      s.glint(0, tipY + 0.08, 0.4, core, 1, 0, 0.14);
      s.glint(0, tipY + 0.08, 0.26, col, 1, Math.PI / 4, 0.2);
    } else if (chev) {
      // 两道向上的箭羽
      for (let i = 0; i < 2; i++) {
        const y0 = tailY - i * 0.16, a = 1 - i * 0.4;
        s.line(0, y0, -0.18, y0 - 0.24, 0.08, i ? col : core, a, true, 0.5);
        s.line(0, y0, 0.18, y0 - 0.24, 0.08, i ? col : core, a, true, 0.5);
      }
    } else {
      // 三角箭头 + 光杆
      s.line(0, tailY - 0.03, 0, tipY + 0.16, 0.075, col, 0.75, true, 0.95);
      s.eachIn(0, tipY + 0.14, 0.22, (x, y, px, py) => {
        const al = y - tipY, k = 1 - Math.abs(x) / (al * 0.66 + 1e-4);
        if (al < 0 || al > 0.28 || k <= 0) return;
        s.addPx(px, py, col[0], col[1], col[2], 0.9);
        if (k > 0.35) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, (k - 0.35) * 1.8));
      });
    }
    s.glow(0, tipY + 0.1, 0.46, col, 0.4 + 0.14 * fr.next(), 2);
    s.glow(0, tipY + 0.1, 0.22, core, 0.12 + 0.08 * fr.next(), 2.2); // 内层锐利光点
  },
});

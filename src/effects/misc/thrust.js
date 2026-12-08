import { defineEffect, TAU, energyRamp, spawn, mix } from '../../core/index.js';

// 推进器：循环的推进器尾焰（尾焰沿方向喷出，喷口在反方向）
export default defineEffect({
  id: 'misc.thrust',
  name: '推进器',
  category: 'misc',
  desc: '循环的推进器尾焰：火焰、离子、等离子三种样式；移动鼠标改变喷射方向',
  loop: true,
  fps: 12,
  frames: 8,
  interactive: { hint: '移动鼠标改变喷射方向' },
  params: { color: '#ff7a2e', core: '#fff3c4', length: 1.3, width: 0.55, style: 'flame', angle: 180 },
  schema: [
    { key: 'color', label: '尾焰色', type: 'color' },
    { key: 'core', label: '焰心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['flame', '火焰'], ['ion', '离子'], ['plasma', '等离子']] },
    { key: 'length', label: '长度', type: 'range', min: 0.3, max: 1.5, step: 0.01 },
    { key: 'width', label: '宽度', type: 'range', min: 0.1, max: 0.7, step: 0.01 },
    { key: 'angle', label: '方向', type: 'range', min: -180, max: 180, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.3 },
  init(c) {
    // 沿喷流方向飞散、逃逸的余烬（整数圈 → 无缝）
    c.embers = spawn(c.fork('embers'), 34, (r) => ({
      ph: r.next(), off: r.range(-1, 1), sp: r.range(0.5, 1.5), sz: r.range(0.01, 0.026),
      b: r.range(0.3, 0.9), f: r.int(1, 3),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const ion = p.style === 'ion', plasma = p.style === 'plasma';
    const dir = c.angle('angle'), cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -cd * 0.74, oy = -sd * 0.74; // 喷口位置
    const W = p.width, P = 4; // 整数周期 → 无缝
    const L = p.length * (ion ? 0.94 + 0.06 * Math.sin(t * TAU * 2) : 0.85 + 0.15 * Math.sin(t * TAU * 3) * Math.sin(t * TAU * 2 + 1));
    const ramp = energyRamp(col, core, ion ? 0.45 : plasma ? 0.5 : 0.3);
    // 逐帧独立随机：火焰明灭 / 喷口闪烁
    const fr = c.rngAt(c.frame * 27 + 9);
    const jp = 0.72 + 0.5 * fr.next();
    s.line(ox - cd * 0.16, oy - sd * 0.16, ox, oy, W * 0.75, [0.5, 0.55, 0.65], 1, false); // 喷口
    s.each((x, y, px, py) => {
      const rx = x - ox, ry = y - oy;
      const u = rx * cd + ry * sd; // 沿喷流方向
      if (u <= 0 || u > L * 1.15) return;
      const v = ry * cd - rx * sd; // 垂直方向
      const k = u / L;
      let h;
      if (ion) {
        const w = W * 0.34 * (1 - 0.45 * k);
        const dia = 0.5 + 0.5 * Math.cos(u * 15 - t * TAU * 2); // 激波菱形
        h = Math.pow(Math.max(0, 1 - Math.abs(v) / w), 1.5) * Math.pow(1 - k, 0.45) * (0.55 + 0.75 * dia);
      } else {
        // 噪声沿喷流滚动；等离子用更高频、更强的侵蚀 → 碎成一团团的湍流
        const n = noise.pfbm2(v * (plasma ? 6 : 4) + (plasma ? 9 : 3), u * (plasma ? 5 : 3.5) - t * P * (plasma ? 2 : 1), P, 3);
        const w = W * (plasma ? 0.6 : 0.5) * Math.pow(Math.max(0, 1 - k), plasma ? 0.35 : 0.42) * (plasma ? 1 : 0.8 + 0.25 * Math.sin(u * 7 - t * TAU * 2));
        if (w <= 0.001) return;
        const e = Math.abs(v) / w / (plasma ? 0.35 + 1.3 * n : 0.55 + 0.9 * n);
        if (e >= 1) return;
        const tex = plasma ? (0.1 + 2.4 * n * n) * (0.7 + 0.4 * Math.sin(u * 13 - t * TAU * 3)) : 0.35 + 1.4 * n;
        h = Math.pow(1 - e, plasma ? 0.6 : 0.8) * (1 - 0.6 * k) * tex;
      }
      if (h * 1.7 > 0.02) s.heatPx(px, py, h * 1.7);
    });
    s.emit(ramp, false, 0.9 + 0.2 * fr.next());
    // 喷流中飞散的余烬
    for (const e of c.embers) {
      const u = (e.ph + t * 2) % 1; // 整 2 次循环 → 无缝
      const along = L * (0.12 + 0.95 * u) * e.sp;
      const off = e.off * W * (0.4 + 0.55 * u);
      const x = ox + cd * along - sd * off;
      const y = oy + sd * along + cd * off;
      const al = Math.sin(Math.PI * u) * e.b * jp;
      const tl = 0.05 * (0.4 + u);
      s.line(x, y, x - cd * tl, y - sd * tl, e.sz * 0.8, mix(col, core, 0.4), al * 0.7, true, 0.8);
      s.glow(x, y, e.sz * 1.8, e.f % 2 ? col : core, al * 0.4, 2);
    }
    // 离子样式的激波菱形高光
    if (ion || plasma) {
      for (let k = 1; k <= 3; k++) {
        const u = (k / 4 + t) % 1;
        const along = L * 0.9 * u;
        const x = ox + cd * along, y = oy + sd * along;
        s.glint(x, y, W * 0.22 * (1 - 0.5 * u), core, 0.35 * jp * Math.sin(Math.PI * u), dir);
      }
    }
    s.disc(ox, oy, W * 0.7, col, 0.5 * jp, 1, true);
    s.disc(ox + cd * 0.06, oy + sd * 0.06, W * 0.28, core, 0.8, 1, true);
    s.glow(ox, oy, W * 1.1, col, 0.2 * jp, 2); // 喷口光晕
  },
});

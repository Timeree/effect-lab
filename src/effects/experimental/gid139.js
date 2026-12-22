import { defineEffect, clamp, mix } from '../../core/index.js';

// GID-139 数据洪流：数字空间的字符雨，亮头拖尾的流光、扫描线与故障闪烁，可无缝循环
export default defineEffect({
  id: 'exp.139',
  name: 'GID-139 数据洪流',
  category: 'experimental',
  desc: '数字空间的字符雨：亮头拖尾的流光、扫描线与故障闪烁，可无缝循环',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#5cf2c8', core: '#eafff8', accent: '#4d8fff', columns: 18, flow: 0.8, glitch: 0.5 },
  schema: [
    { key: 'color', label: '数据色', type: 'color' },
    { key: 'core', label: '亮头色', type: 'color' },
    { key: 'accent', label: '异常色', type: 'color' },
    { key: 'columns', label: '字符列数', type: 'int', min: 4, max: 26, step: 1 },
    { key: 'flow', label: '流速', type: 'range', min: 0.3, max: 1.5, step: 0.01 },
    { key: 'glitch', label: '故障强度', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.26 },
  init(c) {
    const r = c.fork('cols');
    c.cols = Array.from({ length: 26 }, () => ({
      x: r.range(-0.92, 0.92), ph: r.next(), sp: r.pick([2, 2, 3, 4]),
      len: r.range(0.18, 0.4), b: r.range(0.4, 1), g: r.int(3, 7),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const cycleT = t % 1;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 53 + 7);
    const flow = clamp(p.flow, 0.3, 1.5);
    const glitch = clamp(p.glitch, 0, 1);
    // 背景网格：极淡的竖线与横线（数字空间感）
    for (let i = -5; i <= 5; i++) {
      s.line(i * 0.19, -0.95, i * 0.19, 0.95, 0.006, col, 0.05, true);
    }
    for (let j = -4; j <= 4; j++) {
      s.line(-0.95, j * 0.21, 0.95, j * 0.21, 0.006, col, 0.04, true);
    }
    // 字符雨：每列一条亮头拖尾流光，头部亮、尾部渐隐
    const nc = Math.round(clamp(p.columns, 4, 26));
    for (let i = 0; i < nc; i++) {
      const q = c.cols[i];
      // flow 持续调节环内快慢；整数净圈数使每列仍能准确回到原位。
      // flow 范围内相位导数最小为 0.3，保证字符始终向下移动。
      const phase = q.sp * (cycleT + ((flow - 1) / (Math.PI * 2)) * Math.sin(Math.PI * 2 * cycleT));
      const u = (phase + q.ph) % 1;
      const headY = -0.95 + u * 1.9;
      // 拖尾：分段渐隐
      const segs = 8;
      for (let j = 0; j < segs; j++) {
        const y1 = headY - (j / segs) * q.len;
        const y2 = headY - ((j + 1) / segs) * q.len;
        if (y2 > 0.98) continue;
        const env = Math.pow(1 - j / segs, 1.8) * q.b * (j === 0 ? 0.72 : 0.64);
        const cc = j === 0 ? core : mix(col, acc, j / segs * 0.6);
        // 逐段"字符"抖动：每段横向微移（逐帧随机 → 数据变化感）
        const gx = (fr.next() - 0.5) * 0.02 * glitch;
        s.line(q.x + gx, y1, q.x + gx, y2, 0.022, cc, env, true, 0.3, 0.6);
      }
      // 亮头
      s.glow(q.x, Math.min(headY, 0.98), 0.032, core, 0.6 * q.b * (0.75 + 0.25 * fr.next()), 2);
      s.glint(q.x, Math.min(headY, 0.98), 0.03, core, 0.6 * q.b, fr.angle());
      // 落底消散涟光
      if (u > 0.93) {
        const k = (u - 0.93) / 0.07;
        s.glow(q.x, 0.95, 0.04 * (1 - k), col, (1 - k) * q.b * 0.4, 2);
      }
    }
    // 扫描线：自上而下扫过的亮线
    const su = (cycleT * 2) % 1;
    const sy = -0.95 + su * 1.9;
    s.line(-0.95, sy, 0.95, sy, 0.012, mix(col, core, 0.4), 0.14 * Math.sin(Math.PI * su), true, 0.2, 0.7);
    // 故障闪烁：逐帧随机的横向错位亮块
    if (fr.next() < glitch * 0.5) {
      const gy = fr.range(-0.8, 0.8);
      const gw = fr.range(0.1, 0.4);
      const gx = fr.range(-0.8, 0.4);
      s.rect(gx + gw / 2, gy, gw, 0.02, mix(col, acc, 0.5), 0.18, true);
      s.rect(gx + gw / 2 + fr.range(-0.06, 0.06), gy, gw * 0.7, 0.012, core, 0.14, true);
    }
    // 整体微光
    s.glow(0, 0, 0.9, col, 0.03, 2);
  },
});

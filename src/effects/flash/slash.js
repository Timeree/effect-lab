import { defineEffect, TAU, mod, smoothstep } from '../../core/index.js';

// 弧光斩：月牙形刀光，从起点扫向终点
export default defineEffect({
  id: 'flash.slash',
  name: '弧光斩',
  category: 'flash',
  desc: '月牙形刀光：单斩、十字斩、回旋斩三种样式',
  fps: 20,
  frames: 10,
  params: { color: '#7fe8ff', core: '#ffffff', radius: 0.7, thickness: 0.2, arc: 150, rot: -160, style: 'crescent' },
  schema: [
    { key: 'color', label: '刀光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['crescent', '单斩'], ['cross', '十字斩'], ['spin', '回旋斩']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.3, max: 0.9, step: 0.01 },
    { key: 'thickness', label: '厚度', type: 'range', min: 0.05, max: 0.4, step: 0.005 },
    { key: 'arc', label: '弧度', type: 'range', min: 40, max: 360, step: 5 },
    { key: 'rot', label: '起始角', type: 'range', min: -180, max: 180, step: 5 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius;
    const arc = p.style === 'spin' ? TAU : (p.arc * Math.PI) / 180;
    const start = (p.rot * Math.PI) / 180;
    const slash = (from, tt) => {
      if (tt <= 0 || tt >= 1) return;
      const sweep = tt * arc;
      const fade = 1 - smoothstep(0.55, 1, tt);
      const grow = 0.45 + 0.55 * smoothstep(0, 0.35, tt);
      s.eachIn(0, 0, R + p.thickness + 0.02, (x, y, px, py) => {
        const d = Math.hypot(x, y);
        const u = mod(from + sweep - Math.atan2(y, x), TAU) / arc; // 0 = 刀头，1 = 刀尾
        if (u > 1) return;
        const th = p.thickness * (0.2 + 0.8 * Math.pow(1 - u, 0.8)) * grow;
        const k = Math.max(0, 1 - Math.abs(d - R) / th);
        if (k <= 0) return;
        const tail = Math.pow(1 - u, 1.6);
        s.addPx(px, py, col[0], col[1], col[2], k * tail * fade);
        const h = k * k * k * Math.pow(1 - u, 0.8) * fade;
        if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], h);
      });
    };
    if (p.style === 'cross') {
      slash(start, t);
      slash(start + Math.PI, (t - 0.22) / 0.78);
    } else slash(start, t);
  },
});

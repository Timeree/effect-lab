import { defineEffect, smoothstep, ease } from '../../core/index.js';

// 音爆：沿前进方向推进的月牙形激波，两端拖着收向后方顶点的 V 形尾线
export default defineEffect({
  id: 'shockwave.sonic',
  name: '音爆',
  category: 'shockwave',
  desc: '沿方向推进的月牙形激波，后方拖着 V 形尾线；移动鼠标可改变前进方向',
  fps: 18,
  frames: 12,
  interactive: { hint: '移动鼠标改变激波前进方向' },
  params: { color: '#9fe8ff', core: '#ffffff', angle: 0, radius: 0.85, arcs: 3 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'angle', label: '方向', type: 'range', min: -180, max: 180, step: 1 },
    { key: 'radius', label: '推进距离', type: 'range', min: 0.4, max: 0.9, step: 0.01 },
    { key: 'arcs', label: '激波层数', type: 'range', min: 1, max: 5, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const dir = c.angle('angle');
    const cd = Math.cos(dir), sd = Math.sin(dir);
    const fade = (1 - smoothstep(0.5, 1, t)) * smoothstep(0, 0.08, t);
    if (fade <= 0.004) return;
    const n = Math.max(1, Math.round(p.arcs));
    const F = p.radius * (0.14 + 0.86 * ease.outCubic(t));
    const spread = 0.95; // 月牙半张角（弧度）
    s.eachIn(0, 0, F + 0.2, (x, y, px, py) => {
      const u = x * cd + y * sd, v = -x * sd + y * cd; // u 沿前进方向，v 垂直
      const d = Math.hypot(u, v);
      const off = Math.abs(Math.atan2(v, u)) / spread;
      if (off >= 1) return;
      const taper = Math.pow(1 - off, 0.6); // 两端收尖成月牙
      let val = 0, hot = 0;
      for (let i = 0; i < n; i++) {
        const w = Math.max(1e-3, (0.12 - 0.02 * i) * taper * (1 - 0.4 * t));
        const k = Math.max(0, 1 - Math.abs(d - F * (1 - 0.2 * i)) / w);
        const a = Math.pow(1 - i / n, 1.2);
        if (k * a > val) val = k * a;
        if (k * k * k * a > hot) hot = k * k * k * a;
      }
      if (val > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, val * fade));
      if (hot > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, hot * fade));
    });
    // 拖尾线：从月牙两端向后拖出，越往后越淡
    const loc = (u, v) => [u * cd - v * sd, u * sd + v * cd];
    for (let i = 0; i < Math.min(2, n); i++) {
      const f = F * (1 - 0.2 * i), al = fade * (i ? 0.45 : 0.85);
      const tu = f * Math.cos(spread), tv = f * Math.sin(spread);
      const eu = tu - f * 0.8, ev = tv * 0.55; // 尾端：向后并略向内收
      for (const sg of [-1, 1]) {
        const a = loc(tu, sg * tv), b = loc(eu, sg * ev), m = loc(tu + (eu - tu) * 0.4, sg * (tv + (ev - tv) * 0.4));
        s.line(a[0], a[1], b[0], b[1], 0.07, col, al, true, 0.95);
        s.line(a[0], a[1], m[0], m[1], 0.03, core, al * 0.9, true, 0.8);
      }
    }
  },
});

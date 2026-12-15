import { defineEffect, TAU, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'projectile.drill', name: '螺旋钻弹', category: 'projectile',
  desc: '双螺旋能量缠绕尖锐弹芯，环形波纹沿弹体向后流动',
  loop: true, frames: 24, fps: 18,
  interactive: { hint: '移动鼠标改变飞行方向' },
  params: { color: '#72f0d3', core: '#eefff3', angle: -90, coils: 3, length: 0.85, width: 0.16 },
  schema: [
    { key: 'color', label: '螺旋色', type: 'color' },
    { key: 'core', label: '弹芯色', type: 'color' },
    { key: 'angle', label: '飞行方向', type: 'range', min: -180, max: 180, step: 1 },
    { key: 'coils', label: '螺旋圈数', type: 'int', min: 1, max: 5, step: 1 },
    { key: 'length', label: '弹体长度', type: 'range', min: 0.4, max: 1.1, step: 0.05 },
    { key: 'width', label: '螺旋半径', type: 'range', min: 0.08, max: 0.28, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.45, bloom: 0.25 },
  init(c) { c.phase = c.fork('drill').angle(); },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const a = c.angle(), co = Math.cos(a), sn = Math.sin(a), coils = clamp(Math.round(p.coils), 1, 5);
    const point = (x, y) => [x * co - y * sn, x * sn + y * co];
    const head = point(0.4, 0), tail = point(0.4 - p.length, 0);
    s.line(...tail, ...head, 0.045, core, 0.75, true, 0);
    for (let k = 0; k < 2; k++) {
      const pts = Array.from({ length: 49 }, (_, i) => {
        const u = i / 48, phase = u * coils * TAU - t * TAU + c.phase + k * Math.PI;
        return point(0.4 - u * p.length, Math.sin(phase) * p.width * Math.sin(Math.PI * u) ** 0.6);
      });
      s.polyline(pts, 0.035, col, 0.65, true);
    }
    s.glint(...head, 0.14, core, 0.9, a);
    s.glow(...head, 0.15, col, 0.75, 2);
  },
});

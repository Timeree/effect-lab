import { defineEffect, clamp } from '../../core/index.js';

export default defineEffect({
  id: 'muzzle.ion', name: '离子喷射', category: 'muzzle',
  desc: '蓝白离子束冲出炮口，等离子环沿束流前进并迅速消散',
  loop: false, frames: 16, fps: 22,
  interactive: { hint: '移动鼠标瞄准 · 点击重播' },
  params: { color: '#4dbfff', core: '#e5ffff', angle: -90, reach: 0.95, width: 0.12, rings: 4 },
  schema: [
    { key: 'color', label: '离子色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'angle', label: '发射方向', type: 'range', min: -180, max: 180, step: 1 },
    { key: 'reach', label: '喷射长度', type: 'range', min: 0.4, max: 1.2, step: 0.05 },
    { key: 'width', label: '束流宽度', type: 'range', min: 0.06, max: 0.22, step: 0.01 },
    { key: 'rings', label: '脉冲环数', type: 'int', min: 1, max: 6, step: 1 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.3 },
  init(c) { c.offset = c.fork('ion').range(0.8, 1.1); },
  render(c) {
    const { s, t, p } = c, col = c.color('color'), core = c.color('core');
    const a = c.angle(), co = Math.cos(a), sn = Math.sin(a);
    const fade = Math.sin(Math.PI * t) * (1 - t), reach = clamp(p.reach, 0.4, 1.2) * Math.min(1, t * 4);
    s.line(0, 0, co * reach, sn * reach, p.width * 1.5, col, fade * c.offset, true, 0.6);
    s.line(0, 0, co * reach, sn * reach, p.width * 0.45, core, fade, true, 0.4);
    const n = clamp(Math.round(p.rings), 1, 6);
    for (let i = 0; i < n; i++) {
      const u = clamp((t - i * 0.06) * 1.8);
      const r = p.reach * u;
      s.ellipse(co * r, sn * r, p.width * 0.35, p.width * (1 + u), col, Math.sin(Math.PI * u) * fade, 0.85, true, a);
    }
    s.glow(0, 0, 0.22, core, fade, 2);
  },
});

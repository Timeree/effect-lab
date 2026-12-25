import { defineEffect, TAU, fract, clamp, polar, mix, scale, spawn, pulse } from '../../core/index.js';
import { facet } from '../_tools/index.js';

export default defineEffect({
  id: 'exp.143', name: 'GID-143 虚界魔瞳', category: 'experimental',
  desc: '断环悬在眼睑外侧，竖瞳追随目标，闭合时只剩一线紫光。',
  interactive: { hint: '移动指针或轻触，改变注视方向' },
  loop: true, frames: 28, fps: 14,
  params: { color: '#9d3aff', iris: '#ff387d', core: '#ffd693', pupil: 0.07, teeth: 12, blink: true },
  schema: [
    { key: 'color', label: '魔纹色', type: 'color' }, { key: 'iris', label: '虹膜色', type: 'color' },
    { key: 'core', label: '瞳光色', type: 'color' },
    { key: 'pupil', label: '瞳孔半宽', type: 'range', min: 0.03, max: 0.13, step: 0.01 },
    { key: 'teeth', label: '符钉数', type: 'int', min: 6, max: 20 },
    { key: 'blink', label: '眨眼', type: 'bool' },
  ],
  post: { levels: 12, dither: 0.38, bloom: 0.22 },
  init(c) {
    c.spines = spawn(c.fork('spines'), c.p.teeth, r => r.range(0.07, 0.21));
  },
  render(c) {
    const { s, p, aim } = c, t = fract(c.t), a = t * TAU;
    const violet = c.color('color'), iris = c.color('iris'), gold = c.color('core'), ink = scale(violet, 0.14);
    const openness = 1 - (p.blink ? 0.96 * pulse(t, 0.63, 0.73, 0.75, 0.86) : 0);
    const gx = 0.29 * (aim.active ? clamp(aim.x * 1.6, -1, 1) : 0.7 * Math.sin(a));
    const gy = 0.1 * (aim.active ? clamp(aim.y * 1.6, -1, 1) : 0.44 * Math.sin(2 * a));
    s.glow(0, 0, 0.85, violet, 0.78);
    for (let i = 0; i < 4; i++) {
      const v = (a + i * TAU) / 4;
      s.arc(0, 0, 0.64, 0.045, v, v + 1.24, violet, 0.86);
      s.arc(0, 0, 0.57, 0.03, -v, -v + 0.77, iris, 0.72);
      s.glint(...polar(v, 0.64), 0.115, gold, 1, v);
    }
    c.spines.forEach((len, i) => {
      const v = i * TAU / p.teeth - a, d = 0.73 + len * (0.7 + 0.3 * Math.sin(3 * v));
      facet(s, polar(v, 0.66), polar(v, d), 0.043, violet, iris);
    });
    // 虹膜、竖瞳与反光全部受眼睑裁剪，闭眼时不会留下浮在外面的高光。
    s.eachIn(0, 0, 0.84, (x, y, px, py) => {
      const edge = (1 - (x / 0.79) ** 2) * 0.35 * openness;
      if (edge < 0 || Math.abs(y) > edge + 0.055) return;
      const u = x - gx, v = y - gy, d = Math.sqrt(u * u + v * v);
      let col = ink;
      if (Math.abs(y) >= edge) col = mix(violet, iris, 0.56);
      else if (d < 0.32) {
        const rays = Math.sin(Math.atan2(v, u) * 18 + 2 * a + d * 17);
        col = mix(iris, gold, clamp(1 - 3.1 * d + 0.17 * rays));
        if (d > 0.29) col = violet;
        if (Math.abs(u) / p.pupil + (v / 0.265) ** 2 < 1) col = ink;
        if ((u + 0.1) ** 2 + (v + 0.12) ** 2 < 0.0028) col = [1, 1, 1];
      }
      s.putPx(px, py, col, 1, false);
    });
    for (const sign of [-1, 1]) s.glint(sign * 0.75, 0, 0.17, iris, 1.22);
  },
});

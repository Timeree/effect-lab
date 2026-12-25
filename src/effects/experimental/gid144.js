import { defineEffect, TAU, fract, polar, spawn, mix, scale } from '../../core/index.js';
import { facet, ribbon } from '../_tools/index.js';

export default defineEffect({
  id: 'exp.144', name: 'GID-144 潮生双鲤', category: 'experimental',
  desc: '两尾灵鲤绕水心追逐，背鳍、双尾和弧形水迹随游速摆动。',
  loop: true, frames: 30, fps: 17,
  params: { color: '#12cdda', accent: '#ff7632', core: '#fff7cb', orbit: 0.48, sway: 0.12, foam: 26 },
  schema: [
    { key: 'color', label: '青鲤色', type: 'color' }, { key: 'accent', label: '锦鲤色', type: 'color' },
    { key: 'core', label: '鳞光色', type: 'color' },
    { key: 'orbit', label: '游弋半径', type: 'range', min: 0.37, max: 0.6, step: 0.01 },
    { key: 'sway', label: '摆尾幅度', type: 'range', min: 0.04, max: 0.17, step: 0.01 },
    { key: 'foam', label: '泡沫数', type: 'int', min: 0, max: 44 },
  ],
  post: { levels: 10, dither: 0.3, bloom: 0.19 },
  init(c) {
    c.foam = spawn(c.fork('foam'), c.p.foam, r => ({ a: r.angle(), d: r.range(0.19, 0.86), w: r.range(0.015, 0.04) }));
  },
  render(c) {
    const { s, p } = c, a = fract(c.t) * TAU, pearl = c.color('core');
    const pair = [c.color('color'), c.color('accent')];
    for (const q of c.foam) {
      const k = 0.5 + 0.5 * Math.cos(a * 2 + q.a);
      s.disc(...polar(q.a + a, q.d + 0.04 * k), q.w, pearl, k * 0.88, 0.35, true);
    }
    for (const [i, col] of pair.entries()) {
      const angle = a + i * Math.PI;
      // 用同一条摆动脊线定位鱼身、鳍、鳞斑与眼睛，沿游动方向依次滞后。
      const at = (u, off = 0) => polar(angle - 1.95 * u, p.orbit + off + p.sway * u * u * Math.sin(3 * a - u * 7));
      s.glow(...at(0.28), 0.46, col, 0.46);
      for (const side of [-1, 1]) {
        const r = p.orbit + side * 0.2;
        s.arc(0, 0, r, 0.041, angle - 2.7, angle - 0.3, col, 0.68);
        s.arc(0, 0, r + 0.068 * side, 0.026, angle - 1.9, angle - 0.9, pearl, 0.58);
        facet(s, at(0.25), at(0.52, side * 0.235), 0.074, col, pearl, 0.9, -side * 0.055);
        facet(s, at(0.72), at(1.12, side * 0.16), 0.088, col, pearl, 0.94, side * 0.036, 0.6);
      }
      const body = [];
      for (let j = 0; j <= 16; j++) {
        const u = j / 16;
        body.push([...at(u * 0.84), 0.028 + 0.14 * Math.sin(Math.PI * Math.pow(u, 0.58)) * (1 - u * 0.33)]);
      }
      ribbon(s, body, scale(col, 0.52));
      ribbon(s, body.map(([x, y, w]) => [x, y, w * 0.82]), col);
      for (const u of [0.21, 0.36, 0.54]) s.disc(...at(u, 0.032 * Math.sin(u * 26)), 0.083 - u * 0.05, mix(col, pearl, 0.76), 0.95, 0.1);
      for (const side of [-1, 1]) {
        s.disc(...at(0.096, side * 0.066), 0.045, pearl, 1, 0.25);
        s.disc(...at(0.093, side * 0.066), 0.029, scale(col, 0.08), 1, 0);
      }
      s.glint(...at(0.33), 0.12, pearl, 0.82);
    }
  },
});

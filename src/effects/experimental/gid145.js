import { defineEffect, TAU, spawn, pulse, smoothstep, clamp, mix } from '../../core/index.js';
import { facet } from '../_tools/index.js';

export default defineEffect({
  id: 'exp.145', name: 'GID-145 磁轨裂炮', category: 'experimental',
  desc: '双轨充能后同步击发，电磁束贯穿线圈，抛出逆向电火花。',
  interactive: { hint: '移动指针或轻触，瞄准炮击方向' },
  loop: false, frames: 18, fps: 23,
  params: { color: '#0bf9db', core: '#edffff', accent: '#4360ff', angle: -25, coils: 4, power: 0.13, sparks: 28 },
  schema: [
    { key: 'color', label: '磁轨色', type: 'color' }, { key: 'core', label: '束芯色', type: 'color' },
    { key: 'accent', label: '电弧色', type: 'color' },
    { key: 'angle', label: '发射角度', type: 'int', min: -180, max: 180 },
    { key: 'coils', label: '线圈数', type: 'int', min: 2, max: 7 },
    { key: 'power', label: '束宽', type: 'range', min: 0.06, max: 0.22, step: 0.01 },
    { key: 'sparks', label: '电火花', type: 'int', min: 0, max: 48 },
  ],
  post: { levels: 11, dither: 0.38, bloom: 0.35 },
  init(c) {
    c.sparks = spawn(c.fork('tracers'), c.p.sparks, r => ({ x: r.range(-0.33, 0.85), y: r.range(0.14, 0.6) * r.sign(), delay: r.range(0.23, 0.5) }));
  },
  render(c) {
    const { s, t, p } = c, a = c.angle(), dx = Math.cos(a), dy = Math.sin(a);
    const pt = (x, y = 0) => [x * dx - y * dy, x * dy + y * dx];
    const mint = c.color('color'), core = c.color('core'), blue = c.color('accent');
    const charge = smoothstep(0, 0.29, t), beam = pulse(t, 0.2, 0.34, 0.5, 0.88), fade = 1 - smoothstep(0.38, 0.98, t);
    const origin = -0.51 - 0.11 * beam, end = -0.45 + 1.34 * smoothstep(0.2, 0.39, t);
    for (const sign of [-1, 1]) {
      const offset = sign * (0.24 - 0.16 * charge + 0.14 * (1 - fade));
      facet(s, pt(-0.86, offset), pt(0.08, offset), 0.068, blue, mint, fade);
      s.line(...pt(origin, offset), ...pt(0.62, offset), 0.029, mint, fade, true, 0.88);
    }
    // 绕射线圈在炮口前依次点亮，轴线始终平行于瞄准方向。
    for (let i = 0; i < p.coils; i++) {
      const u = i / (p.coils - 1), k = pulse(t - u * 0.2, 0, 0.16, 0.31, 0.72);
      const x = -0.42 + u * 0.96 + (1 - k) * 0.08, r = 0.18 + 0.12 * k - 0.06 * u;
      for (let j = 0; j < 12; j++) {
        const spot = v => pt(x + 0.07 * Math.cos(v), r * Math.sin(v));
        s.line(...spot(TAU * j / 12), ...spot(TAU * (j + 1) / 12), 0.037, j % 3 ? mint : blue, k, true);
      }
    }
    s.glow(...pt(origin), 0.36, blue, (0.4 + charge) * fade);
    s.glint(...pt(origin), 0.17 + 0.28 * charge, mint, fade, a, 0.16);
    if (beam > 0) {
      s.line(...pt(origin), ...pt(end), p.power * 2.7 * beam, blue, 0.57 * beam, true, 0, 1);
      s.line(...pt(origin), ...pt(end), p.power * beam, mint, beam, true);
      s.line(...pt(origin), ...pt(end), p.power * 0.46 * beam, core, beam, true);
      s.glint(...pt(end), 0.19 * beam, core, beam, a);
    }
    for (const q of c.sparks) {
      const u = clamp((t - q.delay) / 0.48), x = q.x - u * 0.45, y = u * q.y;
      s.line(...pt(x, y), ...pt(x + 0.17, y * 0.86), 0.033, mix(mint, blue, u), Math.sin(Math.PI * u), true, 1);
    }
  },
});

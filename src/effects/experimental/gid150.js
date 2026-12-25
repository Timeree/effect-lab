import { defineEffect, TAU, clamp, spawn, pulse, smoothstep, ease, mix } from '../../core/index.js';
import { facet } from '../_tools/index.js';

export default defineEffect({
  id: 'exp.150', name: 'GID-150 星陨连爆', category: 'experimental',
  desc: '地面依次亮起落点标记，流星拖着双色焰尾斜坠，引发连锁爆破。',
  loop: false, frames: 26, fps: 20,
  params: { color: '#ff582a', core: '#fff199', accent: '#bd36f2', count: 4, drift: 0.46, radius: 0.34 },
  schema: [
    { key: 'color', label: '陨火色', type: 'color' }, { key: 'core', label: '星核色', type: 'color' },
    { key: 'accent', label: '焰尾色', type: 'color' },
    { key: 'count', label: '流星数', type: 'int', min: 2, max: 7 },
    { key: 'drift', label: '横向偏移', type: 'range', min: -0.7, max: 0.7, step: 0.01 },
    { key: 'radius', label: '爆破半径', type: 'range', min: 0.2, max: 0.43, step: 0.01 },
  ],
  post: { levels: 10, dither: 0.4, bloom: 0.34 },
  init(c) {
    c.storm = spawn(c.fork('storm'), c.p.count, (r, i) => ({
      x: (i / (c.p.count - 1) - 0.5) * 1.04, y: (i % 2 ? 0.4 : 0.01) + r.range(-0.09, 0.09),
      impact: 0.29 + 0.36 * i / (c.p.count - 1),
      ejecta: spawn(r, 9, () => ({ a: r.angle(), length: r.range(0.57, 1.18) })),
    }));
  },
  render(c) {
    const { s, p, t } = c, fire = c.color('color'), core = c.color('core'), tail = c.color('accent');
    for (const { x, y, impact, ejecta } of c.storm) {
      const dt = t - impact, approach = clamp(1 + dt / 0.29), u = clamp(dt / 0.35);
      const target = pulse(dt, -0.34, -0.19, -0.03, 0.09);
      if (target > 0) {
        const r = (1 - approach * 0.58) * 0.25;
        s.ring(x, y, r, 0.038, tail, target);
        s.glint(x, y, 0.12, core, target, Math.PI / 4);
      }
      if (dt > -0.29 && dt < 0.09) {
        const k = 1 - approach ** 2, a = pulse(dt, -0.29, -0.18, 0, 0.09);
        const at = v => [x + p.drift * v * (1 - 0.55 * Math.abs(x)), y - (y + 0.82) * v];
        const head = at(k), end = at(Math.min(1, k + 0.57));
        facet(s, head, end, 0.11, tail, fire, a, 0, 0.18);
        s.line(...head, ...end, 0.09, core, a, true, 1);
        s.glow(...head, 0.27, fire, a * 1.1);
        s.disc(...head, 0.084, core, a, 0.32, true);
      }
      if (dt < 0 || u >= 1) continue;
      const r = p.radius * ease.outCubic(u), fade = 1 - smoothstep(0.14, 1, u);
      s.ring(x, y, r, 0.12 * (1 - u), fire, fade);
      s.glow(x, y, p.radius * 1.29, fire, fade * 1.32);
      s.glint(x, y, p.radius, core, fade, Math.PI / 4, 0.16);
      for (const q of ejecta) {
        const pos = v => [x + Math.cos(q.a) * v, y + Math.sin(q.a) * v - 0.14 * Math.sin(Math.PI * u)];
        const d = q.length * r;
        s.line(...pos(d), ...pos(d * 0.62), 0.047, mix(core, fire, u), fade, true, 0.95);
      }
    }
  },
});

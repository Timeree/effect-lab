import { defineEffect, TAU, clamp, mix } from '../../core/index.js';
import { heatOrb, fireRamp, petal, orbitMotes, eachOrbit, warp2 } from '../_tools/index.js';

// GID-131 日冕耀斑：翻涌的日面、边缘耀斑爆发、冠状流射线与环绕炽粒，可无缝循环
export default defineEffect({
  id: 'exp.131',
  name: 'GID-131 日冕耀斑',
  category: 'experimental',
  desc: '翻涌的日面、边缘耀斑爆发、冠状流射线与环绕炽粒，可无缝循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#ff9a2a', core: '#fff3c2', accent: '#ff5c4a', flares: 6, streamers: 12, orbs: 8, turb: 0.7 },
  schema: [
    { key: 'color', label: '日面色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '耀斑色', type: 'color' },
    { key: 'flares', label: '耀斑数', type: 'int', min: 0, max: 12, step: 1 },
    { key: 'streamers', label: '流射线数', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'orbs', label: '环绕炽粒', type: 'int', min: 0, max: 20, step: 1 },
    { key: 'turb', label: '日面湍流', type: 'range', min: 0, max: 1.2, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.orbs = orbitMotes(c.fork('orbs'), Math.max(0, Math.round(c.p.orbs)), {
      rMin: 0.55, rMax: 0.9, sizeMin: 0.008, sizeMax: 0.022, wMin: 1, wMax: 2,
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 29 + 7);
    const R = 0.4;
    const turb = clamp(p.turb, 0, 1.2);
    // 日面：域扭曲的翻涌热场（圆形mask）
    s.eachIn(0, 0, R * 1.15, (x, y, px, py) => {
      const [wx, wy] = warp2(noise, x * 2.4, y * 2.4, t, 2, 0.22 * turb, 3, 3.1);
      const d = Math.hypot(x, y) / R;
      if (d >= 1) return;
      const gran = noise.pfbm2(wx, wy, 2, 3); // 米粒组织
      const limb = Math.pow(d, 3); // 临边昏暗
      const v = (0.55 + 0.6 * gran) * (1 - limb * 0.55);
      s.heatPx(px, py, v * 1.1);
    });
    s.emit(fireRamp(core), false, 0.95);
    // 日面边缘亮环（临边增亮）
    s.ring(0, 0, R * 1.01, 0.02, mix(col, core, 0.4), 0.5, 0.7);
    // 冠状流射线：从边缘向外延伸的光针，长度随噪声呼吸
    const ns = Math.round(clamp(p.streamers, 0, 24));
    for (let i = 0; i < ns; i++) {
      const a = (i / ns) * TAU + t * TAU / 12;
      const L = 0.08 + 0.12 * noise.pfbm2(Math.cos(a) * 2 + 4, Math.sin(a) * 2 + t * 2, 2, 2);
      const ca = Math.cos(a), sa = Math.sin(a);
      s.line(ca * R * 0.98, sa * R * 0.98, ca * (R + L), sa * (R + L), 0.012, mix(col, acc, 0.4), 0.4, true, 0.6, 0.6);
      s.glow(ca * (R + L * 0.6), sa * (R + L * 0.6), 0.03, acc, 0.2, 2);
    }
    // 边缘耀斑：花瓣光从日面边缘喷出，缓慢环绕
    const nf = Math.round(clamp(p.flares, 0, 12));
    for (let i = 0; i < nf; i++) {
      const a = -t * TAU / 6 + (i / nf) * TAU;
      const pulse = 0.5 + 0.5 * Math.sin(TAU * (2 * t + i / nf));
      const len = 0.1 + 0.16 * pulse;
      petal(s, Math.cos(a) * R * 0.95, Math.sin(a) * R * 0.95, a, len, 0.05, mix(col, acc, 0.5), 0.5 + 0.3 * pulse, 0.5, core);
    }
    // 日面整体辉光
    s.glow(0, 0, R * 1.5, col, 0.16, 2);
    // 环绕炽粒
    eachOrbit(c.orbs, t, (m, x, y, ang, tw) => {
      const a = m.b * tw * (0.5 + 0.5 * fr.next());
      if (a <= 0.02) return;
      s.glow(x, y, m.size * 2.4, mix(col, acc, 0.4), a * 0.5, 2);
      s.glint(x, y, m.size * 2.4, core, a * 0.6, ang);
    });
  },
});

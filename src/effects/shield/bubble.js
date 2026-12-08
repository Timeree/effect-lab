import { defineEffect, TAU, mod, smoothstep, spawn, sdNgon } from '../../core/index.js';

// 能量罩：菲涅尔边缘 + 淡淡的内部填充 + 旋转的高光弧 + 罩内漂浮的能量微粒
export default defineEffect({
  id: 'shield.bubble',
  name: '能量罩',
  category: 'shield',
  desc: '菲涅尔边缘的能量罩，带旋转的高光弧与罩内漂浮的能量微粒',
  loop: true,
  fps: 16,
  frames: 16,
  params: { color: '#5cc8ff', core: '#ffffff', radius: 0.8, sweep: 0.6, motes: 12, style: 'bubble' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['bubble', '气泡'], ['faceted', '多面体'], ['double', '双层']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.4, max: 0.9, step: 0.01 },
    { key: 'sweep', label: '高光弧长', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'motes', label: '微粒数', type: 'range', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    c.motes = spawn(c.fork('motes'), Math.round(c.p.motes), (r) => ({
      a: r.angle(), rr: Math.sqrt(r.next()) * 0.8, turns: r.pick([1, -1]), size: r.range(0.05, 0.09), ph: r.next(),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = p.radius, faceted = p.style === 'faceted', dbl = p.style === 'double';
    const rot = (t * TAU) / 8; // 多面体一个循环转过一个面 → 无缝
    const ca = Math.cos(rot), sa = Math.sin(rot);
    const seg = TAU / 8, ap = R * Math.cos(seg / 2);
    s.eachIn(0, 0, R * 1.1 + 0.04, (x, y, px, py) => {
      const d = Math.hypot(x, y);
      let dn = d / R, edge = 0, facet = 0; // dn：归一化半径（1 = 罩面）
      if (faceted) {
        const lx = x * ca + y * sa, ly = -x * sa + y * ca;
        const ang = Math.atan2(ly, lx);
        dn = 1 + sdNgon(lx, ly, 8, R) / ap;
        const fa = mod(ang, seg);
        edge = 1 - smoothstep(0, 0.045, Math.min(fa, seg - fa) * d); // 面与面之间的棱线
        facet = 0.3 + 0.7 * Math.pow(0.5 + 0.5 * Math.cos(Math.floor(ang / seg) * seg + seg / 2 - 2.2), 1.5);
      }
      if (dn >= 1) return;
      const rim = smoothstep(0.9, 1, dn);
      let v = Math.pow(dn, 4) * 0.9 + rim * 1.1 + 0.1 + edge * 0.5 + facet * 0.28;
      let h = rim * 0.7;
      if (dbl) {
        const d2 = dn / 0.6; // 内层罩
        if (d2 < 1) {
          const r2 = smoothstep(0.88, 1, d2);
          v += Math.pow(d2, 5) * 0.7 + r2 * 0.8;
          h += r2 * 0.4;
        }
      }
      s.addPx(px, py, col[0], col[1], col[2], Math.min(1.3, v));
      if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
    });
    // 旋转的高光弧：一圈两个，转半圈即无缝
    const span = p.sweep * 1.4, a0 = t * Math.PI;
    if (span > 0.02) {
      for (let i = 0; i < 2; i++) {
        const b = a0 + i * Math.PI;
        s.arc(0, 0, R * 0.8, 0.11, b - 0.12, b + span * 0.7, col, 0.5, 1, true);
        s.arc(0, 0, R * 0.8, 0.045, b, b + span, core, 0.85, 0.6, true);
        if (dbl) s.arc(0, 0, R * 0.45, 0.04, -a0 * 2 + i * Math.PI, -a0 * 2 + i * Math.PI + span, core, 0.7, 0.6, true);
      }
    }
    // 罩内漂浮的能量微粒
    for (const m of c.motes) {
      const a = m.a + m.turns * t * TAU; // 整数圈 → 无缝
      const r = m.rr * R * (1 + 0.1 * Math.sin((t + m.ph) * TAU));
      const tw = 0.5 + 0.5 * Math.sin((t + m.ph) * TAU);
      s.glint(Math.cos(a) * r, Math.sin(a) * r, m.size * (0.45 + 0.55 * tw), core, 0.35 + 0.65 * tw, a);
    }
  },
});

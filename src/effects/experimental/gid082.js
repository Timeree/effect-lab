import { defineEffect, TAU, clamp, smoothstep, mix } from '../../core/index.js';

// GID-082 暗角聚焦：暗角光圈随呼吸收缩/张开，孔径刻度与取景框锁定屏幕中心
export default defineEffect({
  id: 'exp.082',
  name: 'GID-082 暗角聚焦',
  category: 'experimental',
  desc: '全屏暗角光圈收缩再张开，孔径叶片旋转、取景刻度与四角框持续锁定焦点',
  loop: true,
  frames: 20,
  fps: 14,
  bleed: true,
  params: {
    color: '#8fe6ff', core: '#ffffff', dark: '#04060a',
    radius: 0.58, darkness: 0.88, blades: 6,
  },
  schema: [
    { key: 'color', label: '刻度色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'dark', label: '暗角色', type: 'color' },
    { key: 'radius', label: '光圈半径', type: 'range', min: 0.3, max: 0.85, step: 0.01 },
    { key: 'darkness', label: '暗角浓度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'blades', label: '叶片数', type: 'int', min: 3, max: 12, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.2 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), dark = c.color('dark');
    const R = clamp(Number(p.radius) || 0.58, 0.25, 0.9);
    const darkK = clamp(Number(p.darkness), 0, 1);
    const nB = clamp(Math.round(p.blades), 3, 12);
    const breathe = 0.5 - 0.5 * Math.cos(t * TAU); // 0→1→0，循环无缝
    const hole = R * (1 - 0.55 * breathe);
    const pulse = 0.5 + 0.5 * Math.sin(t * TAU * 2);
    const seedRot = c.rngAt(808).next() * TAU; // 换种子改变光圈朝向
    const rot = t * (TAU / nB) + seedRot;

    // ---------- 底层：取景网格 + 刻度 ----------
    for (let i = 1; i <= 3; i++) {
      const rr = 0.22 * i;
      s.ring(0, 0, rr, 0.006, col, 0.11, 0.9);
    }
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU + t * (TAU / 8) + seedRot;
      s.line(Math.cos(a) * 0.1, Math.sin(a) * 0.1, Math.cos(a) * 0.95, Math.sin(a) * 0.95,
        0.005, col, 0.09, true, 0.4);
    }
    s.line(-1, 0, 1, 0, 0.005, col, 0.14, true);
    s.line(0, -1, 0, 1, 0.005, col, 0.14, true);

    // ---------- 暗角：圆孔外压暗 ----------
    const edge = 0.1 + 0.08 * (1 - breathe);
    s.each((x, y, px, py) => {
      const d = Math.hypot(x, y);
      const a = darkK * smoothstep(hole - 0.01, hole + edge, d);
      if (a > 0.003) s.overPx(px, py, dark[0], dark[1], dark[2], a);
    });

    // ---------- 光圈边缘与叶片 ----------
    s.ring(0, 0, hole, 0.016, mix(col, core, 0.35 + 0.4 * pulse), 0.55 + 0.3 * pulse, 0.75);
    s.ring(0, 0, hole + 0.055, 0.006, col, 0.28, 0.85);
    const bladeSpan = (TAU / nB) * 0.62;
    for (let i = 0; i < nB; i++) {
      const a0 = rot + (i / nB) * TAU;
      s.arc(0, 0, hole + 0.028, 0.02, a0, a0 + bladeSpan, col, 0.5, 0.7);
      // 叶片根部的短杆，指向中心
      const am = a0 + bladeSpan * 0.5;
      s.line(Math.cos(am) * (hole + 0.05), Math.sin(am) * (hole + 0.05),
        Math.cos(am) * (hole + 0.12), Math.sin(am) * (hole + 0.12),
        0.008, mix(col, core, 0.4), 0.32, true, 0.7);
    }

    // ---------- 四角取景框 ----------
    const L = 0.16 + 0.03 * pulse;
    const cpos = 0.78 + 0.04 * breathe;
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        const cx = sx * cpos, cy = sy * cpos;
        s.line(cx, cy, cx - sx * L, cy, 0.012, col, 0.5, true);
        s.line(cx, cy, cx, cy - sy * L, 0.012, col, 0.5, true);
      }
    }

    // ---------- 轴向焦距刻度 ----------
    for (let i = 0; i < 2; i++) {
      const a = i * Math.PI;
      for (let k = 0; k < 5; k++) {
        const rr = hole + 0.09 + k * 0.05;
        const len = k % 2 ? 0.02 : 0.04;
        const ca = Math.cos(a), sa = Math.sin(a);
        s.line(ca * rr, sa * rr, ca * (rr + len), sa * (rr + len), 0.007,
          k % 2 ? col : core, 0.3, true);
      }
    }

    // ---------- 焦点锁定闪光 ----------
    const lock = smoothstep(0.55, 0.85, breathe) * (1 - smoothstep(0.9, 1, breathe));
    s.glow(0, 0, 0.07 + 0.12 * breathe, mix(col, core, 0.6 + 0.3 * lock), 0.35 + 0.8 * lock, 1.8);
    s.glint(0, 0, 0.1 + 0.16 * lock, core, 0.3 + 0.6 * lock, t * TAU, 0.1);
  },
});

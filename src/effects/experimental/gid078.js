import { defineEffect, TAU, ease, smoothstep, clamp, mod, mix } from '../../core/index.js';

// GID-078 环幕弹雨：多重同心弹幕环错峰齐射，弹丸向外扩散并高速旋转
export default defineEffect({
  id: 'exp.078',
  name: 'GID-078 环幕弹雨',
  category: 'experimental',
  desc: '多重同心弹幕环错峰齐射，成排弹丸旋转向外扩散，中心准星持续锁定',
  loop: true,
  frames: 18,
  fps: 18,
  bleed: true,
  params: {
    color: '#6fe3ff', core: '#ffffff', accent: '#ff7ad9',
    rings: 3, bullets: 24, reach: 1.0, spin: 1, bulletSize: 0.02, trail: 0.16,
  },
  schema: [
    { key: 'color', label: '弹幕色', type: 'color' },
    { key: 'core', label: '弹芯色', type: 'color' },
    { key: 'accent', label: '强调色', type: 'color' },
    { key: 'rings', label: '弹幕环数', type: 'int', min: 1, max: 5, step: 1 },
    { key: 'bullets', label: '每环弹数', type: 'int', min: 8, max: 32, step: 1 },
    { key: 'reach', label: '扩散半径', type: 'range', min: 0.5, max: 1.2, step: 0.01 },
    { key: 'spin', label: '旋转圈数', type: 'int', min: 0, max: 3, step: 1 },
    { key: 'bulletSize', label: '弹丸大小', type: 'range', min: 0.012, max: 0.04, step: 0.002 },
    { key: 'trail', label: '弹尾长度', type: 'range', min: 0, max: 0.3, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), accent = c.color('accent');
    const nR = clamp(Math.round(p.rings), 1, 5);
    const nB = clamp(Math.round(p.bullets), 8, 32);
    const reach = clamp(Number(p.reach) || 1, 0.4, 1.3);
    const spin = clamp(Math.round(p.spin), 0, 3);
    const size = clamp(Number(p.bulletSize) || 0.02, 0.008, 0.05);
    const trail = clamp(Number(p.trail) || 0, 0, 0.35);
    const seedRot = c.rngAt(404).next() * TAU; // 换种子改变整幕角度
    const rot = t * TAU * spin + seedRot; // 整数圈 + 固定偏移，循环无缝

    // 背景：常驻同心刻度环 + 呼吸准星，保证任意帧都有底
    const breathe = 0.5 + 0.5 * Math.sin(t * TAU);
    s.ring(0, 0, reach * 0.99, 0.012, mix(col, accent, 0.25), 0.22 + 0.1 * breathe, 0.9);
    s.ring(0, 0, reach * 0.62, 0.008, mix(col, accent, 0.5), 0.12, 0.9);
    for (let k = 1; k <= 2; k++) {
      s.arc(0, 0, reach * (0.35 + 0.22 * k), 0.008, rot * (k % 2 ? 1 : -1),
        rot * (k % 2 ? 1 : -1) + Math.PI * 1.2, mix(col, accent, 0.4), 0.14, 0.9);
    }
    // 中心准星
    s.glow(0, 0, 0.1 + 0.03 * breathe, mix(col, core, 0.4), 0.3 + 0.25 * breathe, 1.8);
    for (let i = 0; i < 4; i++) {
      const a = i * (TAU / 4) + t * TAU * 0.5;
      s.line(Math.cos(a) * 0.05, Math.sin(a) * 0.05, Math.cos(a) * 0.11, Math.sin(a) * 0.11,
        0.01, core, 0.35, true, 0.8);
    }

    // 各环错峰发射：相位 0 → 1 覆盖一次循环
    for (let i = 0; i < nR; i++) {
      const ph = mod(t + i / nR, 1);
      const fadeIn = smoothstep(0, 0.07, ph);
      const fadeOut = 1 - smoothstep(0.62, 1, ph);
      const alpha = Math.min(1, fadeIn * fadeOut * 1.25);
      if (alpha <= 0.004) continue;
      const rr = 0.06 + reach * ease.outCubic(ph);
      const shrink = 1 - 0.35 * ph;
      // 齐射瞬间的枪口环
      if (ph < 0.22) {
        const ma = (1 - ph / 0.22) * 0.5;
        s.ring(0, 0, 0.09 + 0.16 * ph, 0.02, mix(col, core, 0.5), ma, 0.9);
      }
      const ringShift = i * 0.5; // 奇偶环错开半个弹位
      for (let j = 0; j < nB; j++) {
        const ang = (j / nB) * TAU + rot + ringShift * (TAU / nB);
        const ca = Math.cos(ang), sa = Math.sin(ang);
        const x = ca * rr, y = sa * rr;
        const tl = trail * (1 - 0.55 * ph);
        const bx = ca * (rr - tl), by = sa * (rr - tl);
        const bulletCol = j % 3 === 0 ? accent : col;
        if (tl > 0.004) {
          s.line(x, y, bx, by, size * 0.75 * shrink, bulletCol, alpha * 0.85, true, 0.9);
        }
        s.glow(x, y, size * 3.2, bulletCol, alpha * 0.5, 1.7);
        s.glint(x, y, size * 1.7 * shrink, j % 3 === 0 ? accent : core, alpha, ang, 0.15);
      }
    }
  },
});

import { defineEffect, TAU, clamp, ease, smoothstep, pulse, sdNgon, hash2 } from '../../core/index.js';

// 魔法弹发射：炮口处弹出小法阵、符文闪现、星形爆闪
export default defineEffect({
  id: 'muzzle.magic',
  name: '魔法弹发射',
  category: 'muzzle',
  desc: '魔法弹发射：炮口弹出小法阵，符文闪现、星形爆闪，随后法阵扩散消散',
  fps: 20,
  frames: 12,
  params: { color: '#c58bff', core: '#ffffff', radius: 0.26, style: 'hex' },
  schema: [
    { key: 'color', label: '魔法色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['circle', '圆阵'], ['hex', '六芒阵'], ['rune', '符文阵']] },
    { key: 'radius', label: '法阵半径', type: 'range', min: 0.14, max: 0.4, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.5, bloom: 0.3 },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const cx = -0.35 * cd, cy = -0.35 * sd; // 法阵中心：炮口略前方
    const fade = 1 - smoothstep(0.55, 0.96, t);
    const R = p.radius * ease.outBack(clamp(t / 0.22)) * (1 + 0.45 * smoothstep(0.5, 1, t));
    const rot = t * TAU * 0.8;
    if (fade > 0.01 && R > 0.02) {
      s.ring(cx, cy, R, 0.04, col, fade, 0.6);
      if (p.style === 'hex') {
        // 两个三角叠成六芒星
        for (let i = 0; i < 2; i++) {
          s.eachIn(cx, cy, R, (x, y, px, py) => {
            const k = Math.max(0, 1 - Math.abs(sdNgon(x - cx, y - cy, 3, R * 0.95, rot + (i * Math.PI) / 3)) / 0.024);
            if (k > 0) s.addPx(px, py, col[0], col[1], col[2], k * fade);
          });
        }
        s.ring(cx, cy, R * 0.3, 0.03, core, fade * 0.8, 0.6);
      } else {
        const n = p.style === 'rune' ? 6 : 8;
        for (let i = 0; i < n; i++) {
          const a = rot + (i / n) * TAU, ca = Math.cos(a), sa = Math.sin(a);
          const on = smoothstep(0.08 + 0.03 * i, 0.2 + 0.03 * i, t) * fade; // 符文依次闪现
          if (on <= 0.01) continue;
          if (p.style === 'rune') {
            // 符文：两笔交叉的短笔画
            const gx = cx + ca * R * 0.66, gy = cy + sa * R * 0.66, r = R * 0.17, off = (hash2(i, 3, c.rng.seed) - 0.5) * r;
            s.line(gx - ca * r, gy - sa * r, gx + ca * r, gy + sa * r, 0.045, core, on, true);
            s.line(gx - sa * r + ca * off, gy + ca * r + sa * off, gx + sa * r + ca * off, gy - ca * r + sa * off, 0.045, col, on, true);
          } else {
            // 圆阵：放射刻度
            s.line(cx + ca * R * 0.68, cy + sa * R * 0.68, cx + ca * R * 0.96, cy + sa * R * 0.96, 0.045, core, on * 0.9, true);
          }
        }
        s.ring(cx, cy, R * (p.style === 'rune' ? 0.36 : 0.6), 0.03, col, fade * 0.8, 0.6);
      }
    }
    // 起手的一点火花
    const spark = 1 - smoothstep(0, 0.22, t);
    if (spark > 0.03) {
      s.glow(cx, cy, 0.16, col, 0.7 * spark, 2);
      s.glint(cx, cy, 0.24 * spark, core, spark, dir);
    }
    // 星形爆闪
    const burst = pulse(t, 0.14, 0.28, 0.34, 0.6);
    if (burst > 0.01) {
      s.glow(cx, cy, 0.34, col, 0.7 * burst, 2);
      s.glint(cx, cy, 0.6 * burst, core, burst, 0);
      s.glint(cx, cy, 0.34 * burst, col, burst, Math.PI / 4);
    }
    // 射出的魔法弹
    const bt = clamp((t - 0.26) / 0.5);
    if (bt > 0 && bt < 1) {
      const d = 0.1 + 0.85 * ease.outCubic(bt), d0 = Math.max(0, d - 0.32);
      const bx = cx + cd * d, by = cy + sd * d, a = smoothstep(0, 0.1, bt) * (1 - smoothstep(0.7, 1, bt));
      s.line(cx + cd * d0, cy + sd * d0, bx, by, 0.07, col, a * 0.8, true, 0.9);
      s.glow(bx, by, 0.17, col, a, 2);
      s.glint(bx, by, 0.22, core, a, dir);
    }
  },
});

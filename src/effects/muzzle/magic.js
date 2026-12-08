import { defineEffect, TAU, clamp, ease, smoothstep, pulse, sdNgon, hash2, spawn, eachParticle, mix, scale } from '../../core/index.js';

// 魔法弹发射：炮口弹出小法阵、符文闪现、星形爆闪，
// 螺旋汇聚的星尘、逐帧挑亮的符文、延迟扩散的余波环与弹尾拖曳的碎光
export default defineEffect({
  id: 'muzzle.magic',
  name: '魔法弹发射',
  category: 'muzzle',
  desc: '魔法弹发射：炮口弹出小法阵，符文闪现、星形爆闪，星尘汇聚后法阵扩散消散',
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
  init(c) {
    // 环绕法阵的星尘：逐渐被吸入阵心，带短拖尾与明灭
    c.motes = spawn(c.fork('motes'), 16, (r) => ({
      a: r.angle(), d: r.range(0.9, 1.9), spin: r.range(-1.4, 1.4), ph: r.range(0, TAU), sz: r.range(0.01, 0.024), b: r.range(0.35, 1),
    }));
    // 爆闪后向外飘散的碎光（法阵中心固定在 (0, 0.35)）
    c.grit = spawn(c.fork('grit'), 12, (r) => {
      const a = r.angle(), v = r.range(0.5, 1.5);
      return { x: 0, y: 0.35, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 1.6, delay: r.range(0.24, 0.38), life: r.range(0.28, 0.55), tw: r.range(8, 16), ph: r.range(0, TAU) };
    });
    // 弹尾拖曳的碎光
    c.trail = spawn(c.fork('trail'), 10, (r) => ({
      off: r.range(0, 0.3), side: r.range(-0.03, 0.03), tw: r.range(9, 18), ph: r.range(0, TAU),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const cx = -0.35 * cd, cy = -0.35 * sd; // 法阵中心：炮口略前方
    const fr = c.rngAt(c.frame);
    const fade = 1 - smoothstep(0.55, 0.96, t);
    const R = p.radius * ease.outBack(clamp(t / 0.22)) * (1 + 0.45 * smoothstep(0.5, 1, t));
    const rot = t * TAU * 0.8;
    // 汇聚星尘：先环绕再被吸入，最后在爆闪处消失
    const conv = smoothstep(0.05, 0.52, t);
    const moteFade = smoothstep(0.02, 0.12, t) * (1 - smoothstep(0.48, 0.62, t));
    if (moteFade > 0.01) {
      for (const m of c.motes) {
        const a = m.a + m.spin * t * TAU;
        const d = m.d * p.radius * (1 - 0.82 * conv) * (1 + 0.35 * smoothstep(0.5, 1, t));
        const a2 = a - 0.08 * m.spin;
        const x = cx + Math.cos(a) * d, y = cy + Math.sin(a) * d;
        const tw = 0.45 + 0.55 * Math.sin(t * 34 + m.ph);
        const al = moteFade * m.b * (0.45 + 0.55 * tw);
        s.line(cx + Math.cos(a2) * (d + 0.03), cy + Math.sin(a2) * (d + 0.03), x, y, m.sz * 0.8, mix(col, core, 0.35), al * 0.8, true, 0.8);
        if (tw > 0.6) s.glint(x, y, m.sz * 2.1, core, al * 0.85, t * 3 + m.ph);
      }
    }
    if (fade > 0.01 && R > 0.02) {
      s.ring(cx, cy, R, 0.04, col, fade, 0.6);
      // 内圈随帧轻微呼吸
      s.ring(cx, cy, R * 0.72, 0.016, mix(col, core, 0.4), fade * (0.4 + 0.2 * fr.next()), 0.7);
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
        const hot = Math.floor(fr.next() * n); // 逐帧挑亮一个符文
        for (let i = 0; i < n; i++) {
          const a = rot + (i / n) * TAU, ca = Math.cos(a), sa = Math.sin(a);
          const on = smoothstep(0.08 + 0.03 * i, 0.2 + 0.03 * i, t) * fade; // 符文依次闪现
          if (on <= 0.01) continue;
          const boost = i === hot ? 1.35 : 1;
          if (p.style === 'rune') {
            // 符文：两笔交叉的短笔画
            const gx = cx + ca * R * 0.66, gy = cy + sa * R * 0.66, r = R * 0.17, off = (hash2(i, 3, c.rng.seed) - 0.5) * r;
            s.line(gx - ca * r, gy - sa * r, gx + ca * r, gy + sa * r, 0.045, core, Math.min(1, on * boost), true);
            s.line(gx - sa * r + ca * off, gy + ca * r + sa * off, gx + sa * r + ca * off, gy - ca * r + sa * off, 0.045, col, Math.min(1, on * boost), true);
            if (i === hot && t > 0.24) s.glint(gx, gy, R * 0.22, core, on * 0.6, fr.next() * Math.PI);
          } else {
            // 圆阵：放射刻度
            s.line(cx + ca * R * 0.68, cy + sa * R * 0.68, cx + ca * R * 0.96, cy + sa * R * 0.96, 0.045, core, Math.min(1, on * boost * 0.9), true);
          }
        }
        s.ring(cx, cy, R * (p.style === 'rune' ? 0.36 : 0.6), 0.03, col, fade * 0.8, 0.6);
        // 阵内缓慢流动的能量雾
        if (t > 0.2 && t < 0.7) {
          const mist = pulse(t, 0.2, 0.3, 0.5, 0.7) * fade;
          for (let i = 0; i < 3; i++) {
            const a = rot + i * (TAU / 3) + (noise.n2(i, t * 3) - 0.5) * 0.6;
            s.puff(cx + Math.cos(a) * R * 0.45, cy + Math.sin(a) * R * 0.45, R * 0.24, scale(col, 0.85), mist * 0.16, 0.5, i * 4 + t * 2, 0.4, true);
          }
        }
      }
    }
    // 起手的一点火花
    const spark = 1 - smoothstep(0, 0.22, t);
    if (spark > 0.03) {
      s.glow(cx, cy, 0.16, col, 0.7 * spark, 2);
      s.glint(cx, cy, 0.24 * spark, core, spark, dir);
    }
    // 星形爆闪 + 延迟的余波环
    const burst = pulse(t, 0.14, 0.28, 0.34, 0.6);
    if (burst > 0.01) {
      s.glow(cx, cy, 0.34, col, 0.7 * burst, 2);
      s.glint(cx, cy, 0.6 * burst, core, burst, 0);
      s.glint(cx, cy, 0.34 * burst, col, burst, Math.PI / 4);
    }
    const wa = pulse(t, 0.26, 0.36, 0.62, 0.85);
    if (wa > 0.01) {
      const u = clamp((t - 0.26) / 0.5);
      s.ring(cx, cy, R * (0.5 + 1.15 * ease.outCubic(u)), 0.02, mix(col, core, 0.3), wa * 0.32, 0.8);
      s.ring(cx, cy, R * (0.4 + 0.8 * ease.outCubic(u)), 0.012, core, wa * 0.24, 0.8);
    }
    // 爆闪后飘散的碎光
    eachParticle(c.grit, t, (g, st) => {
      const tw = 0.4 + 0.6 * Math.sin(st.age * g.tw + g.ph);
      const a = (1 - st.age) * tw * 0.8;
      if (a <= 0.01) return;
      s.line(st.x, st.y, st.x - g.vx * 0.025, st.y - g.vy * 0.025, 0.016, mix(col, core, 0.4), a, true, 0.85);
      if (tw > 0.68) s.glint(st.x, st.y, 0.02, core, a, st.age * 5);
    });
    // 射出的魔法弹：亮头 + 锥形拖尾 + 弹尾碎光
    const bt = clamp((t - 0.26) / 0.5);
    if (bt > 0 && bt < 1) {
      const d = 0.1 + 0.85 * ease.outCubic(bt), d0 = Math.max(0, d - 0.32);
      const bx = cx + cd * d, by = cy + sd * d, a = smoothstep(0, 0.1, bt) * (1 - smoothstep(0.7, 1, bt));
      s.line(cx + cd * d0, cy + sd * d0, bx, by, 0.07, col, a * 0.8, true, 0.9);
      s.line(cx + cd * (d0 + 0.06), cy + sd * (d0 + 0.06), bx, by, 0.03, core, a * 0.55, true, 0.8);
      s.glow(bx, by, 0.17, col, a, 2);
      s.glow(bx, by, 0.08, core, a * 0.85, 2);
      s.glint(bx, by, 0.22, core, a, dir);
      for (const q of c.trail) {
        const dd = d - q.off * 0.5;
        if (dd < d0) continue;
        const px = cx + cd * dd - sd * q.side, py = cy + sd * dd + cd * q.side;
        const qa = a * (0.35 + 0.35 * Math.sin(t * 40 + q.ph));
        if (qa > 0.02) s.glint(px, py, 0.03, mix(col, core, 0.5), qa, t * 6 + q.ph);
      }
    }
  },
});

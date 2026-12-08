import { defineEffect, TAU, boltPath, drawBolt, clamp, ease, eachParticle, fract, smoothstep, spawn } from '../../core/index.js';

// 闪电：落雷 / 链式闪电 / 放射状闪电，每 2 帧重新随机
// 增强：主干带高频电晕抖动、落点冲击环、飞散电离火星与环境电弧微粒。
export default defineEffect({
  id: 'magic.lightning',
  name: '闪电链',
  category: 'magic',
  desc: '闪电：落雷、链式闪电与放射状闪电三种样式，每两帧重新随机',
  fps: 18,
  frames: 12,
  params: { color: '#4da3ff', core: '#ffffff', branches: 3, style: 'strike' },
  schema: [
    { key: 'color', label: '电光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['strike', '落雷'], ['chain', '链式'], ['nova', '放射']] },
    { key: 'branches', label: '分叉数', type: 'int', min: 0, max: 6, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const r = c.fork('nodes');
    // 链式闪电的跳跃点：上下交错
    c.nodes = [0, 1, 2, 3].map((i) => [-0.62 + i * 0.41 + r.range(-0.05, 0.05), (i % 2 ? 1 : -1) * r.range(0.15, 0.4)]);
    // 落点飞散的电离火星
    c.embers = spawn(c.fork('embers'), 20, (r2) => {
      const a = r2.angle(), v = r2.range(0.22, 0.8);
      return {
        delay: r2.range(0.02, 0.34), life: r2.range(0.26, 0.5), x: r2.range(-0.06, 0.06), y: r2.range(0.0, 0.1),
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.18, drag: 2.8, g: 0.45, size: r2.range(0.018, 0.042), dir: a,
      };
    });
    // 环境电离微粒：位置由固定种子解析求出，随 t 缓慢绕行
    const mr = c.fork('motes');
    c.motes = Array.from({ length: 12 }, () => ({
      a: mr.range(0, TAU), rr: mr.range(0.18, 0.82), sp: mr.int(1, 2), ph: mr.range(0, 1),
      sz: mr.range(0.01, 0.024), b: mr.range(0.35, 0.9),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const fade = 1 - smoothstep(0.45, 1, t);
    if (fade <= 0) return; // 末帧完全消散
    const rng = c.rngAt(Math.floor(c.frame / 2)); // 每 2 帧换一次形状
    const buzz = c.rngAt(c.frame * 977 + 13); // 逐帧高频抖动
    const a = fade * (0.72 + 0.28 * rng.next());
    const br = Math.round(p.branches);
    const arcA = (0.5 + 0.5 * Math.sin(c.frame * 2.7)) * fade; // 逐帧闪动
    // 主干 + 分叉
    const bolt = (x0, y0, x1, y1, w, sway, mul = 1) => {
      const pts = boltPath(rng, x0, y0, x1, y1, sway, 4);
      drawBolt(s, pts, w, col, core, a * mul);
      // 高频细电弧：让主干边缘“滋滋”抖动
      const bp = boltPath(buzz, x0, y0, x1, y1, sway * 0.55, 3);
      drawBolt(s, bp, w * 0.36, col, core, a * mul * 0.32);
      for (let i = 0; i < br; i++) {
        const j = rng.int(2, pts.length - 3);
        const ang = Math.atan2(pts[j + 1][1] - pts[j - 1][1], pts[j + 1][0] - pts[j - 1][0]) + rng.sign() * rng.range(0.5, 1.1);
        const len = rng.range(0.16, 0.34);
        const ex = clamp(pts[j][0] + Math.cos(ang) * len, -0.94, 0.94), ey = clamp(pts[j][1] + Math.sin(ang) * len, -0.94, 0.94);
        drawBolt(s, boltPath(rng, pts[j][0], pts[j][1], ex, ey, 0.3, 3), w * 0.55, col, core, a * mul * 0.72);
      }
    };
    const spark = (x, y, r, al = a) => {
      s.glow(x, y, r * 2.6, col, al * 0.95, 1.6);
      s.glow(x, y, r, core, al * 1.3, 2);
      s.glint(x, y, r * 1.6, core, al);
    };
    // 冲击环：u 随时间扩张，首尾自然淡出
    const wave = (x, y, r0, r1, delay, dur, w, color, al) => {
      const u = clamp((t - delay) / dur);
      if (!(u > 0 && u < 1)) return;
      const rr = r0 + (r1 - r0) * ease.outCubic(u);
      s.ring(x, y, rr, w * (1 - 0.4 * u), color, al * Math.pow(1 - u, 2), 0.7);
    };
    if (p.style === 'chain') {
      for (let i = 1; i < c.nodes.length; i++) bolt(c.nodes[i - 1][0], c.nodes[i - 1][1], c.nodes[i][0], c.nodes[i][1], 0.08, 0.16);
      for (let i = 0; i < c.nodes.length; i++) {
        const [x, y] = c.nodes[i];
        spark(x, y, 0.13);
        wave(x, y, 0.03, 0.2, 0.06 + i * 0.04, 0.36, 0.03, col, 0.45);
        // 节点小电弧
        for (let k = 0; k < 2; k++) {
          const ang = rng.range(0, TAU), len = rng.range(0.1, 0.2);
          drawBolt(s, boltPath(rng, x, y, x + Math.cos(ang) * len, y + Math.sin(ang) * len, 0.2, 3), 0.022, col, core, a * 0.5);
        }
      }
    } else if (p.style === 'nova') {
      const n = 5;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * TAU + rng.range(-0.3, 0.3), r = rng.range(0.68, 0.9);
        bolt(Math.cos(ang) * 0.1, Math.sin(ang) * 0.1, Math.cos(ang) * r, Math.sin(ang) * r, 0.075, 0.26);
      }
      // 次级短电弧：填补主弧之间的空隙
      for (let i = 0; i < 6; i++) {
        const ang = (i / 6) * TAU + 0.52 + rng.range(-0.25, 0.25), r = rng.range(0.36, 0.58);
        drawBolt(s, boltPath(rng, 0, 0, Math.cos(ang) * r, Math.sin(ang) * r, 0.22, 3), 0.035, col, core, a * 0.55);
      }
      spark(0, 0, 0.18);
      wave(0, 0, 0.1, 0.62, 0.02, 0.5, 0.05, col, 0.55);
      wave(0, 0, 0.06, 0.4, 0.12, 0.4, 0.025, core, 0.35);
    } else {
      // 落雷：自画面顶部劈到中心
      bolt(rng.range(-0.22, 0.22), -0.95, 0, 0.05, 0.095, 0.3);
      spark(0, 0.05, 0.16);
      wave(0, 0.05, 0.1, 0.58, 0.06, 0.44, 0.045, col, 0.55);
      wave(0, 0.05, 0.06, 0.34, 0.12, 0.34, 0.022, core, 0.32);
      for (let i = 0; i < 4; i++) { // 落点贴地的小电弧
        const ang = rng.range(-0.5, 0.5) + (i - 1.5) * 0.95, len = rng.range(0.22, 0.46);
        const ex = clamp(Math.cos(ang) * len * 1.3, -0.94, 0.94), ey = clamp(0.05 + Math.sin(ang) * len * 0.45, -0.94, 0.94);
        drawBolt(s, boltPath(rng, 0, 0.05, ex, ey, 0.3, 3), 0.04, col, core, a * 0.8);
      }
    }
    // 落点飞散火星：带短拖尾
    eachParticle(c.embers, t, (q, st) => {
      const al = Math.pow(1 - st.age, 1.6) * fade;
      if (al <= 0.02) return;
      const ca = Math.cos(q.dir), sa = Math.sin(q.dir);
      s.line(st.x - ca * 0.05, st.y - sa * 0.05, st.x, st.y, q.size * 0.55, col, al * 0.55, true, 0.8);
      s.glow(st.x, st.y, q.size * 1.6, col, al * 0.55, 2);
      if (al > 0.25) s.glint(st.x, st.y, q.size * 0.9, core, al * 0.75, q.dir);
    });
    // 环境电离微粒：缓慢绕行 + 明灭
    for (const m of c.motes) {
      const u = fract(t * m.sp + m.ph);
      const ang = m.a + u * TAU;
      const rr = m.rr * (1 + 0.04 * Math.sin(TAU * (t + m.ph)));
      const x = Math.cos(ang) * rr, y = Math.sin(ang) * rr;
      const al = Math.sin(u * Math.PI) * m.b * arcA * 0.6;
      if (al <= 0.02) continue;
      s.glow(x, y, m.sz * 1.5, col, al * 0.6, 2);
      if (m.sz > 0.018) s.glint(x, y, m.sz, core, al * 0.65, ang);
    }
  },
});

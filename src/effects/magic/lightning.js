import { defineEffect, TAU, boltPath, drawBolt, smoothstep, clamp } from '../../core/index.js';

// 闪电：落雷 / 链式闪电 / 放射状闪电，每 2 帧重新随机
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
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const fade = 1 - smoothstep(0.45, 1, t);
    if (fade <= 0) return; // 末帧完全消散
    const rng = c.rngAt(Math.floor(c.frame / 2)); // 每 2 帧换一次形状
    const a = fade * (0.75 + 0.25 * rng.next());
    const br = Math.round(p.branches);
    // 主干 + 分叉
    const bolt = (x0, y0, x1, y1, w, sway) => {
      const pts = boltPath(rng, x0, y0, x1, y1, sway, 4);
      drawBolt(s, pts, w, col, core, a);
      for (let i = 0; i < br; i++) {
        const j = rng.int(2, pts.length - 3);
        const ang = Math.atan2(pts[j + 1][1] - pts[j - 1][1], pts[j + 1][0] - pts[j - 1][0]) + rng.sign() * rng.range(0.5, 1.1);
        const len = rng.range(0.16, 0.34);
        const ex = clamp(pts[j][0] + Math.cos(ang) * len, -0.94, 0.94), ey = clamp(pts[j][1] + Math.sin(ang) * len, -0.94, 0.94);
        drawBolt(s, boltPath(rng, pts[j][0], pts[j][1], ex, ey, 0.3, 3), w * 0.6, col, core, a * 0.75);
      }
    };
    const spark = (x, y, r) => {
      s.glow(x, y, r * 2.4, col, a, 1.6);
      s.glow(x, y, r, core, a * 1.3, 2);
      s.glint(x, y, r * 1.5, core, a);
    };
    if (p.style === 'chain') {
      for (let i = 1; i < c.nodes.length; i++) bolt(c.nodes[i - 1][0], c.nodes[i - 1][1], c.nodes[i][0], c.nodes[i][1], 0.075, 0.16);
      for (const [x, y] of c.nodes) spark(x, y, 0.13);
    } else if (p.style === 'nova') {
      const n = 4;
      for (let i = 0; i < n; i++) {
        const ang = (i / n) * TAU + rng.range(-0.35, 0.35), r = rng.range(0.7, 0.88);
        bolt(Math.cos(ang) * 0.1, Math.sin(ang) * 0.1, Math.cos(ang) * r, Math.sin(ang) * r, 0.08, 0.26);
      }
      spark(0, 0, 0.16);
    } else {
      // 落雷：自画面顶部劈到中心
      bolt(rng.range(-0.22, 0.22), -0.95, 0, 0.05, 0.09, 0.28);
      spark(0, 0.05, 0.15);
      for (let i = 0; i < 3; i++) { // 落点贴地的小电弧
        const ang = rng.range(-0.5, 0.5) + (i - 1) * 1.1, len = rng.range(0.22, 0.42);
        const ex = clamp(Math.cos(ang) * len * 1.3, -0.94, 0.94), ey = clamp(0.05 + Math.sin(ang) * len * 0.45, -0.94, 0.94);
        drawBolt(s, boltPath(rng, 0, 0.05, ex, ey, 0.3, 3), 0.035, col, core, a * 0.8);
      }
    }
  },
});

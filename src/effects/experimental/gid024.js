import { defineEffect, TAU, clamp, spawn, hash1 } from '../../core/index.js';

// GID-024 相位撕裂：空间裂口周期开合 —— 犬齿状虚空裂缝、辉光边缘、泄漏碎片与故障切片
// 裂口开合 / 边缘闪烁取整数频率，碎片一循环泄漏一整程 → 循环无缝；故障步进故意逐跳变。

export default defineEffect({
  id: 'exp.024',
  name: 'GID-024 相位撕裂',
  category: 'experimental',
  desc: '相位撕裂：虚空裂口周期开合，边缘辉光闪烁，泄出故障碎片与切片，可循环',
  loop: true,
  fps: 14,
  frames: 14,
  params: { rift: '#ff4fd8', edge: '#8ffcff', ambience: '#3b1466', shards: 12, glitch: 1, openness: 1 },
  schema: [
    { key: 'rift', label: '裂口辉光色', type: 'color' },
    { key: 'edge', label: '碎片/切片色', type: 'color' },
    { key: 'ambience', label: '环境辉光色', type: 'color' },
    { key: 'shards', label: '泄漏碎片数', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'glitch', label: '故障强度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'openness', label: '开合幅度', type: 'range', min: 0.2, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.35 },
  init(c) {
    const r = c.fork('tear');
    // 裂隙路径：上下延伸的锯齿折线
    c.tear = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      const y = -0.88 + (1.76 * i) / (n - 1);
      const x = 0.08 - 0.14 * (i / (n - 1)) + (i > 0 && i < n - 1 ? r.range(-0.09, 0.09) : 0);
      c.tear.push([x, y]);
    }
    c.shard = spawn(c.fork('shards'), Math.max(0, Math.round(c.p.shards)), (rr) => ({
      v: rr.range(0.08, 0.92), side: rr.sign(), drift: rr.range(0.18, 0.5),
      size: rr.range(0.02, 0.05), spin: rr.range(1.5, 4) * rr.sign(), ph: rr.range(0, 1),
    }));
    c.motes = spawn(c.fork('motes'), 4, (rr) => ({ ph: rr.range(0, 1), rx: rr.range(0.42, 0.6), ry: rr.range(0.6, 0.8), s: rr.range(0.02, 0.04) }));
  },
  render(c) {
    const { s, t, p } = c;
    const rift = c.color('rift'), edge = c.color('edge'), amb = c.color('ambience');
    const path = c.tear;
    const open = 0.5 + 0.5 * Math.sin(TAU * t); // 0..1 开合
    const w = 0.045 + 0.13 * open * p.openness;
    const gs = Math.floor(t * 9) % 9; // 故障步进（一循环 9 跳）
    const gj = (hash1(gs, 123) - 0.5) * 0.09 * p.glitch;
    const pt = (v) => {
      const f = clamp(v) * (path.length - 1);
      const i = Math.min(path.length - 2, Math.floor(f));
      const k = f - i;
      return [path[i][0] + (path[i + 1][0] - path[i][0]) * k, path[i][1] + (path[i + 1][1] - path[i][1]) * k];
    };

    // 环境辉光：沿裂口分布的三团微光，贴合裂缝走向
    for (const v of [0.22, 0.5, 0.78]) {
      const base = pt(v);
      s.glow(base[0], base[1], 0.3, amb, 0.13 + 0.06 * open, 1.6);
    }

    // 虚空裂口（覆盖式深色）
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      s.line(a[0] + gj, a[1], b[0] + gj, b[1], w, '#05010d', 0.95, false);
      s.line(a[0] + gj, a[1], b[0] + gj, b[1], w * 0.5, amb, 0.5 + 0.4 * open, true);
    }

    // 两侧辉光边缘（双频闪烁）
    for (const side of [-1, 1]) {
      const flick = Math.max(0, 0.55 + 0.3 * Math.sin(TAU * 3 * t + side) + 0.15 * Math.sin(TAU * 7 * t - side * 2));
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        const dx = b[0] - a[0], dy = b[1] - a[1];
        const l = Math.hypot(dx, dy) || 1;
        const ox = (-dy / l) * side * (w * 0.5 + 0.012), oy = (dx / l) * side * (w * 0.5 + 0.012);
        s.line(a[0] + ox + gj, a[1] + oy, b[0] + ox + gj, b[1] + oy, 0.026, rift, flick * (0.5 + 0.5 * open), true);
      }
    }
    // 白热中缝
    const coreA = Math.max(0, 0.4 + 0.4 * Math.sin(TAU * 5 * t));
    for (let i = 1; i < path.length; i++) {
      const a = path[i - 1], b = path[i];
      s.line(a[0] + gj, a[1], b[0] + gj, b[1], 0.01, '#ffffff', coreA * (0.4 + 0.6 * open), true);
    }
    // 顶点辉光
    for (let i = 1; i < path.length - 1; i++) {
      s.glow(path[i][0] + gj, path[i][1], 0.05 + 0.05 * open, rift, 0.22 + 0.15 * open, 2);
    }

    // 泄漏碎片：沿裂口法向漂出、自旋、渐隐
    for (const sh of c.shard) {
      const u = (sh.ph + t) % 1;
      const base = pt(sh.v);
      const x = base[0] + gj + sh.side * u * sh.drift;
      const y = base[1] + u * 0.1 * Math.sin(TAU * (2 * t + sh.ph));
      const a = Math.sin(Math.PI * u) * 0.75;
      if (a <= 0.02) continue;
      s.glint(x, y, sh.size * (1 - 0.4 * u), edge, a, sh.spin * u * TAU + sh.ph);
      s.glow(x, y, sh.size * 1.6, rift, a * 0.4, 2);
    }

    // 故障切片：水平错位亮线
    for (let i = 0; i < 3; i++) {
      const h1 = hash1(gs * 3 + i, 77);
      const h2 = hash1(gs * 3 + i, 99);
      const y = (h1 - 0.5) * 1.5;
      const base = pt((y + 0.9) / 1.8);
      const len = (0.08 + 0.3 * h2) * (0.4 + 0.6 * p.glitch);
      const dir = h2 > 0.5 ? 1 : -1;
      s.line(base[0] + gj, y, base[0] + gj + dir * len, y, 0.012, edge, 0.35 + 0.3 * open, true);
      s.glint(base[0] + gj + dir * len, y, 0.03, edge, 0.5);
    }

    // 环绕微光点
    for (const m of c.motes) {
      const a = TAU * (t + m.ph);
      const x = Math.cos(a) * m.rx + 0.02, y = Math.sin(a) * m.ry;
      const tw = 0.5 + 0.5 * Math.sin(TAU * (3 * t + m.ph));
      s.glint(x, y, m.s, edge, 0.25 + 0.3 * tw, a);
    }
  },
});

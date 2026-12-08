import { defineEffect, TAU, polar, clamp, ease, smoothstep, pulse, spawn } from '../../core/index.js';

// 传送：竖直光柱一闪、圆环向内收拢、残留星屑
export default defineEffect({
  id: 'magic.teleport',
  name: '传送',
  category: 'magic',
  desc: '竖直光柱一闪，圆环向内收拢，残留星屑缓缓飘散',
  fps: 16,
  frames: 14,
  params: { color: '#7fe8ff', core: '#ffffff', height: 1.2, style: 'out' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['out', '离开'], ['in', '到达']] },
    { key: 'height', label: '光柱高度', type: 'range', min: 0.5, max: 1.4, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.dust = spawn(c.fork('dust'), 14, (r) => ({
      a: r.angle(), rr: r.range(0.1, 0.7), delay: r.range(0.25, 0.55), life: r.range(0.3, 0.45),
      size: r.range(0.06, 0.1), drift: r.range(-0.12, 0.12),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const by = 0.45, sq = 0.36; // 地面高度与纵向压扁（伪 3D 俯视）
    const arrive = p.style === 'in';
    const t0 = arrive ? 0.04 : 0.28; // 光柱闪现时刻
    const fl = pulse(t, t0, t0 + 0.08, t0 + 0.2, t0 + 0.42);
    const out = 1 - smoothstep(0.85, 1, t); // 末帧完全消散
    const line = (r, w, color, al) => {
      const n = 24;
      for (let i = 0; i < n; i++) {
        const A = polar((i / n) * TAU, r), B = polar(((i + 1) / n) * TAU, r);
        s.line(A[0], by + A[1] * sq, B[0], by + B[1] * sq, w, color, al, true);
      }
    };
    // 圆环向内收拢（三道环依次错开）
    for (let i = 0; i < 3; i++) {
      const k = clamp((t - i * 0.13) / 0.45);
      if (k >= 1) continue;
      const al = (0.4 + 0.6 * smoothstep(0, 0.15, k)) * (1 - smoothstep(0.8, 1, k));
      line(0.82 * (1 - ease.inQuad(k)) + 0.04, 0.05, col, al * 0.9);
      line(0.82 * (1 - ease.inQuad(k)) + 0.04, 0.022, core, al * 0.7);
    }
    // 竖直光柱
    if (fl > 0) {
      const H = p.height, w = 0.28;
      s.eachIn(0, by - H / 2, Math.max(H / 2, w) + 0.05, (x, y, px, py) => {
        if (y > by || y < by - H) return;
        const u = (by - y) / H; // 0 底部 → 1 顶部
        const f = Math.max(0, 1 - Math.abs(x) / w) * (1 - smoothstep(0.7, 1, u)); // 顶部收尖
        const n = noise.fbm2(x * 6 + 3, y * 3 + t * 10, 2);
        const v = Math.pow(f, 1.4) * (0.6 + 0.6 * n) * fl;
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
        const k = Math.pow(f, 4) * fl;
        if (k > 0.02) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, k));
      });
      s.glow(0, by, 0.55, col, fl * 0.9, 1.6);
      s.glow(0, by, 0.22, core, fl * 1.3, 2);
      s.glint(0, by, 0.4, core, fl);
    }
    // 残留星屑：离开时下落，到达时上升
    for (const d of c.dust) {
      const age = (t - d.delay) / d.life;
      if (!(age >= 0 && age < 1)) continue;
      const x = Math.cos(d.a) * d.rr + d.drift * age;
      const y = by + Math.sin(d.a) * d.rr * sq + (arrive ? -0.5 : 0.45) * age;
      const al = Math.sin(age * Math.PI) * out;
      if (al <= 0.02) continue;
      s.glow(x, y, d.size * 1.6, col, al * 0.6, 2);
      s.glint(x, y, d.size, core, al, d.a);
    }
  },
});

import { defineEffect, TAU, ease, mix, spawn, eachParticle } from '../../core/index.js';

// GID-002 曜星爆闪 —— 「十字闪光」(flash.burst) 的炫酷增强版：
// 保留星形尖峰瞬间展开再消散的特征,叠加双层星芒、延迟二次爆闪、
// 冲击波环、中心十字星芒与四溅的火星拖尾
export default defineEffect({
  id: 'exp.002',
  name: 'GID-002 曜星爆闪',
  category: 'experimental',
  desc: '增强版十字闪光：双层星芒、延迟二次爆闪、冲击波环与四溅火星拖尾',
  fps: 20,
  frames: 10,
  params: { color: '#ffe9a0', core: '#ffffff', accent: '#ff9d4d', points: 4, length: 0.95, body: 0.5, rot: 0, sparks: 12, shock: 0.6 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'accent', label: '副色', type: 'color' },
    { key: 'points', label: '尖峰数', type: 'range', min: 2, max: 12, step: 1 },
    { key: 'length', label: '长度', type: 'range', min: 0.3, max: 1, step: 0.01 },
    { key: 'body', label: '中心厚度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'rot', label: '旋转', type: 'range', min: -90, max: 90, step: 1 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 24, step: 1 },
    { key: 'shock', label: '冲击波', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.35 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => {
      const a = r.angle(), v = r.range(1.3, 2.6);
      return { delay: r.range(0, 0.08), life: r.range(0.35, 0.7), x: 0, y: 0, vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3.6 };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const n = Math.max(2, Math.round(p.points));
    const base = (p.rot * Math.PI) / 180;
    // 一层星芒：与原版相同的"尖峰长短随种子变化"画法,额外带缓慢旋进
    const drawStar = (tt, scale, rot, bright) => {
      const grow = ease.outCubic(Math.min(1, tt / 0.3));
      const fade = Math.pow(Math.max(0, 1 - tt), 1.4) * bright;
      if (fade <= 0.01) return;
      const L = p.length * scale * (0.35 + 0.65 * grow);
      const rc = 0.34 * scale * (1 - 0.65 * tt);
      s.each((x, y, px, py) => {
        const d = Math.hypot(x, y);
        if (d > 1) return;
        const a = Math.atan2(y, x) + rot;
        const ca = Math.abs(Math.cos(a * n * 0.5));
        const wide = Math.pow(ca, 2), thin = Math.pow(ca, 12);
        const vary = 0.65 + 0.35 * c.noise.n2(Math.round((a * n) / TAU) * 3.7, 9.1);
        const len = L * vary * (p.body * 0.6 * wide + (1 - p.body * 0.6) * thin + 0.08);
        const f = Math.max(0, 1 - d / len);
        const v = Math.pow(f, 1.5) * fade * 1.6;
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
        const fc = Math.max(0, 1 - d / rc);
        const h = fc * fc * fade * 1.2 + f * f * f * thin * fade;
        if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
      });
    };
    drawStar(t, 1, base + t * 0.3, 1);
    // 延迟二次爆闪：更小、错开半个尖峰、反向旋进
    if (t > 0.14) {
      const t2 = (t - 0.14) / 0.86;
      drawStar(t2, 0.55, base + Math.PI / n - t2 * 0.5, 0.8);
    }
    // 中心闪光核心 + 十字星芒
    const fl = Math.pow(Math.max(0, 1 - t / 0.35), 1.5);
    if (fl > 0.01) {
      s.glow(0, 0, 0.5, core, fl * 0.9, 2);
      s.glow(0, 0, 0.22, core, fl, 2);
      s.glint(0, 0, 0.55 * (0.4 + 0.6 * fl), core, fl, Math.PI / 4, 0.08);
    }
    // 冲击波环
    if (p.shock > 0.01 && t > 0.1) {
      const u = Math.min(1, (t - 0.1) / 0.6);
      const rr = 0.12 + 0.8 * ease.outCubic(u);
      const al = Math.pow(1 - u, 1.6) * 0.65 * p.shock;
      s.ring(0, 0, rr, 0.045 + 0.06 * u, col, al, 0.6);
      s.ring(0, 0, rr * 0.92, 0.02, acc, al * 0.7, 0.6);
    }
    // 四溅火星（带拖尾与星芒）
    eachParticle(c.sparks, t, (sp, st) => {
      const a = Math.pow(1 - st.age, 1.2);
      const c2 = mix(col, core, 0.4 + 0.3 * st.age);
      s.line(st.x, st.y, st.x - sp.vx * 0.05, st.y - sp.vy * 0.05, 0.03, c2, a, true, 0.85);
      if (st.age < 0.5) s.glint(st.x, st.y, 0.05, core, a * 0.8, st.age * 3);
    });
  },
});

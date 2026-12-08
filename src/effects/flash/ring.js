import { defineEffect, TAU, ease, spawn, eachParticle, mix, clamp } from '../../core/index.js';

// 环形闪光：极快的细亮环向外弹出，带一圈放射短线
// 增强：主环外还有回声环、环上热点、短线尖端亮点、逐帧抖动，
//      以及沿环飞散的火星拖尾。
export default defineEffect({
  id: 'flash.ring',
  name: '环形闪光',
  category: 'flash',
  desc: '极快的细亮环向外弹出，带回声环、环上热点、放射短线与飞散火星',
  fps: 20,
  frames: 10,
  params: { color: '#8fe3ff', core: '#ffffff', radius: 0.82, width: 0.12, ticks: 16, tick: 0.12, sparks: 14 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'radius', label: '最大半径', type: 'range', min: 0.3, max: 0.95, step: 0.01 },
    { key: 'width', label: '环宽', type: 'range', min: 0.03, max: 0.3, step: 0.005 },
    { key: 'ticks', label: '短线数', type: 'range', min: 0, max: 40, step: 1 },
    { key: 'tick', label: '短线长度', type: 'range', min: 0, max: 0.3, step: 0.005 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => {
      const a = r.angle();
      return {
        delay: r.range(0, 0.14), life: r.range(0.4, 0.75),
        x: Math.cos(a) * 0.1, y: Math.sin(a) * 0.1,
        vx: Math.cos(a) * r.range(0.9, 1.9), vy: Math.sin(a) * r.range(0.9, 1.9),
        drag: 2.2, size: r.range(0.016, 0.04), size2: 0.004,
      };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame); // 每帧独立：环/短线逐帧抖动
    const out = ease.outCubic(t);
    const R = 0.06 + p.radius * out;
    const fade = Math.pow(1 - t, 0.8);
    const w = p.width * (1 - 0.65 * t);
    // 主环 + 亮芯 + 回声环
    s.ring(0, 0, R, w, col, fade, 1, true);
    s.ring(0, 0, R, w * 0.35, core, fade, 1, true);
    s.ring(0, 0, R * 0.88, w * 0.18, col, fade * 0.45, 0.8, true);
    s.glow(0, 0, R * 0.9, col, fade * 0.3 * (1 - t), 2);
    s.glow(0, 0, R * 0.25, core, fade * 0.5 * Math.max(0, 1 - t * 1.4), 2);
    // 环上热点：让环面明暗不均
    const hs = 4;
    for (let i = 0; i < hs; i++) {
      const a = (i / hs) * TAU + fr.angle() * 0.3;
      const hx = Math.cos(a) * R, hy = Math.sin(a) * R;
      s.glow(hx, hy, Math.max(0.03, w * 0.9), mix(col, core, 0.5), fade * 0.45, 2);
    }
    // 放射短线：逐帧长度/角度微抖，尖端带亮点
    const n = Math.round(p.ticks);
    const rng = c.rngAt(0);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng.range(-0.12, 0.12) + (fr.next() - 0.5) * 0.05;
      const len = p.tick * (1 - t) * (i % 2 ? 1 : 0.55) * rng.range(0.6, 1) * (0.85 + 0.3 * fr.next());
      const r0 = R + w * 0.5 + 0.02;
      const ca = Math.cos(a), sa = Math.sin(a);
      s.line(ca * r0, sa * r0, ca * (r0 + len), sa * (r0 + len), 0.035, col, fade * 0.9, true, 0.8);
      if (i % 4 === 0 && len > 0.02) s.glow(ca * (r0 + len), sa * (r0 + len), 0.025, core, fade * 0.55, 2);
    }
    // 沿环飞散的火星：带短拖尾
    eachParticle(c.sparks, t, (sp, st) => {
      const al = Math.pow(1 - st.age, 1.2) * 0.9;
      const c2 = mix(col, core, 0.2 + 0.5 * st.age);
      s.line(st.x, st.y, st.x - sp.vx * 0.05, st.y - sp.vy * 0.05, sp.size, c2, al, true, 0.85);
      if (st.age < 0.7) s.glow(st.x, st.y, sp.size * 0.8, core, al * 0.45, 2);
    });
  },
});

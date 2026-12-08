import { defineEffect, TAU, ease, spawn, eachParticle, mix, clamp } from '../../core/index.js';

// 命中闪光：短促的打击火花，中心闪盘 + 飞散的放射短线
// 增强：外扩冲击环、尖端亮点、逐帧光线抖动、四溅火星拖尾与中心十字星芒。
export default defineEffect({
  id: 'flash.hit',
  name: '命中闪光',
  category: 'flash',
  desc: '短促的打击火花：中心闪盘、放射短线、冲击环与四溅火星',
  fps: 20,
  frames: 8,
  params: { color: '#ffd166', core: '#ffffff', radius: 0.42, spikes: 8, length: 0.5, jitter: 0.5, sparks: 10 },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'radius', label: '闪盘大小', type: 'range', min: 0.15, max: 0.8, step: 0.01 },
    { key: 'spikes', label: '火花数', type: 'range', min: 3, max: 24, step: 1 },
    { key: 'length', label: '火花长度', type: 'range', min: 0.1, max: 1, step: 0.01 },
    { key: 'jitter', label: '随机度', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.25 },
  init(c) {
    const n = Math.round(c.p.spikes), j = c.p.jitter;
    c.sp = [];
    for (let i = 0; i < n; i++) {
      c.sp.push({ rot: (c.rng.next() - 0.5) * j * 0.9, len: 1 - c.rng.next() * j * 0.6 });
    }
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => {
      const a = r.angle(), v = r.range(1.0, 2.2);
      return {
        delay: r.range(0, 0.1), life: r.range(0.45, 0.85), x: 0, y: 0,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 3.0, g: 0.3,
        size: r.range(0.02, 0.045), size2: 0.004,
      };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame); // 每帧独立：光线长度/亮度逐帧抖动
    const out = ease.outCubic(t);
    const fade = 1 - t;
    const r = p.radius * (0.3 + 0.7 * out) * (1 - 0.55 * t);
    s.glow(0, 0, r, col, fade * 1.3, 1.5);
    s.glow(0, 0, r * 0.55, core, fade * 1.6, 2);
    // 外扩冲击环
    const ru = clamp((t - 0.04) / 0.6, 0, 1);
    if (ru > 0 && ru < 1) {
      const rr = r * 0.4 + p.radius * 1.25 * ease.outCubic(ru);
      const al = Math.pow(1 - ru, 1.6) * 0.5;
      s.ring(0, 0, rr, 0.03 + 0.05 * ru, col, al, 0.7);
      s.ring(0, 0, rr * 0.9, 0.015, core, al * 0.7, 0.7);
    }
    const n = c.sp.length;
    for (let i = 0; i < n; i++) {
      const sp = c.sp[i];
      const a = (i / n) * TAU + sp.rot + (fr.next() - 0.5) * 0.04;
      const len = p.length * sp.len * (0.35 + 0.65 * out) * (0.9 + 0.2 * fr.next());
      const r0 = r * 0.45 + len * 0.5 * t;
      const r1 = r0 + len * (1 - 0.45 * t);
      const ca = Math.cos(a), sa = Math.sin(a);
      s.line(ca * r1, sa * r1, ca * r0, sa * r0, 0.06, col, fade, true, 0.85);
      s.line(ca * r1, sa * r1, ca * (r0 + (r1 - r0) * 0.5), sa * (r0 + (r1 - r0) * 0.5), 0.028, core, fade, true, 0.6);
      if (t < 0.5) s.glow(ca * r1, sa * r1, 0.03, core, fade * 0.5, 2);
    }
    // 四溅火星：带拖尾，逐渐变暗
    eachParticle(c.sparks, t, (sp, st) => {
      const al = Math.pow(1 - st.age, 1.3) * (0.6 + 0.4 * Math.sin(Math.PI * st.age));
      const c2 = mix(col, core, 0.3 + 0.5 * st.age);
      s.line(st.x, st.y, st.x - sp.vx * 0.05, st.y - sp.vy * 0.05, st.size, c2, al, true, 0.85);
      if (st.age < 0.6) s.glow(st.x, st.y, st.size * 0.9, core, al * 0.55, 2);
    });
    // 中心十字星芒（快速消失）
    if (t < 0.4) s.glint(0, 0, r * 1.4, core, fade * 0.65, fr.angle() * 0.05, 0.06);
  },
});

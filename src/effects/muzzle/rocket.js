import { defineEffect, TAU, clamp, ease, smoothstep, pulse, energyRamp, spawn, eachParticle, mix, scale } from '../../core/index.js';

// 火箭发射：点火尾焰 + 向两侧翻滚的烟团，
// 喷口四溅的余烬、逐帧抖动的焰形、被火光照亮的烟滚与延迟升起的二次烟柱
export default defineEffect({
  id: 'muzzle.rocket',
  name: '火箭发射',
  category: 'muzzle',
  desc: '火箭发射点火：尾焰喷出，烟团向两侧翻滚扩散，余烬四溅并逐渐消散',
  fps: 20,
  frames: 14,
  params: { color: '#ff8a2a', core: '#fff3c4', smoke: '#a8adb8', length: 0.8, smokeAmount: 0.7, sparks: 16 },
  schema: [
    { key: 'color', label: '尾焰色', type: 'color' },
    { key: 'core', label: '焰心色', type: 'color' },
    { key: 'smoke', label: '烟色', type: 'color' },
    { key: 'length', label: '尾焰长度', type: 'range', min: 0.3, max: 1.2, step: 0.01 },
    { key: 'smokeAmount', label: '烟量', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'sparks', label: '余烬数', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.55, bloom: 0.25 },
  init(c) {
    c.puffs = spawn(c.fork('puffs'), Math.round(16 * c.p.smokeAmount), (r, i) => ({
      side: i % 2 ? 1 : -1, a: r.range(0.45, 1.25), d: r.range(0.25, 0.62), w: r.range(0.09, 0.17), delay: r.range(0, 0.25), seed: r.range(0, 9),
    }));
    // 喷口余烬：沿尾焰方向迸出，带重力、拖尾与逐帧明灭
    c.embers = spawn(c.fork('embers'), Math.max(0, Math.round(c.p.sparks)), (r) => {
      const a = -Math.PI / 2 + r.range(-0.95, 0.95), v = r.range(1.2, 2.8);
      return {
        delay: r.range(0, 0.3), life: r.range(0.32, 0.65), x: 0, y: 0.45,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.1, g: 0.7,
        tw: r.range(8, 18), ph: r.range(0, TAU),
      };
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), smoke = c.color('smoke');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口：画面中心偏左，随方向旋转
    const fr = c.rngAt(c.frame);
    const fire = (0.35 + 0.65 * smoothstep(0, 0.1, t)) * (1 - smoothstep(0.4, 0.85, t));
    // 烟团：向两侧翻滚扩散（位置叠加缓慢噪声漂移，避免整齐排布）
    for (const q of c.puffs) {
      const age = clamp((t - q.delay) / (0.98 - q.delay));
      if (age <= 0) continue;
      const a = dir + q.side * q.a, d = 0.08 + q.d * ease.outCubic(age);
      const drift = (noise.n2(q.seed, t * 2.4) - 0.5) * 0.05 * age;
      s.puff(ox + Math.cos(a) * d + drift, oy + Math.sin(a) * d, q.w * (0.55 + 0.75 * age), smoke, (1 - age) * (1 - age) * 0.85 * Math.min(1, p.smokeAmount * 1.4), 0.45, q.seed + age * 1.5, 0.35);
    }
    // 喷口两侧被火光照亮的低层烟滚
    const sm = p.smokeAmount;
    if (sm > 0.01) {
      const sg = smoothstep(0.08, 0.32, t) * (1 - smoothstep(0.55, 1, t));
      for (let i = -1; i <= 1; i += 2) {
        const a = dir + i * 1.35, d = 0.12 + 0.2 * ease.outCubic(Math.min(1, t / 0.5));
        s.puff(ox + Math.cos(a) * d, oy + Math.sin(a) * d + 0.03, 0.11 + 0.12 * t, scale(smoke, 0.92), sg * sm * 0.5, 0.5, 3.1 + i, 0.4);
        if (fire > 0.05) s.glow(ox + Math.cos(a) * d, oy + Math.sin(a) * d, 0.2, col, sg * fire * 0.18, 2);
      }
    }
    // 尾焰：先张开再收尖，带激波菱形与逐帧抖动
    const L = p.length * (0.35 + 0.65 * smoothstep(0, 0.25, t)) * (0.92 + 0.08 * Math.sin(t * 60)) * (0.96 + 0.04 * fr.next());
    const W = 0.1 * (0.94 + 0.06 * fr.next());
    s.each((x, y, px, py) => {
      const rx = x - ox, ry = y - oy;
      const al = rx * cd + ry * sd, u = al / L;
      if (u <= 0 || u >= 1) return;
      const ac = -rx * sd + ry * cd;
      const n = noise.n2(al * 6 - t * 30, ac * 9 + 4);
      const w = W * (0.5 + 0.9 * u) * Math.pow(1 - u, 0.6);
      const e = Math.abs(ac) / (w * (0.75 + 0.5 * n) + 1e-4);
      if (e >= 1) return;
      const dia = 0.5 + 0.5 * Math.cos(al * 26 - t * 20);
      s.heatPx(px, py, Math.pow(1 - e, 1.1) * (0.5 + 0.5 * dia + 0.5 * n) * fire * 1.5);
    });
    s.heatGlow(ox, oy, 0.15, 1.6 * fire, 1);
    s.emit(energyRamp(col, core));
    if (fire > 0.04) {
      s.glow(ox + cd * 0.1, oy + sd * 0.1, 0.5, col, 0.45 * fire, 2);
      s.glow(ox, oy, 0.1, core, 0.8 * fire * (0.8 + 0.2 * fr.next()), 2);
      s.glint(ox, oy, 0.2 * fire, core, fire * 0.7, fr.next() * Math.PI);
    }
    // 余烬：短拖尾 + 星芒闪烁
    eachParticle(c.embers, t, (sp, st) => {
      const life = 1 - st.age;
      const tw = 0.4 + 0.6 * Math.sin(st.age * sp.tw + sp.ph);
      const a = Math.max(0, life) * tw * (0.5 + 0.5 * fire + 0.2);
      if (a <= 0.01) return;
      s.line(st.x, st.y, st.x - sp.vx * 0.03, st.y - sp.vy * 0.03, 0.022, mix(col, core, 0.5), a, true, 0.85);
      if (tw > 0.62) s.glint(st.x, st.y, 0.028 + 0.014 * tw, core, a * 1.1, st.age * 5);
    });
    // 末尾升起的稀薄二次烟
    const tail = pulse(t, 0.5, 0.68, 0.85, 1);
    if (tail > 0.01 && sm > 0.01) {
      for (let i = 0; i < 3; i++) {
        const a = dir + (i - 1) * 0.7;
        s.puff(ox + Math.cos(a) * 0.16, oy + Math.sin(a) * 0.16 - tail * 0.12, 0.09 + 0.08 * tail, scale(smoke, 0.8), tail * sm * 0.22, 0.5, i * 4.2 + t * 2, 0.4);
      }
    }
  },
});

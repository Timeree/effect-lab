import { defineEffect, TAU, clamp, ease, smoothstep, pulse, spawn, eachParticle, mix, scale } from '../../core/index.js';

// 轨道炮口：沿炮管方向扩张的多层能量环、双螺旋电流与长亮束，
// 两侧导轨放电、束流节点、逐帧闪烁的电火花与末端电离余晖
export default defineEffect({
  id: 'muzzle.rail',
  name: '轨道炮口',
  category: 'muzzle',
  desc: '轨道炮口：能量环沿炮管方向依次扩张，双螺旋束流、导轨电弧与四溅火花',
  fps: 20,
  frames: 12,
  params: { color: '#5cf2c8', core: '#ffffff', rings: 3, length: 1.1, sparks: 14 },
  schema: [
    { key: 'color', label: '能量色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'rings', label: '环数', type: 'int', min: 1, max: 4, step: 1 },
    { key: 'length', label: '光束长度', type: 'range', min: 0.5, max: 1.3, step: 0.01 },
    { key: 'sparks', label: '火花数', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 9, dither: 0.55, bloom: 0.3 },
  init(c) {
    // 导轨火花：从炮口两侧与前缘迸出，短拖尾 + 逐帧明灭 + 轻微下坠
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => {
      const a = -Math.PI / 2 + r.range(-0.85, 0.85), v = r.range(1.1, 2.5);
      return {
        delay: r.range(0, 0.24), life: r.range(0.3, 0.6), x: 0, y: 0.45,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v, drag: 2.7, g: 0.5,
        tw: r.range(9, 20), ph: r.range(0, Math.PI * 2),
      };
    });
    // 沿束流向前滚动的能量节点
    c.nodes = spawn(c.fork('nodes'), 8, (r, i) => ({ u: r.range(0.05, 0.95), sp: r.range(0.5, 1.3), w: r.range(0.5, 1.25), ph: r.range(0, 6) }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const dir = -Math.PI / 2, cd = Math.cos(dir), sd = Math.sin(dir);
    const ox = -0.45 * cd, oy = -0.45 * sd; // 炮口：画面中心偏左，随方向旋转
    const fr = c.rngAt(c.frame); // 逐帧闪烁
    const beam = (0.3 + 0.7 * smoothstep(0.04, 0.16, t)) * (1 - smoothstep(0.45, 0.88, t)); // 光束包络
    const L = p.length * (0.97 + 0.03 * fr.next()), W = 0.075 * (0.92 + 0.08 * fr.next());
    if (beam > 0.05) {
      // 双螺旋电流 + 细亮束 + 沿程湍流
      s.each((x, y, px, py) => {
        const rx = x - ox, ry = y - oy;
        const al = rx * cd + ry * sd, u = al / L;
        if (al < -0.04 || u > 1) return;
        const ac = -rx * sd + ry * cd;
        const amp = 0.13 * Math.min(1, Math.max(0, u) * 2.5) * (1 - 0.5 * u);
        const ph = al * 16 - t * TAU * 4;
        const q1 = (ac - Math.sin(ph) * amp) / 0.04, q2 = (ac + Math.sin(ph) * amp) / 0.04;
        const front = Math.cos(ph) > 0 ? 1 : 0.5; // 朝前的一股更亮
        const hel = Math.max(Math.exp(-q1 * q1) * front, Math.exp(-q2 * q2) * (1.5 - front));
        const q = ac / W;
        const turb = 0.78 + 0.44 * noise.n2(al * 11 - t * 34, ac * 13 + 3); // 束流表面湍流
        const body = (Math.exp(-q * q) * 0.75 + Math.exp(-q * q * 5) * 0.9) * turb;
        const env = beam * (1 - smoothstep(0.75, 1, u));
        const v = Math.max(hel * 0.8, body * 0.85) * env;
        if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(1, v));
        const h = Math.max(hel * hel * 0.5 * front, Math.exp(-q * q * 5) * (0.8 + 0.2 * turb)) * env;
        if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(1, h));
      });
      // 两侧导轨：平行放电细线，强化"轨道"轮廓
      const railW = beam * (0.55 + 0.45 * fr.next());
      for (let side = -1; side <= 1; side += 2) {
        const rx = ox + -sd * 0.085 * side, ry = oy + cd * 0.085 * side;
        s.line(rx - cd * 0.02, ry - sd * 0.02, rx + cd * L * 0.92, ry + sd * L * 0.92, 0.026, mix(col, core, 0.4), railW * 0.75, true, 0.7);
        s.line(rx, ry, rx + cd * L * 0.8, ry + sd * L * 0.8, 0.012, core, railW * 0.5, true, 0.6);
      }
      // 束流节点：向前流动的亮点与环
      for (const nd of c.nodes) {
        const uu = (nd.u + t * nd.sp) % 1;
        const d = uu * L, a = beam * (0.35 + 0.25 * Math.sin(uu * 9 + nd.ph)) * (1 - 0.5 * uu);
        if (a <= 0.02) continue;
        const nx = ox + cd * d, ny = oy + sd * d;
        s.glow(nx, ny, 0.05 * nd.w, mix(col, core, 0.5), a * 0.9, 2);
        s.ring(nx, ny, W * (0.5 + 0.5 * uu) + 0.01, 0.012, core, a * 0.5, 0.7);
      }
      // 束流末端：亮头 + 星芒 + 微弱锥形余辉
      const tipx = ox + cd * L, tipy = oy + sd * L;
      s.glow(tipx, tipy, 0.14, mix(col, core, 0.5), beam * 0.9, 2);
      s.glint(tipx, tipy, 0.16 * beam, core, beam * 0.8, fr.next() * Math.PI);
    }
    // 能量环：主环依次扩张 + 一层更慢更宽的次级冲击环
    for (let i = 0; i < p.rings; i++) {
      const age = clamp((t - 0.08 - i * 0.13) / 0.55);
      if (age <= 0 || age >= 1) continue;
      const d = 0.06 + 0.4 * ease.outQuad(age), R = 0.06 + 0.26 * ease.outCubic(age);
      const a = (1 - age) * (1 - age) * smoothstep(0, 0.12, age);
      s.ring(ox + cd * d, oy + sd * d, R, 0.055, col, a * 0.8, 0.7);
      s.ring(ox + cd * d, oy + sd * d, R, 0.03, core, a, 0.7);
      // 次级慢环：更大更淡，延迟展开
      const u2 = clamp((t - 0.16 - i * 0.13) / 0.7);
      if (u2 > 0 && u2 < 1) {
        const d2 = 0.05 + 0.32 * ease.outQuad(u2), R2 = 0.09 + 0.42 * ease.outCubic(u2);
        s.ring(ox + cd * d2, oy + sd * d2, R2, 0.016, mix(col, core, 0.25), Math.pow(1 - u2, 1.8) * 0.34, 0.8);
      }
    }
    // 炮口闪光 + 电子火花
    const flash = (0.45 + 0.55 * smoothstep(0, 0.1, t)) * (1 - smoothstep(0.1, 0.6, t));
    if (flash > 0.03) {
      s.glow(ox, oy, 0.3, col, 0.8 * flash, 2);
      s.glow(ox, oy, 0.13, core, 1.1 * flash, 2);
      s.glint(ox, oy, 0.4 * flash, core, flash, dir);
      s.glint(ox, oy, 0.26 * flash, col, flash * 0.7, dir + Math.PI / 4);
    }
    eachParticle(c.sparks, t, (sp, st) => {
      const life = 1 - st.age;
      const tw = 0.4 + 0.6 * Math.sin(st.age * sp.tw + sp.ph);
      const a = Math.max(0, life) * tw * (0.55 + 0.45 * beam);
      if (a <= 0.01) return;
      s.line(st.x, st.y, st.x - sp.vx * 0.03, st.y - sp.vy * 0.03, 0.022, mix(col, core, 0.45), a, true, 0.85);
      if (tw > 0.66) s.glint(st.x, st.y, 0.028 + 0.016 * tw, core, a * 1.1, st.age * 5);
    });
    // 电离余晖：光束消退后仍在末端缓缓飘散
    const haze = pulse(t, 0.6, 0.72, 0.82, 1);
    if (haze > 0.01) {
      for (let i = 0; i < 2; i++) {
        const a = -Math.PI / 2 + (i - 0.5) * 0.5;
        s.puff(ox + cd * L * 0.82 + Math.cos(a) * 0.05, oy + sd * L * 0.82 + Math.sin(a) * 0.05, 0.09 + 0.06 * haze, scale(col, 0.75), haze * 0.14, 0.5, i * 3.3 + t * 2, 0.4, true);
      }
    }
  },
});

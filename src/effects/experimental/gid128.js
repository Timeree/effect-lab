import { defineEffect, TAU, clamp, ease, smoothstep, mix, spawn } from '../../core/index.js';
import { burstSparks, eachBurst, drawStreak, starFlare } from '../_tools/index.js';

// GID-128 剑气纵横：两道交错挥砍的弧光剑气，沿弧火花、挥砍前沿亮斑与收势余辉
export default defineEffect({
  id: 'exp.128',
  name: 'GID-128 剑气纵横',
  category: 'experimental',
  desc: '两道交错挥砍的弧光剑气：沿弧火花、挥砍前沿亮斑与收势余辉',
  loop: false,
  fps: 18,
  frames: 12,
  params: { color: '#bfe8ff', core: '#ffffff', accent: '#4d8fff', radius: 0.55, sweep: 2.4, sparks: 14 },
  schema: [
    { key: 'color', label: '剑气色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'accent', label: '剑气副色', type: 'color' },
    { key: 'radius', label: '剑气半径', type: 'range', min: 0.35, max: 0.8, step: 0.01 },
    { key: 'sweep', label: '挥砍弧度', type: 'range', min: 1.2, max: 3.6, step: 0.01 },
    { key: 'sparks', label: '火花数', type: 'int', min: 0, max: 30, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    const R = clamp(c.p.radius, 0.35, 0.8);
    const sw = clamp(c.p.sweep, 1.2, 3.6);
    // 沿弧火花：在挥砍路径上按到达时刻延迟迸出
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => {
      const u = r.range(0.05, 0.95);
      const a = -2.4 + sw * u;
      const v = r.range(0.4, 1.0);
      return {
        delay: 0.06 + 0.42 * u, life: r.range(0.18, 0.4),
        x: Math.cos(a) * R, y: Math.sin(a) * R,
        vx: Math.cos(a) * v, vy: Math.sin(a) * v - 0.2,
        drag: 2.6, g: 0.5, size: r.range(0.008, 0.022), dir: a + Math.PI / 2,
      };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core'), acc = c.color('accent');
    const fr = c.rngAt(c.frame * 37 + 5);
    const R = clamp(p.radius, 0.35, 0.8);
    const sw = clamp(p.sweep, 1.2, 3.6);
    const fade = 1 - smoothstep(0.55, 1, t);
    // 一道挥砍：弧线沿 sign 方向扫过，前沿亮、后方拖出渐隐余辉
    const slash = (r, aStart, sign, t0, dur, width, cc, alpha) => {
      const u = clamp((t - t0) / dur);
      if (u <= 0 || alpha <= 0.01) return;
      const lead = aStart + sign * sw * ease.outCubic(u);
      const segs = 26;
      const pts = [];
      for (let i = 0; i <= segs; i++) {
        const a = aStart + (lead - aStart) * (i / segs);
        pts.push([Math.cos(a) * r, Math.sin(a) * r]);
      }
      for (let i = 1; i < pts.length; i++) {
        const k = i / segs; // 0 尾 → 1 前沿
        const env = Math.pow(k, 1.6) * alpha * fade;
        if (env <= 0.01) continue;
        const w = width * (0.5 + 0.6 * k);
        s.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w * 2.6, cc, env * 0.3, true);
        s.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w, cc, env, true);
        s.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w * 0.4, core, env, true);
        if (i === pts.length - 1) {
          s.glow(pts[i][0], pts[i][1], w * 3, cc, env * 0.5, 2);
          s.glint(pts[i][0], pts[i][1], w * 4, core, env * 0.8, fr.angle());
        }
      }
    };
    // 两道交错的剑气（第二道延迟、反向、略小）
    slash(R, -2.4, 1, 0.04, 0.42, 0.045, col, 0.9);
    slash(R * 0.94, 2.4, -1, 0.16, 0.42, 0.04, mix(col, acc, 0.4), 0.75);
    // 中心交击闪光
    const fl = 1 - smoothstep(0.3, 0.55, t);
    if (fl > 0.01) starFlare(s, 0, 0, 0.14 * fl + 0.03, col, core, fl * 0.8, fr.angle(), 4);
    // 沿弧火花
    eachBurst(c.sparks, t, (q, st) => {
      const a = (1 - st.age) * fade;
      if (a <= 0.01) return;
      drawStreak(s, st.x, st.y, q.dir, 0.04, q.size * 0.6, mix(col, core, 0.5), core, a * 0.8, 0.85);
      if (a > 0.4) s.glint(st.x, st.y, q.size * 1.4, core, a * 0.5, q.dir);
    });
  },
});

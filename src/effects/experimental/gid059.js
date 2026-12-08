import { defineEffect, TAU, clamp, smoothstep, spawn, eachParticle, mix, scale } from '../../core/index.js';

// GID-059 荆棘藤蔓：多根带刺藤蔓从泥土中钻出、卷曲生长，展开叶片
export default defineEffect({
  id: 'exp.059',
  name: 'GID-059 荆棘藤蔓',
  category: 'experimental',
  desc: '带刺的藤蔓从土里钻出并向上卷曲生长，侧枝、尖刺与叶片依次展开后回缩',
  loop: true,
  fps: 14,
  frames: 18,
  params: { stem: '#3b8a3a', leaf: '#82d94f', thorn: '#e8dda2', vines: 5, radius: 0.85, foliage: 0.8 },
  schema: [
    { key: 'stem', label: '藤蔓色', type: 'color' },
    { key: 'leaf', label: '叶片色', type: 'color' },
    { key: 'thorn', label: '尖刺色', type: 'color' },
    { key: 'vines', label: '藤蔓数', type: 'int', min: 2, max: 8, step: 1 },
    { key: 'radius', label: '生长高度', type: 'range', min: 0.5, max: 1, step: 0.01 },
    { key: 'foliage', label: '叶片密度', type: 'range', min: 0.2, max: 1, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.16 },
  init(c) {
    const r = c.fork('vines');
    const n = clamp(Math.round(c.p.vines), 2, 8);
    const R = clamp(c.p.radius, 0.4, 1);
    const foliage = clamp(c.p.foliage, 0.1, 1);
    const steps = 14;
    const groundY = 0.9;

    const decorate = (st, stepLeaf, stepThorn, prob) => {
      const pts = st.pts, m = pts.length;
      for (let j = 2; j < m - 1; j += stepThorn) {
        const a = pts[j - 1], b = pts[j + 1];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        const side = r.next() < 0.5 ? -1 : 1;
        const nx = (-dy / l) * side, ny = (dx / l) * side;
        st.thorns.push({
          u: j / (m - 1), x: pts[j][0], y: pts[j][1], nx, ny,
          len: r.range(0.028, 0.058), w: r.range(0.01, 0.018),
        });
      }
      for (let j = 2; j < m - 1; j += stepLeaf) {
        if (r.next() > prob) continue;
        const a = pts[j - 1], b = pts[j + 1];
        const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
        const side = r.next() < 0.5 ? -1 : 1;
        const nx = (-dy / l) * side, ny = (dx / l) * side;
        st.leaves.push({
          u: j / (m - 1), x: pts[j][0], y: pts[j][1],
          ang: Math.atan2(ny, nx) + r.range(-0.4, 0.4),
          size: r.range(0.055, 0.095), phase: r.range(0, TAU),
        });
      }
    };

    c.vines = [];
    for (let i = 0; i < n; i++) {      const phase = r.range(0, TAU);
      const originX = (n === 1 ? 0 : -0.66 + (1.32 * i) / (n - 1)) + r.range(-0.06, 0.06);
      const total = (1.0 + 0.95 * R) * r.range(0.9, 1.05);
      const amp = r.range(0.08, 0.2);
      const lean = r.range(-0.24, 0.24);
      const freq = r.int(1, 2);
      const pts = [];
      for (let j = 0; j <= steps; j++) {
        const u = j / steps;
        const x = clamp(originX + amp * Math.sin(u * Math.PI * 2 * freq + phase) * (0.35 + 0.65 * u) + lean * u * u, -0.96, 0.96);
        const y = groundY - total * u + 0.018 * Math.sin(u * 8 + phase) * (1 - u);
        pts.push([x, y]);
      }
      const main = { pts, w: r.range(0.032, 0.05), threshold: 0, span: 1, phase, leaves: [], thorns: [] };
      decorate(main, 2, 2, foliage);
      c.vines.push(main);

      // 侧枝：从主藤中段斜向上伸出
      const j0 = r.int(4, steps - 3);
      const sx = pts[j0][0], sy = pts[j0][1];
      const side = r.next() < 0.5 ? -1 : 1;
      let ang = -Math.PI / 2 + side * r.range(0.55, 1.15);
      const shootLen = r.range(0.22, 0.4);
      const spts = [[sx, sy]];
      let px = sx, py = sy;
      for (let k = 0; k < 7; k++) {
        ang += r.range(-0.18, 0.18);
        px += (Math.cos(ang) * shootLen) / 7;
        py += (Math.sin(ang) * shootLen) / 7;
        spts.push([clamp(px, -0.97, 0.97), py]);
      }
      const shoot = {
        pts: spts, w: r.range(0.018, 0.028), threshold: j0 / steps, span: 0.35, phase, leaves: [], thorns: [],
      };
      decorate(shoot, 2, 2, foliage * 0.9);
      c.vines.push(shoot);
    }
    // 地表草丛：打散平直的地平线
    c.grass = [];
    const rg = c.fork('grass');
    for (let i = 0; i < 40; i++) {
      c.grass.push({
        x: rg.range(-0.97, 0.97), h: rg.range(0.04, 0.13), lean: rg.range(-0.3, 0.3),
        phase: rg.range(0, TAU), w: rg.range(0.008, 0.016),
      });
    }
    // 藤蔓钻出时翻起的土块
    c.crumbs = [];
    const rc = c.fork('crumbs');
    const mains = c.vines.filter((v) => v.threshold === 0);
    for (let i = 0; i < 22; i++) {
      const b = mains[rc.int(0, mains.length - 1)].pts[0];
      c.crumbs.push({
        delay: rc.range(0.02, 0.2), life: rc.range(0.18, 0.34),
        x: b[0] + rc.range(-0.05, 0.05), y: 0.88,
        vx: rc.range(-0.45, 0.45), vy: rc.range(-0.85, -0.25),
        drag: 1.4, g: 1.6, size: rc.range(0.008, 0.021), spin: rc.range(-6, 6), rot: rc.angle(),
      });
    }
    // 空气中的花粉/尘点
    c.pollen = spawn(c.fork('pollen'), 20, (rp) => ({
      x: rp.range(-0.9, 0.9), y: rp.range(-0.5, 0.75), wob: rp.range(0, TAU),
      size: rp.range(0.007, 0.016), speed: rp.int(1, 2), rise: rp.range(0.05, 0.16),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const stem = c.color('stem'), leaf = c.color('leaf'), thorn = c.color('thorn');
    const R = clamp(p.radius, 0.4, 1);
    const env = Math.sin(Math.PI * t);
    const growth = Math.pow(Math.max(0, env), 1.5); // 首尾归零 → 循环无缝

    // 泥土与坡面
    const soil = mix(scale(stem, 0.32), [0.1, 0.07, 0.04], 0.55);
    s.each((x, y, px, py) => {
      const ridge = 0.9 + 0.02 * noise.fbm2(x * 3 + 2, 0.5, 2) + 0.008 * Math.sin(x * 13);
      if (y < ridge) return;
      const d = clamp((y - ridge) / 0.18);
      const cc = mix(scale(soil, 0.65), soil, 0.3 + 0.7 * d);
      s.overPx(px, py, cc[0], cc[1], cc[2], 0.92);
    });

    // 地表草丛：细小的深绿草叶随呼吸轻摆
    const grassCol = mix(scale(stem, 0.55), leaf, 0.12);
    for (const g of c.grass) {
      const sway = 0.02 * Math.sin(t * TAU + g.phase) + g.lean * 0.02;
      const by = 0.9 + 0.02 * noise.fbm2(g.x * 3 + 2, 0.5, 2) + 0.008 * Math.sin(g.x * 13);
      s.line(g.x, by + 0.01, g.x + g.lean * g.h + sway, by - g.h,
        g.w, grassCol, 0.5, false, 0, 0.6);
    }

    if (growth <= 0.002) return;

    // 出土的土块：先往外崩，再落回地面
    eachParticle(c.crumbs, t, (cr, st) => {
      const a = Math.sin(Math.PI * st.age) * 0.7;
      if (a <= 0.01) return;
      const cs = Math.cos(st.rot), sn = Math.sin(st.rot);
      s.over(st.x, st.y, scale(soil, 0.7), a);
      s.over(st.x + cs * cr.size, st.y + sn * cr.size * 0.6, scale(soil, 0.45), a * 0.8);
    });

    // 先画藤蔓主体
    for (const st of c.vines) {
      const g = clamp((growth - st.threshold) / st.span);
      if (g <= 0.002) continue;
      const pts = st.pts, m = pts.length;
      const swayAt = (x, y, u) => 0.014 * Math.sin(t * TAU + y * 3.6 + st.phase) * (0.3 + 0.7 * u);
      for (let i = 1; i < m; i++) {
        const u0 = (i - 1) / (m - 1), u1 = i / (m - 1);
        if (u0 >= g) break;
        const endU = Math.min(u1, g);
        const a = pts[i - 1], b = pts[i];
        const k = (endU - u0) / Math.max(1e-5, u1 - u0);
        const ax = a[0] + swayAt(a[0], a[1], u0), ay = a[1];
        const ex = a[0] + (b[0] - a[0]) * k;
        const ey = a[1] + (b[1] - a[1]) * k;
        const exs = ex + swayAt(ex, ey, endU);
        const w = st.w * (1 - 0.55 * u0) * (0.55 + 0.45 * growth);
        if (w <= 0.001) continue;
        s.line(ax, ay, exs, ey, w * 1.7, scale(stem, 0.28), 0.95, false, 0, 0.55);
        s.line(ax, ay, exs, ey, w, stem, 1, false, 0, 0.55);
        s.line(ax, ay, exs, ey, w * 0.32, mix(stem, leaf, 0.5), 0.55, false, 0, 0.7);
      }
    }

    // 再画尖刺与叶片，保证在藤蔓之上
    for (const st of c.vines) {
      const g = clamp((growth - st.threshold) / st.span);
      if (g <= 0.002) continue;
      const swayAt = (x, y, u) => 0.014 * Math.sin(t * TAU + y * 3.6 + st.phase) * (0.3 + 0.7 * u);
      for (const th of st.thorns) {
        if (g < th.u) continue;
        const sx = th.x + swayAt(th.x, th.y, th.u);
        const a = smoothstep(0, 0.1, g - th.u);
        if (a <= 0.01) continue;
        const ex = sx + th.nx * th.len, ey = th.y + th.ny * th.len;
        s.line(sx, th.y, ex, ey, th.w, thorn, a * 0.95, false, 0, 0.4);
        s.line(sx, th.y, ex, ey, th.w * 0.45, mix(thorn, leaf, 0.3), a * 0.7, false, 0, 0.5);
      }
      for (const lf of st.leaves) {
        if (g < lf.u) continue;
        const a = smoothstep(0, 0.14, g - lf.u);
        if (a <= 0.01) continue;
        const x = lf.x + swayAt(lf.x, lf.y, lf.u);
        const ang = lf.ang + 0.16 * Math.sin(t * TAU * 2 + lf.phase);
        const dx = Math.cos(ang), dy = Math.sin(ang);
        const L = lf.size * 2.3, W = lf.size * 0.58;
        const nx = -dy, ny = dx;
        const ex = x + dx * L, ey = lf.y + dy * L;
        const mx = x + dx * L * 0.5, my = lf.y + dy * L * 0.5;
        s.eachIn(mx, my, L * 0.62, (xp, yp, px, py) => {
          const along = (xp - x) * dx + (yp - lf.y) * dy;
          if (along < 0 || along > L) return;
          const perp = (xp - x) * nx + (yp - lf.y) * ny;
          const half = W * Math.pow(Math.sin(Math.PI * along / L), 0.62);
          if (Math.abs(perp) > half) return;
          let cc = mix(scale(leaf, 0.5), leaf, clamp(along / L));
          if (Math.abs(perp) > half * 0.78) cc = mix(cc, scale(leaf, 0.32), 0.5);
          s.overPx(px, py, cc[0], cc[1], cc[2], a);
        });
        s.line(x, lf.y, ex, ey, 0.008, mix(leaf, thorn, 0.35), a * 0.55, false, 0, 0.6);
        // 叶尖的露珠/高光
        if (lf.size > 0.068 && Math.round(lf.phase * 10) % 3 === 0) {
          const gl = 0.55 + 0.45 * Math.sin(t * TAU * 2 + lf.phase);
          s.add(ex, ey, mix(leaf, thorn, 0.5), a * gl * 0.7);
          s.glow(ex, ey, lf.size * 0.5, mix(leaf, [1, 1, 1], 0.4), a * gl * 0.4, 1.8);
        }
      }
    }

    // 花粉与尘点：缓缓上浮、打着旋
    for (const pn of c.pollen) {
      const yy = pn.y - pn.rise * (0.5 + 0.5 * Math.sin(t * TAU * pn.speed + pn.wob));
      const xx = pn.x + 0.03 * Math.sin(t * TAU * 2 + pn.wob * 1.3);
      const tw = 0.4 + 0.6 * (0.5 + 0.5 * Math.sin(t * TAU * 3 + pn.wob));
      const a = tw * 0.4 * (0.4 + 0.6 * growth);
      if (a <= 0.01) continue;
      s.glow(xx, yy, pn.size * 2.2, mix(leaf, thorn, 0.5), a * 0.7, 1.7);
      if (tw > 0.8) s.add(xx, yy, mix(thorn, [1, 1, 1], 0.4), a * 0.6);
    }

    // 根部湿土的一点点高光
    s.glow(0, 0.9, 0.45 * R, mix(stem, leaf, 0.4), 0.07 * growth, 1.5);
  },
});

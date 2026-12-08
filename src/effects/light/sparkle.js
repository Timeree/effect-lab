import { defineEffect, TAU, spawn, mix } from '../../core/index.js';

// 星光闪烁：随机位置此起彼伏的星芒
// 增强：星点带周期漂移与逐帧亮度抖动、峰值时多出八角细芒、
//      星点周围轻辉光、以及横向穿行的浮尘光点。
export default defineEffect({
  id: 'light.sparkle',
  name: '星光闪烁',
  category: 'light',
  desc: '随机位置此起彼伏的星芒，带漂移、八角细芒与穿行浮尘，可循环',
  loop: true,
  fps: 14,
  params: { color: '#ffe9a8', core: '#ffffff', count: 9, magnitude: 1, spread: 0.85, dust: 14, style: 'star' },
  schema: [
    { key: 'color', label: '主色', type: 'color' },
    { key: 'core', label: '核心色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['star', '四角星'], ['cross', '细十字'], ['diamond', '菱形'], ['dot', '光点']] },
    { key: 'count', label: '数量', type: 'range', min: 1, max: 30, step: 1 },
    { key: 'magnitude', label: '大小', type: 'range', min: 0.3, max: 2, step: 0.01 },
    { key: 'spread', label: '散布范围', type: 'range', min: 0.2, max: 1, step: 0.01 },
    { key: 'dust', label: '浮尘数', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.2 },
  init(c) {
    c.stars = spawn(c.fork('stars'), Math.round(c.p.count), (r) => ({
      x: r.range(-1, 1), y: r.range(-1, 1), ph: r.next(), size: r.range(0.09, 0.22), rot: r.pick([0, Math.PI / 4]),
      ph2: r.next(), drift: r.range(0.006, 0.03), tint: r.range(0, 1),
    }));
    c.dust = spawn(c.fork('dust'), Math.max(0, Math.round(c.p.dust)), (r) => ({
      y: r.range(-0.95, 0.95), ph: r.next(), cyc: r.int(1, 2), sz: r.range(0.008, 0.018),
      b: r.range(0.25, 0.7), wob: r.range(0.01, 0.04), wf: r.int(1, 2), wa: r.angle(), tw: r.int(1, 3),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame); // 每帧独立：星点/浮尘逐帧跳动
    const fl = 0.82 + 0.34 * fr.next();
    // 穿行浮尘：整数圈横向流动 + 周期闪烁
    for (const d of c.dust) {
      const u = (d.ph + t * d.cyc) % 1;
      const x = -0.98 + 1.96 * u;
      const y = d.y + Math.sin(TAU * (t * d.wf + d.ph) + d.wa) * d.wob;
      const env = Math.sin(Math.PI * u);
      const tw = 0.4 + 0.6 * Math.max(0, Math.sin(TAU * (t * d.tw + d.ph)));
      const a = env * env * d.b * tw * (0.5 + 0.7 * fr.next()) * fl;
      s.line(x - 0.04 * d.cyc, y, x, y, d.sz * 0.4, col, a * 0.5, true, 0.85);
      if (a > 0.18) s.glow(x, y, d.sz * 1.6, mix(col, core, 0.4), a * 0.4, 2);
    }
    for (const st of c.stars) {
      const age = (t + st.ph) % 1; // 每个循环闪一次
      const k = Math.pow(Math.sin(age * Math.PI), 1.15);
      // 周期漂移：让星点不是钉死在原地
      const dx = Math.cos(TAU * (t + st.ph2)) * st.drift;
      const dy = Math.sin(TAU * (t + st.ph2)) * st.drift * 0.7;
      const sz = st.size * k * p.magnitude * (0.85 + 0.3 * fr.next());
      if (sz < 0.008) continue;
      const x = st.x * p.spread + dx, y = st.y * p.spread + dy;
      const tw = fl * (0.85 + 0.15 * Math.sin(TAU * (t * 3 + st.ph2)));
      const cStar = mix(col, core, 0.25 + 0.35 * st.tint);
      if (p.style === 'star') {
        s.glow(x, y, sz * 1.1, cStar, k * 0.25 * tw, 2);
        s.glint(x, y, sz, cStar, k * tw, st.rot, 0.14);
        s.glint(x, y, sz * 0.5, core, k * tw, st.rot, 0.3);
        // 峰值时浮出 45° 副星芒 → 短暂八角细芒
        const cross = Math.pow(Math.max(0, Math.sin(age * Math.PI)), 4);
        s.glint(x, y, sz * 0.75, mix(col, core, 0.5), cross * 0.3 * tw, st.rot + Math.PI / 4, 0.08);
      } else if (p.style === 'cross') {
        s.glint(x, y, sz * 1.25, cStar, k * tw, st.rot, 0.05);
        s.glow(x, y, sz * 0.35, core, k * tw, 2);
      } else if (p.style === 'diamond') {
        s.eachIn(x, y, sz * 0.6, (u, v, px, py) => {
          const dd = Math.abs(u - x) + Math.abs(v - y);
          const e = 1 - dd / (sz * 0.6);
          if (e <= 0) return;
          s.addPx(px, py, col[0], col[1], col[2], k * tw);
          if (e > 0.5) s.addPx(px, py, core[0], core[1], core[2], k * 0.8 * tw);
        });
        s.glow(x, y, sz * 0.5, cStar, k * 0.18 * tw, 2);
      } else {
        s.glow(x, y, sz * 0.75, cStar, k * 0.9 * tw, 2);
        s.glow(x, y, sz * 0.3, core, k * tw, 2);
        s.glint(x, y, sz * 0.5, core, k * 0.25 * tw, st.rot, 0.1);
      }
    }
  },
});

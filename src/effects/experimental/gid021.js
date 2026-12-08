import { defineEffect, TAU, clamp, smoothstep, mix, spawn, energyRamp } from '../../core/index.js';

// GID-021 引力奇点：黑洞 —— 光子环 + 差速吸积盘 + 内旋坠落流 + 极向喷流
// 所有旋转 / 闪烁都取整圈数或整数频率，保证循环无缝。

const BAND_R = [0.3, 0.46, 0.62, 0.78]; // 吸积盘四条差速带半径
const BAND_W = [3, 2, 2, 1]; // 各带每循环整圈数（差速旋转）

export default defineEffect({
  id: 'exp.021',
  name: 'GID-021 引力奇点',
  category: 'experimental',
  desc: '黑洞：光子环、差速吸积盘、内旋坠落流与极向喷流，持续流转，可循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#ff9a3c', hot: '#ffe9b0', jet: '#7fd0ff', streams: 5, stars: 0.7, tilt: 0.4, warp: false },
  schema: [
    { key: 'color', label: '吸积盘主色', type: 'color' },
    { key: 'hot', label: '内缘炽热色', type: 'color' },
    { key: 'jet', label: '喷流/光子环色', type: 'color' },
    { key: 'streams', label: '坠落流数', type: 'int', min: 0, max: 8, step: 1 },
    { key: 'stars', label: '背景星量', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'tilt', label: '盘面倾角', type: 'range', min: 0.25, max: 0.7, step: 0.01 },
    { key: 'warp', label: '高速旋转', type: 'bool' },
  ],
  post: { levels: 9, dither: 0.65, bloom: 0.28 },
  init(c) {
    const warp = c.p.warp ? 2 : 1;
    c.dust = spawn(c.fork('disk'), 88, (r) => {
      const band = Math.min(3, Math.floor(r.next() * 4));
      return {
        r: BAND_R[band] * r.range(0.9, 1.1),
        a: r.angle(),
        w: BAND_W[band] * warp,
        size: r.range(0.012, 0.03),
        b: r.range(0.5, 1),
        f: r.int(1, 3),
        ph: r.range(0, 1),
      };
    });
    c.streams = spawn(c.fork('streams'), Math.max(0, Math.round(c.p.streams)), (r) => ({
      a0: r.angle(),
      ph: r.range(0, 1),
      n: 3 + r.int(0, 2),
    }));
    c.stars = spawn(c.fork('stars'), 44, (r) => {
      const a = r.angle(), rad = r.range(0.3, 0.86);
      return { x: Math.cos(a) * rad, y: Math.sin(a) * rad, s: r.range(0.015, 0.035), f: r.int(1, 3), ph: r.range(0, 1), b: r.range(0.25, 0.6) };
    });
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), hot = c.color('hot'), jet = c.color('jet');
    const T = p.tilt, warp = p.warp ? 2 : 1;

    // 背景星（缓慢闪烁）
    const nStars = Math.round(c.stars.length * clamp(p.stars));
    for (let i = 0; i < nStars; i++) {
      const st = c.stars[i];
      const tw = 0.5 + 0.5 * Math.sin(TAU * (st.f * t + st.ph));
      s.glint(st.x, st.y, st.s, jet, st.b * tw);
    }

    // 极向相对论喷流（先画，基部随后被视界遮挡）
    const jp = 0.55 + 0.45 * Math.sin(TAU * 2 * t);
    for (const dir of [-1, 1]) {
      s.line(0, dir * 0.1, 0, dir * 0.9, 0.028, jet, 0.22 * jp, true, 0.85);
      s.line(0, dir * 0.1, 0, dir * 0.9, 0.01, hot, 0.35 * jp, true, 0.9);
      s.glow(0, dir * 0.42, 0.1, jet, 0.07 * jp, 1.5);
      for (let k = 0; k < 3; k++) {
        const u = (k / 3 + t) % 1;
        s.glow(0, dir * (0.16 + 0.72 * u), 0.04 * (1 - u * 0.6), jet, Math.sin(Math.PI * u) * 0.35 * jp, 2);
      }
    }

    // 吸积盘连续气体场：椭圆坐标 + 分带差速（整圈数旋转 → 无缝）
    s.each((x, y, px, py) => {
      const ey = y / T;
      const d = Math.hypot(x, ey);
      if (d < 0.16 || d > 0.92) return;
      const a = Math.atan2(ey, x);
      const w = (d < 0.4 ? 3 : d < 0.62 ? 2 : 1) * warp;
      const streak = 0.5 + 0.5 * Math.sin(a * 11 - TAU * w * t + d * 14);
      const env = smoothstep(0.18, 0.3, d) * (1 - smoothstep(0.7, 0.88, d));
      const dop = 0.6 + 0.4 * Math.cos(a + Math.PI / 2); // 多普勒增亮（接近侧更亮）
      const rim = Math.exp(-Math.pow((d - 0.2) / 0.035, 2)) * 0.85;
      const v = (env * Math.pow(streak, 4.2) * dop + rim) * 0.9;
      if (v > 0.01) s.heatPx(px, py, v);
    });
    s.emit(energyRamp(col, hot), true, 0.62);

    // 吸积盘尘粒：切向短线 + 多普勒增亮 + 闪烁
    for (const d of c.dust) {
      const a = d.a + t * TAU * d.w;
      const x = Math.cos(a) * d.r, y = Math.sin(a) * d.r * T;
      const dop = 0.6 + 0.55 * Math.cos(a + Math.PI / 2);
      const tw = 0.7 + 0.3 * Math.sin(TAU * (d.f * t + d.ph));
      const len = 0.025 + 0.045 * (d.w / (3 * warp));
      const tx = -Math.sin(a), ty = Math.cos(a) * T;
      const tl = Math.hypot(tx, ty) || 1;
      const c2 = mix(col, hot, Math.max(0, 1 - d.r / 0.6));
      s.line(x, y, x - (tx / tl) * len, y - (ty / tl) * len, d.size, c2, d.b * dop * tw, true, 0.4);
    }

    // 内旋坠落流：螺旋坠入视界，两圈 / 循环
    for (const st of c.streams) {
      for (let k = 0; k < st.n; k++) {
        const u = (st.ph + k / st.n + t * 2) % 1;
        const r = 0.8 * Math.pow(1 - u, 1.4) + 0.13;
        const a = st.a0 + u * TAU * 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r * T;
        const al = Math.sin(Math.PI * u);
        const c2 = mix(hot, jet, u);
        const vx = -Math.sin(a) * 2 - Math.cos(a) * 1.1;
        const vy = (Math.cos(a) * 2 - Math.sin(a) * 1.1) * T;
        const vl = Math.hypot(vx, vy) || 1;
        s.line(x, y, x - (vx / vl) * 0.07, y - (vy / vl) * 0.07, 0.018, c2, al * 0.8, true, 0.6);
        s.glow(x, y, 0.03, c2, al * 0.5, 2);
      }
    }

    // 事件视界（黑芯）+ 外围引力光晕
    s.glow(0, 0, 0.2, jet, 0.3, 3);
    s.disc(0, 0, 0.115, '#000000', 1, 0.3, false);

    // 引力透镜弧：盘光被弯折到视界上 / 下方（静态 → 无缝）
    const lens = mix(col, hot, 0.45);
    s.arc(0, 0, 0.158, 0.024, -Math.PI + 0.4, -0.4, lens, 0.75, 0.5);
    s.arc(0, 0, 0.158, 0.024, 0.4, Math.PI - 0.4, lens, 0.55, 0.5);

    // 光子环 + 旋转透镜弧
    s.ring(0, 0, 0.145, 0.02, hot, 0.7 + 0.3 * Math.sin(TAU * 3 * t), 0.5);
    const rot = t * TAU;
    s.arc(0, 0, 0.175, 0.012, rot, rot + 2.3, jet, 0.5, 0.6);
    s.arc(0, 0, 0.175, 0.012, rot + Math.PI, rot + Math.PI + 2.3, jet, 0.5, 0.6);
    s.glint(0, 0, 0.06, hot, 0.8, rot * 0.5);
  },
});

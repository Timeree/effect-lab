import { defineEffect, TAU, clamp, smoothstep, mix, spawn, energyRamp } from '../../core/index.js';

// GID-021 引力奇点：黑洞 —— 光子环 + 差速吸积盘 + 内旋坠落流 + 极向喷流
// 在原有骨架上叠加：逐帧等离子闪烁、噪声湍流扭曲、反向内旋薄层、
// 被吸入的碎屑 / 喷流余烬粒子与核心周围的扭曲光弧。
// 所有旋转 / 闪烁都取整圈数或整数频率，噪声沿时间平移整数周期 → 循环无缝。

const BAND_R = [0.3, 0.46, 0.62, 0.78]; // 吸积盘四条差速带半径
const BAND_W = [3, 2, 2, 1]; // 各带每循环整圈数（差速旋转）

export default defineEffect({
  id: 'misc.singularity',
  name: '引力奇点',
  category: 'misc',
  desc: '黑洞：光子环、差速吸积盘、内旋坠落流与极向喷流，叠加等离子闪烁与湍流翻涌，可循环',
  loop: true,
  fps: 14,
  frames: 16,
  params: { color: '#ff9a3c', hot: '#ffe9b0', jet: '#7fd0ff', streams: 5, stars: 0.7, tilt: 0.4, warp: false, turb: 0.6, flicker: 0.55, debris: 0.7 },
  schema: [
    { key: 'color', label: '吸积盘主色', type: 'color' },
    { key: 'hot', label: '内缘炽热色', type: 'color' },
    { key: 'jet', label: '喷流/光子环色', type: 'color' },
    { key: 'streams', label: '坠落流数', type: 'int', min: 0, max: 8, step: 1 },
    { key: 'stars', label: '背景星量', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'tilt', label: '盘面倾角', type: 'range', min: 0.25, max: 0.7, step: 0.01 },
    { key: 'warp', label: '高速旋转', type: 'bool' },
    { key: 'turb', label: '湍流扭曲', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'flicker', label: '等离子闪烁', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'debris', label: '碎屑粒子', type: 'range', min: 0, max: 1, step: 0.01 },
  ],
  post: { levels: 9, dither: 0.65, bloom: 0.28 },
  init(c) {
    const warp = c.p.warp ? 2 : 1;
    c.dust = spawn(c.fork('disk'), 96, (r) => {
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
    // 被吸向视界的炽热碎屑：从外盘螺旋坠入
    c.motes = spawn(c.fork('motes'), 48, (r) => ({
      a0: r.angle(),
      ph: r.range(0, 1),
      rs: r.range(0.45, 0.94),
      n: 2 + r.int(0, 2),
      spin: r.sign(),
      f: r.int(3, 6),
      sz: r.range(0.008, 0.02),
      b: r.range(0.35, 0.9),
    }));
    // 极向喷流中逃逸的余烬
    c.jetMotes = spawn(c.fork('jetmotes'), 28, (r) => ({
      ph: r.range(0, 1),
      dir: r.sign(),
      off: r.range(-0.05, 0.05),
      sz: r.range(0.02, 0.05),
      b: r.range(0.3, 0.9),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), hot = c.color('hot'), jet = c.color('jet');
    const T = p.tilt, warpSpeed = p.warp ? 2 : 1;
    const turb = clamp(p.turb), flick = clamp(p.flicker), debris = clamp(p.debris);
    const breath = 1 + 0.03 * Math.sin(TAU * 2 * t); // 整体尺度呼吸（整圈 → 无缝）
    const P = 6; // 湍流时间周期

    // 逐帧独立随机：等离子闪烁 / 火花（帧间跳变，循环回到同一帧时完全复现）
    const fr = c.rngAt(c.frame * 101 + 7);
    const sparkR = c.rngAt(c.frame * 211 + 13);
    const flickA = 1 - flick * 0.5 + flick * fr.next();
    const flickB = 0.55 + 0.95 * fr.next();
    const bandFlick = [
      0.65 + 0.7 * fr.next(),
      0.65 + 0.7 * fr.next(),
      0.65 + 0.7 * fr.next(),
      0.55 + 0.8 * fr.next(),
      0.6 + 0.8 * fr.next(),
    ];

    // 背景星（缓慢闪烁 + 逐帧明灭）
    const nStars = Math.round(c.stars.length * clamp(p.stars));
    const sf = c.rngAt(c.frame * 29 + 3);
    for (let i = 0; i < nStars; i++) {
      const st = c.stars[i];
      const tw = 0.5 + 0.5 * Math.sin(TAU * (st.f * t + st.ph));
      s.glint(st.x, st.y, st.s, jet, st.b * tw * (0.7 + 0.6 * sf.next()));
    }

    // 极向相对论喷流（先画，基部随后被视界遮挡）
    const jp = (0.55 + 0.45 * Math.sin(TAU * 2 * t)) * flickA;
    for (const dir of [-1, 1]) {
      s.line(0, dir * 0.1, 0, dir * 0.9 * breath, 0.028, jet, 0.22 * jp, true, 0.85);
      s.line(0, dir * 0.1, 0, dir * 0.9 * breath, 0.01, hot, 0.34 * jp, true, 0.9);
      s.glow(0, dir * 0.42, 0.1, jet, 0.07 * jp, 1.5);
      for (let k = 0; k < 3; k++) {
        const u = (k / 3 + t) % 1;
        s.glow(0, dir * (0.16 + 0.72 * u) * breath, 0.04 * (1 - u * 0.6), jet, Math.sin(Math.PI * u) * 0.35 * jp, 2);
      }
    }
    // 喷流余烬：沿轴向向外逃逸
    const nJet = Math.round(c.jetMotes.length * debris);
    for (let i = 0; i < nJet; i++) {
      const jm = c.jetMotes[i];
      const u = (jm.ph + t * 3) % 1; // 整 3 次循环
      const y = jm.dir * (0.14 + 0.78 * u) * breath;
      const x = jm.off * (0.3 + u) + Math.sin(u * TAU * 2 + jm.ph * TAU) * 0.015 * (0.4 + u);
      const al = Math.sin(Math.PI * u) * jm.b * flickB * 0.6;
      s.line(x, y, x, y - jm.dir * 0.05 * (0.5 + u), jm.sz * 0.7, mix(jet, hot, 0.35), al * 0.55, true, 0.7);
      s.glow(x, y, jm.sz * 1.6, jet, al * 0.5, 2);
    }

    // 吸积盘连续气体场：椭圆坐标 + 分带差速 + 噪声域扭曲 + 反向内旋层
    s.each((x, y, px, py) => {
      const bx = x / breath, by = y / (T * breath);
      const d = Math.hypot(bx, by);
      if (d < 0.15 || d > 0.95) return;
      const a = Math.atan2(by, bx);
      // 可平铺噪声：随 t 平移整数周期，首尾无缝
      const n1 = noise.pfbm2(bx * 2.4 + 11, by * 2.4 + 4 - t * P, P, 3);
      const n2 = noise.pfbm2(bx * 6.1 + 3, by * 6.1 + 9 - t * (P * 2), P * 2, 2);
      const warp = ((n1 - 0.5) * 1.15 + (n2 - 0.5) * 0.45) * turb;
      const dw = d + warp * 0.055; // 径向翻涌
      const aw = a + warp * 0.9; // 角向扭动
      if (dw < 0.14 || dw > 0.96) return;

      const w = (dw < 0.4 ? 3 : dw < 0.62 ? 2 : 1) * warpSpeed;
      const band = dw < 0.31 ? 4 : dw < 0.46 ? 0 : dw < 0.62 ? 1 : 2;
      const streak = 0.5 + 0.5 * Math.sin(aw * 11 - TAU * w * t + dw * 14 + warp * 7);
      const env = smoothstep(0.17, 0.3, dw) * (1 - smoothstep(0.7, 0.9, dw));
      const dop = 0.6 + 0.4 * Math.cos(a + Math.PI / 2);
      const rimR = 0.2 + (n1 - 0.5) * 0.028 * turb;
      const rim = Math.exp(-Math.pow((dw - rimR) / 0.034, 2)) * 0.85;
      let v = (env * Math.pow(streak, 4.2) * dop * bandFlick[band] + rim * flickB * 1.05) * 0.9;

      // 反向内旋薄层：更靠内、反转，带独立的逐帧闪烁
      if (dw < 0.37) {
        const ie = smoothstep(0.145, 0.18, dw) * (1 - smoothstep(0.27, 0.36, dw));
        const is = 0.5 + 0.5 * Math.sin(aw * 7 + TAU * 2 * t - dw * 20 + warp * 12);
        v += ie * Math.pow(is, 3) * 0.72 * bandFlick[3] * (0.5 + 0.7 * n2);
      }
      if (v > 0.01) s.heatPx(px, py, v);
    });
    s.emit(energyRamp(col, hot), true, 0.62);

    // 吸积盘尘粒：切向短线 + 多普勒增亮 + 逐帧闪烁 + 湍流偏移
    const dr = c.rngAt(c.frame * 137 + 17);
    for (const d of c.dust) {
      const n = noise.pfbm2(d.r * 4.5 + d.ph * 5, -t * P, P, 2);
      const a = d.a + t * TAU * d.w + (n - 0.5) * 0.4 * turb;
      const rad = d.r * (1 + (n - 0.5) * 0.05 * turb) * breath;
      const x = Math.cos(a) * rad, y = Math.sin(a) * rad * T;
      const dop = 0.6 + 0.55 * Math.cos(a + Math.PI / 2);
      const tw = 0.7 + 0.3 * Math.sin(TAU * (d.f * t + d.ph));
      const jf = 0.55 + 0.9 * dr.next();
      const c2 = mix(col, hot, Math.max(0, 1 - d.r / 0.6));
      if (d.b > 0.86 && jf > 1.02) s.glint(x, y, 0.028, hot, (dop - 0.5) * 0.7 * jf, a);
      const len = (0.025 + 0.045 * (d.w / (3 * warpSpeed))) * (0.7 + 0.6 * jf);
      const tx = -Math.sin(a), ty = Math.cos(a) * T;
      const tl = Math.hypot(tx, ty) || 1;
      s.line(x, y, x - (tx / tl) * len, y - (ty / tl) * len, d.size, c2, clamp(d.b * dop * tw * jf), true, 0.4);
    }

    // 被吸入的炽热碎屑：螺旋坠向视界，两端淡入淡出
    const nMo = Math.round(c.motes.length * debris);
    const mr = c.rngAt(c.frame * 191 + 11);
    for (let i = 0; i < nMo; i++) {
      const m = c.motes[i];
      const u = (m.ph + t * 2) % 1; // 整 2 次循环
      const r = 0.16 + (m.rs - 0.16) * Math.pow(1 - u, 1.6);
      const a = m.a0 + m.spin * u * TAU * m.n + Math.sin(u * TAU * 2 + m.ph * TAU) * 0.16;
      const x = Math.cos(a) * r * breath, y = Math.sin(a) * r * T * breath;
      const u2 = Math.max(0, u - 0.035);
      const r2 = 0.16 + (m.rs - 0.16) * Math.pow(1 - u2, 1.6);
      const a2 = m.a0 + m.spin * u2 * TAU * m.n + Math.sin(u2 * TAU * 2 + m.ph * TAU) * 0.16;
      const al = Math.sin(Math.PI * u) * m.b * (0.6 + 0.6 * mr.next());
      const c2 = mix(hot, jet, u);
      s.line(x, y, Math.cos(a2) * r2 * breath, Math.sin(a2) * r2 * T * breath, m.sz * 0.8, c2, al * 0.8, true, 0.6);
      s.glow(x, y, 0.028, c2, al * 0.5, 2);
    }

    // 内旋坠落流：螺旋坠入视界，两圈 / 循环
    const sr = c.rngAt(c.frame * 73 + 5);
    for (const st of c.streams) {
      for (let k = 0; k < st.n; k++) {
        const u = (st.ph + k / st.n + t * 2) % 1;
        const r = (0.8 * Math.pow(1 - u, 1.4) + 0.13) * breath;
        const a = st.a0 + u * TAU * 2;
        const x = Math.cos(a) * r, y = Math.sin(a) * r * T;
        const al = Math.sin(Math.PI * u) * (0.7 + 0.5 * sr.next());
        const c2 = mix(hot, jet, u);
        const vx = -Math.sin(a) * 2 - Math.cos(a) * 1.1;
        const vy = (Math.cos(a) * 2 - Math.sin(a) * 1.1) * T;
        const vl = Math.hypot(vx, vy) || 1;
        s.line(x, y, x - (vx / vl) * 0.07, y - (vy / vl) * 0.07, 0.018, c2, al * 0.8, true, 0.6);
        s.glow(x, y, 0.03, c2, al * 0.5, 2);
      }
    }

    // 事件视界（黑芯）+ 外围引力光晕
    s.glow(0, 0, 0.2 * breath, jet, 0.28 * flickA, 3);
    s.disc(0, 0, 0.112 * breath, '#000000', 1, 0.3, false);

    // 核心周围的扭曲光环：分段弧 + 噪声/逐帧抖动 → 不再是正圆
    for (let k = 0; k < 3; k++) {
      const segs = 18, dir = k % 2 ? -1 : 1;
      const rr0 = 0.152 + k * 0.018;
      for (let j = 0; j < segs; j++) {
        const a0 = (j / segs) * TAU + dir * t * TAU;
        const wob = 0.006 * Math.sin(j * 1.9 + t * TAU * 2 + k * 2.1) + (sparkR.next() - 0.5) * 0.005 * flick;
        s.arc(0, 0, rr0 * breath + wob, 0.011, a0, a0 + (TAU / segs) * 1.15, k === 1 ? hot : jet, (0.2 + 0.16 * flickA) * (k === 1 ? 1.1 : 0.8), 0.6);
      }
    }

    // 引力透镜弧：盘光被弯折到视界上 / 下方
    const lens = mix(col, hot, 0.45);
    s.arc(0, 0, 0.158 * breath, 0.024, -Math.PI + 0.4, -0.4, lens, 0.72, 0.5);
    s.arc(0, 0, 0.158 * breath, 0.024, 0.4, Math.PI - 0.4, lens, 0.52, 0.5);

    // 光子环 + 旋转透镜弧
    s.ring(0, 0, 0.145 * breath, 0.02, hot, (0.62 + 0.26 * Math.sin(TAU * 3 * t)) * (0.7 + 0.5 * flickA), 0.5);
    const rot = t * TAU;
    s.arc(0, 0, 0.175 * breath, 0.012, rot, rot + 2.3, jet, 0.45 * flickB, 0.6);
    s.arc(0, 0, 0.175 * breath, 0.012, rot + Math.PI, rot + Math.PI + 2.3, jet, 0.45 * flickB, 0.6);
    s.glint(0, 0, 0.06 * breath, hot, 0.7 * flickA, rot * 0.5);

    // 每帧随机出现的等离子火花，沿内盘边缘跳动
    const nSp = Math.round(1 + 4 * flick);
    for (let k = 0; k < nSp; k++) {
      const a = sparkR.angle();
      const rr = (0.2 + sparkR.range(-0.08, 0.14)) * breath;
      s.glint(Math.cos(a) * rr, Math.sin(a) * rr * T, sparkR.range(0.02, 0.05), hot, sparkR.range(0.15, 0.5) * flick, a);
    }
  },
});

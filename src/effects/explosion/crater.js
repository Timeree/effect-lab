import { defineEffect, TAU, clamp, smoothstep, pulse, mix, scale, boltPath, spawn, eachParticle } from '../../core/index.js';
import { fireRamp } from './_fireball.js';

// 熔融弹坑：焦土与坑沿、放射裂纹、坑底熔融逐渐冷却，残烟升起，
// 熔面逐帧闪烁的热光、从裂缝与坑底升起的余烬以及被热浪卷起的尘烟
export default defineEffect({
  id: 'explosion.crater',
  name: '熔融弹坑',
  category: 'explosion',
  desc: '爆炸后的弹坑：熔融坑底与放射裂纹逐渐冷却变暗，余烬升起、残烟缓缓飘散',
  fps: 10,
  frames: 24,
  params: { color: '#ff7a2a', core: '#fff0b0', rock: '#2a221e', rim: '#4a3c34', smoke: '#6a625a', radius: 0.62, cracks: 8, heat: 1, smokeAmount: 0.6, embers: 12, style: 'molten' },
  schema: [
    { key: 'color', label: '熔融色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'rock', label: '焦土色', type: 'color' },
    { key: 'rim', label: '坑沿色', type: 'color' },
    { key: 'smoke', label: '残烟色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['molten', '熔融坑'], ['scorch', '仅焦痕']] },
    { key: 'radius', label: '大小', type: 'range', min: 0.3, max: 0.7, step: 0.01 },
    { key: 'cracks', label: '裂纹数', type: 'range', min: 0, max: 16, step: 1 },
    { key: 'heat', label: '余热', type: 'range', min: 0, max: 1.5, step: 0.01 },
    { key: 'smokeAmount', label: '残烟量', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'embers', label: '余烬数', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.2 },
  init(c) {
    const n = Math.round(c.p.cracks), r = c.fork('cracks'), R = c.p.radius;
    c.cracks = [];
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + r.range(-0.3, 0.3), len = R * r.range(0.8, 1.2);
      c.cracks.push(boltPath(r, Math.cos(a) * R * 0.3, Math.sin(a) * R * 0.3, Math.cos(a) * len, Math.sin(a) * len, 0.22, 3));
    }
    c.wisps = spawn(c.fork('wisps'), 6, (r) => ({ x: r.range(-0.4, 0.4), y: r.range(-0.25, 0.3), w: r.range(0.12, 0.2), seed: r.next() * 9, delay: r.range(0, 0.4) }));
    // 从坑底与裂缝升起的余烬
    c.embers = spawn(c.fork('embers'), Math.max(0, Math.round(c.p.embers)), (r) => {
      const a = r.angle(), d = r.range(0.05, 0.5) * R;
      return {
        x: Math.cos(a) * d, y: Math.sin(a) * d, vx: r.range(-0.12, 0.12), vy: -r.range(0.25, 0.7),
        drag: 0.9, delay: r.range(0, 0.55), life: r.range(0.35, 0.7),
        tw: r.range(6, 14), ph: r.range(0, TAU), w: r.range(0.014, 0.03),
      };
    });
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), rock = c.color('rock'), rim = c.color('rim'), smokeCol = c.color('smoke');
    const R = p.radius;
    const heat = p.style === 'scorch' ? 0 : p.heat * (1 - 0.85 * smoothstep(0.1, 1, t));
    const fr = c.rngAt(c.frame);
    // 焦土外圈 → 坑沿亮面 → 坑内暗面
    s.puff(0, 0, R * 1.3, scale(rock, 0.8), 0.7, 0.35, 1.7, 0.3);
    s.puff(0, 0, R * 1.02, rim, 0.9, 0.25, 4.2, 0.15);
    s.puff(0, -R * 0.04, R * 0.9, rock, 1, 0.2, 6.1, 0.12);
    // 放射裂纹：暗色打底 + 余热辉光；裂缝随机明灭
    for (const pts of c.cracks) {
      for (let i = 1; i < pts.length; i++) {
        const a = pts[i - 1], b = pts[i], w = 0.07 * (1 - i / pts.length) + 0.03;
        s.line(a[0], a[1], b[0], b[1], w, scale(rock, 0.6), 0.9, false, 0, 0);
        if (heat > 0.02) {
          const chat = 0.8 + 0.2 * Math.sin(t * 26 + i * 1.9 + fr.next());
          s.line(a[0], a[1], b[0], b[1], w * 0.5, mix(col, core, heat * 0.7), heat * chat, true, 0, 0);
        }
      }
    }
    // 坑底熔融：噪声热场 + 高频闪烁的熔面
    if (heat > 0.02) {
      const F = s.field();
      s.each((x, y, px, py) => {
        const d = Math.hypot(x, y) / (R * 0.78);
        if (d >= 1) return;
        const n = noise.fbm2(x * 5 + 3, y * 5 + 8 - t * 0.4, 3);
        const shimmer = 0.88 + 0.12 * Math.sin(t * 22 + x * 9 + y * 7);
        F[py * s.w + px] = Math.max(0, (1 - d) * (0.55 + 0.95 * n) * heat * 1.3 * shimmer - 0.08);
      });
      s.emit(fireRamp(col, core));
      // 熔面鼓泡的亮点
      if (t < 0.75) {
        for (let i = 0; i < 3; i++) {
          const a = fr.range(0, TAU), d = R * fr.range(0.05, 0.6);
          const ba = heat * (0.4 + 0.6 * fr.next()) * (1 - t);
          if (ba > 0.05) s.glow(Math.cos(a) * d, Math.sin(a) * d, 0.04, core, ba, 2);
        }
      }
    }
    // 残烟：被热力托起并缓慢盘旋
    if (p.smokeAmount > 0) {
      for (const w of c.wisps) {
        const u = clamp((t - w.delay) / 0.6);
        if (u <= 0 || u >= 1) continue;
        const a = Math.sin(Math.PI * u) * p.smokeAmount * 0.6;
        const sway = (noise.n2(w.seed, t * 2.6) - 0.5) * 0.12 * u;
        s.puff(w.x * R + sway, w.y * R - u * 0.55, w.w * (0.6 + 0.8 * u), scale(smokeCol, 0.85), a, 0.3, w.seed, 0.25);
        s.puff(w.x * R - w.w * 0.12 + sway, w.y * R - u * 0.55 - w.w * 0.15, w.w * 0.6 * (0.6 + 0.8 * u), scale(smokeCol, 1.15), a * 0.8, 0.3, w.seed + 3, 0.25);
      }
      // 贴地扩散的薄烟
      const glowA = p.smokeAmount * smoothstep(0.2, 0.5, t) * (1 - smoothstep(0.7, 1, t));
      if (glowA > 0.01) {
        for (let i = 0; i < 3; i++) {
          const a = (i / 3) * TAU + t * 0.8;
          s.puff(Math.cos(a) * R * (0.7 + 0.25 * t), Math.sin(a) * R * (0.7 + 0.25 * t), R * 0.28, scale(smokeCol, 0.7), glowA * 0.14, 0.4, i * 4 + 2, 0.3);
        }
      }
    }
    // 余烬：垂直上浮 + 抖动的细弱拖尾，热尽后熄灭
    if (heat > 0.02) {
      eachParticle(c.embers, t, (em, st) => {
        const life = 1 - st.age;
        const tw = 0.4 + 0.6 * Math.sin(st.age * em.tw + em.ph);
        const a = Math.max(0, life) * tw * Math.min(1, heat * 1.2) * 0.9;
        if (a <= 0.01) return;
        const wob = Math.sin(st.age * 9 + em.ph) * 0.02;
        s.line(st.x + wob, st.y, st.x + wob - em.vx * 0.02, st.y - em.vy * 0.02, em.w, mix(col, core, 0.5), a, true, 0.85);
        if (tw > 0.66) s.glint(st.x + wob, st.y, em.w * 1.8, core, a * 0.9, st.age * 5);
      });
    }
  },
});

import { defineEffect, TAU, clamp, smoothstep, fract, ease, spawn, mix, scale } from '../../core/index.js';

// GID-055 落石岩崩：石块从画面上方坠落、砸在岩坡上碎裂扬尘，循环不断
export default defineEffect({
  id: 'exp.055',
  name: 'GID-055 落石岩崩',
  category: 'experimental',
  desc: '岩坡上方不断有碎石坠落，砸地时扬起的尘土与滚动的小石块构成持续的岩崩',
  loop: true,
  fps: 15,
  frames: 18,
  params: { rock: '#66594e', light: '#9b8b75', dust: '#ae9b84', rocks: 12, radius: 0.75 },
  schema: [
    { key: 'rock', label: '岩石色', type: 'color' },
    { key: 'light', label: '岩面高光', type: 'color' },
    { key: 'dust', label: '尘土色', type: 'color' },
    { key: 'rocks', label: '落石数', type: 'int', min: 6, max: 18, step: 1 },
    { key: 'radius', label: '落点范围', type: 'range', min: 0.45, max: 0.95, step: 0.01 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.12 },
  init(c) {
    const r = c.fork('stones');
    const n = clamp(Math.round(c.p.rocks), 4, 20);
    const R = clamp(c.p.radius, 0.35, 1);
    c.stones = spawn(r, n, (rg) => ({
      phase: rg.range(0, 1),
      x: rg.range(-1, 1) * R * 0.78,
      from: -1.02 - rg.range(0, 0.18),
      land: rg.range(0.44, 0.72),
      size: rg.range(0.048, 0.095),
      spin: rg.range(-2.2, 2.2),
      shape: rg.range(0, TAU),
      drift: rg.range(-0.08, 0.08),
    }));
    c.motes = spawn(c.fork('motes'), 14, (rg) => ({
      phase: rg.range(0, 1),
      x: rg.range(-0.95, 0.95),
      y: rg.range(-0.9, 0.25),
      size: rg.range(0.006, 0.013),
      drift: rg.range(-0.04, 0.04),
    }));
    c.boulders = spawn(c.fork('boulders'), 6, (rg) => ({
      x: rg.range(-0.85, 0.85),
      y: rg.range(0.8, 0.93),
      size: rg.range(0.07, 0.15),
      shape: rg.range(0, TAU),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const rock = c.color('rock'), light = c.color('light'), dust = c.color('dust');
    const R = clamp(p.radius, 0.35, 1);

    // 静态岩坡：锯齿状坡顶 + 顶部受光 + 深部沟壑
    s.each((x, y, px, py) => {
      const ridge = 0.77 + 0.05 * noise.fbm2(x * 2.8 + 5, 0.3, 2) + 0.018 * Math.sin(x * 11 + 1.3);
      if (y < ridge) return;
      const depth = clamp((y - ridge) / 0.24);
      const crev = noise.fbm2(x * 7 + 11, y * 6 + 3, 2);
      const cc = mix(scale(rock, 0.38), rock, 0.22 + 0.75 * depth);
      const shade = mix(cc, scale(rock, 0.25), Math.max(0, crev - 0.5) * 0.7);
      s.overPx(px, py, shade[0], shade[1], shade[2], 0.94);
      if (y - ridge < 0.026) {
        const hl = mix(rock, light, 0.6);
        s.overPx(px, py, hl[0], hl[1], hl[2], 0.6 * (1 - (y - ridge) / 0.026));
      }
    });

    // 坡面上几块静止的大石，增加岩坡的层次
    for (const b of c.boulders) {
      s.eachIn(b.x, b.y, b.size * 1.45, (xp, yp, px, py) => {
        const lx = xp - b.x, ly = yp - b.y;
        const d = Math.hypot(lx, ly);
        if (d > b.size * 1.4) return;
        const aa = Math.atan2(ly, lx);
        const rr = b.size * (1 + 0.22 * Math.sin(3 * aa + b.shape) + 0.12 * Math.sin(5 * aa + b.shape * 1.7));
        if (d > rr) return;
        let cc = mix(scale(rock, 0.5), light, clamp(0.35 - (lx + ly) / (b.size * 2.8)) * 0.45);
        if (d > rr * 0.76) cc = mix(cc, scale(rock, 0.3), 0.5);
        s.overPx(px, py, cc[0], cc[1], cc[2], 0.95);
      });
    }

    // 高处缓慢飘落的岩屑
    for (const m of c.motes) {
      const ph = fract(t + m.phase);
      const a = Math.sin(Math.PI * ph) * 0.22;
      if (a <= 0.01) continue;
      const y = -1.02 + 1.2 * ph;
      const x = m.x + m.drift * ph;
      s.rect(x, y, m.size, m.size * 1.4, mix(dust, rock, 0.5), a);
    }

    // 落石与砸地扬尘
    for (const st of c.stones) {
      const ph = fract(t + st.phase);
      const land = st.land;
      const u = clamp(ph / 0.72);
      const y = st.from + (land - st.from) * u * u;
      const x = st.x + st.drift * u * u;
      const xLand = st.x + st.drift;
      const fade = smoothstep(0, 0.055, ph) * (1 - smoothstep(0.82, 0.96, ph));

      // 砸地尘土：每次落地后的一小段时间里扩散、淡出
      const dp = fract(ph - 0.7);
      if (dp < 0.42) {
        const g = ease.outCubic(clamp(dp / 0.42));
        const da = Math.pow(1 - dp / 0.42, 1.35) * 0.62;
        if (da > 0.008) {
          const off = 0.05 * Math.cos(st.shape);
          s.puff(xLand + off, land + 0.015, st.size * (1.1 + 2.9 * g), dust, da * 0.82, 0.55, st.shape, 0.5);
          s.puff(xLand - off * 0.8, land + 0.005, st.size * (0.9 + 2.0 * g), mix(dust, rock, 0.28), da * 0.55, 0.6, st.shape + 7, 0.5);
        }
        if (dp < 0.12) s.glow(xLand, land, 0.15, dust, (1 - dp / 0.12) * 0.18, 1.8);
      }

      if (fade <= 0.01) continue;

      // 下坠拖影
      const u2 = clamp(Math.max(0, ph - 0.035) / 0.72);
      const x2 = st.x + st.drift * u2 * u2;
      const y2 = st.from + (land - st.from) * u2 * u2;
      if (u > 0.03) s.line(x, y, x2, y2, st.size * 0.65, dust, fade * 0.22, false, 0.9, 0.6);

      // 不规则石块：边缘用多瓣半径，左上受光、右下压暗
      const rot = st.spin * ph;
      s.eachIn(x, y, st.size * 1.45, (xp, yp, px, py) => {
        const lx = xp - x, ly = yp - y;
        const d = Math.hypot(lx, ly);
        if (d > st.size * 1.32) return;
        const aa = Math.atan2(ly, lx) + rot;
        const rr = st.size * (1 + 0.2 * Math.sin(3 * aa + st.shape) + 0.1 * Math.sin(5 * aa + st.shape * 1.7));
        if (d > rr) return;
        let cc = mix(rock, light, clamp(0.45 - (lx + ly) / (st.size * 2.6)) * 0.5);
        if (d > rr * 0.78) cc = mix(cc, scale(rock, 0.42), 0.55);
        s.overPx(px, py, cc[0], cc[1], cc[2], fade);
      });
    }

    // 坡脚散落的细碎石子，随循环轻微滚动
    for (let k = 0; k < 7; k++) {
      const ang = (k / 7) * Math.PI + 0.3;
      const ph = fract(t + k / 7);
      const x = Math.cos(ang) * R * (0.45 + 0.35 * ph);
      const y = 0.8 + 0.035 * Math.sin(ph * Math.PI);
      s.rect(x, y, 0.028, 0.022, mix(rock, light, 0.25), 0.7);
    }
  },
});

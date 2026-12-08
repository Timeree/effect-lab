import { defineEffect, TAU, clamp, smoothstep, fract, spawn, mix, scale } from '../../core/index.js';

// GID-056 龙卷风：上宽下窄的旋转风柱，夹杂碎屑与地面扬尘
export default defineEffect({
  id: 'exp.056',
  name: 'GID-056 龙卷风',
  category: 'experimental',
  desc: '上宽下窄的漏斗状龙卷，螺旋尘带持续旋转，碎屑沿风壁翻卷、地面尘土盘旋',
  loop: true,
  fps: 16,
  frames: 18,
  params: { color: '#b9a488', core: '#f6e7c8', debris: '#75624c', radius: 0.64, swirls: 3 },
  schema: [
    { key: 'color', label: '尘色', type: 'color' },
    { key: 'core', label: '亮尘色', type: 'color' },
    { key: 'debris', label: '碎屑色', type: 'color' },
    { key: 'radius', label: '顶部宽度', type: 'range', min: 0.4, max: 0.95, step: 0.01 },
    { key: 'swirls', label: '螺旋数', type: 'int', min: 2, max: 5, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.2 },
  init(c) {
    const r = c.fork('debris');
    c.debris = spawn(r, 24, (rg) => ({
      phase: rg.range(0, 1),
      orbit: rg.range(-1, 1),
      size: rg.range(0.014, 0.032),
      wob: rg.range(0, TAU),
      speed: rg.int(2, 4),
    }));
    // 贴着风壁旋转的尘团：让漏斗表面有厚薄起伏
    c.dustLobes = spawn(c.fork('lobes'), 10, (rg) => ({
      a0: rg.angle(), h: rg.range(0.08, 0.95), orbit: rg.range(0.5, 1.0),
      size: rg.range(0.09, 0.2), speed: rg.int(1, 2), phase: rg.range(0, TAU),
      seed: rg.range(0, 30), drift: rg.range(-0.03, 0.03),
    }));
    // 被卷起的小砂粒：细小、暗色，增加风柱的颗粒感
    c.grit = spawn(c.fork('grit'), 30, (rg) => ({
      a0: rg.angle(), h: rg.range(0, 1), orbit: rg.range(0.35, 1.05),
      speed: rg.int(2, 4), size: rg.range(0.007, 0.016), phase: rg.range(0, TAU),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core'), deb = c.color('debris');
    const topY = -0.94, botY = 0.86;
    const R0 = clamp(p.radius, 0.35, 0.98);
    const sw = clamp(Math.round(p.swirls), 2, 5);

    // 风柱主体：上宽下窄的 V 形轮廓 + 螺旋尘带
    s.eachIn(0, 0, R0 + 0.3, (x, y, px, py) => {
      if (y < topY || y > botY) return;
      const h = (y - topY) / (botY - topY);
      const flare = Math.exp(-Math.pow((h - 1) / 0.1, 2)) * 0.055;
      const R = R0 * (0.11 + 0.89 * Math.pow(1 - h, 0.72)) + flare;
      if (R <= 0.002) return;
      const xc = 0.05 * Math.sin(t * TAU + h * 2.6) * (1 - h * 0.55) + 0.012 * Math.sin(h * 7 - t * TAU * 2);
      const dx = (x - xc) / R;
      if (Math.abs(dx) > 1.06) return;
      const body = Math.pow(Math.max(0, 1 - Math.abs(dx)), 0.7);
      const rim = Math.exp(-Math.pow((Math.abs(dx) - 0.86) / 0.17, 2)) * 0.36;
      const band = 0.5 + 0.5 * Math.sin(sw * 1.7 * dx + h * 10 - t * TAU * 3);
      const n = noise.pfbm2((x - xc) * 4 + 9, y * 3.2 - t * 4, 4, 3);
      const n2 = noise.pfbm2((x - xc) * 9 + 3, y * 7 - t * 8, 8, 2);
      let v = (body * (0.1 + 0.9 * band) + rim) * (0.45 + 0.85 * n) * (0.68 + 0.32 * n2);
      v *= (1 - smoothstep(0.9, 1, h)) * (0.5 + 0.5 * smoothstep(0, 0.18, h));
      v *= smoothstep(0.08, 0.42, band + 0.42 * (n - 0.5));
      if (v <= 0.012) return;
      const alpha = Math.min(1, v * 1.55) * 0.62;
      const cc = mix(scale(col, 0.3), core, clamp(v * 1.4));
      s.overPx(px, py, cc[0], cc[1], cc[2], alpha);
    });

    // 贴着风壁旋转的尘团：高低错落，读出漏斗的旋转方向
    for (const l of c.dustLobes) {
      const h = l.h;
      const R = R0 * (0.11 + 0.89 * Math.pow(Math.max(0, 1 - h), 0.72));
      const xc = 0.05 * Math.sin(t * TAU + h * 2.6) * (1 - h * 0.55) + 0.012 * Math.sin(h * 7 - t * TAU * 2);
      const ang = l.a0 + t * TAU * l.speed;
      const x = xc + Math.cos(ang) * R * l.orbit * 0.95 + l.drift * Math.sin(t * TAU + l.phase);
      const y = topY + (botY - topY) * h + 0.02 * Math.sin(t * TAU + l.phase);
      const a = 0.06 + 0.045 * (0.5 + 0.5 * Math.sin(t * TAU * 2 + l.phase));
      s.puff(x, y, l.size * (0.6 + 0.8 * (1 - h)), mix(col, core, 0.28), a, 0.55, l.seed, 0.6, true);
    }

    // 卷在风里的砂粒
    for (const g of c.grit) {
      const h = g.h;
      const R = R0 * (0.11 + 0.89 * Math.pow(Math.max(0, 1 - h), 0.72));
      const xc = 0.05 * Math.sin(t * TAU + h * 2.6) * (1 - h * 0.55) + 0.012 * Math.sin(h * 7 - t * TAU * 2);
      const ang = g.a0 + t * TAU * g.speed;
      const x = xc + Math.cos(ang) * R * g.orbit;
      const y = topY + (botY - topY) * h;
      const tw = 0.5 + 0.5 * Math.sin(t * TAU * 3 + g.phase);
      s.add(x, y, mix(deb, core, 0.35), 0.22 + 0.3 * tw);
    }

    // 地面扬尘：压在风柱前，形成漏斗落地的接地点
    const groundR = 0.28 + 0.03 * Math.sin(t * TAU);
    s.ring(0, botY + 0.02, groundR, 0.05, mix(col, deb, 0.55), 0.18, 1, false);
    {
      for (let k = 0; k < 7; k++) {
      const ang = t * TAU + (k / 7) * TAU;
      const rr = 0.2 + 0.12 * Math.sin(ang * 2 + k);
      const x = Math.cos(ang) * rr, y = botY + 0.01 + 0.035 * Math.sin(ang * 2);
      const sz = 0.14 + 0.04 * Math.sin(ang * 3 + k);
      s.puff(x, y, sz, mix(col, deb, 0.55), 0.2, 0.6, k * 3.1, 0.5);
      }
    }

    // 顶部松散尘云，打散漏斗上缘的硬边
    for (let k = 0; k < 6; k++) {
      const x = (k - 2.5) * R0 * 0.26 + 0.03 * Math.sin(t * TAU + k * 1.7);
      const yy = topY - (k % 2 ? -0.015 : 0.06) + 0.015 * Math.sin(t * TAU * 2 + k);
      s.puff(x, yy, R0 * (0.34 + 0.06 * (k % 3)), mix(col, core, 0.22), 0.1, 0.65, k * 5.3, 0.6);
    }

    // 沿风壁翻卷的碎屑
    for (const d of c.debris) {
      const ph = fract(t + d.phase);
      const env = Math.sin(Math.PI * ph);
      if (env <= 0.02) continue;
      const y = topY + (botY - topY) * ph;
      const h = (y - topY) / (botY - topY);
      const R = R0 * (0.11 + 0.89 * Math.pow(Math.max(0, 1 - h), 0.72));
      const xc = 0.05 * Math.sin(t * TAU + h * 2.6) * (1 - h * 0.55) + 0.012 * Math.sin(h * 7 - t * TAU * 2);
      const aa = d.wob + ph * TAU * d.speed;
      const x = xc + Math.cos(aa) * R * (0.55 + 0.4 * Math.abs(d.orbit));
      const ph2 = Math.max(0, ph - 0.02);
      const y2 = topY + (botY - topY) * ph2;
      const h2 = (y2 - topY) / (botY - topY);
      const R2 = R0 * (0.11 + 0.89 * Math.pow(Math.max(0, 1 - h2), 0.72));
      const xc2 = 0.05 * Math.sin(t * TAU + h2 * 2.6) * (1 - h2 * 0.55) + 0.012 * Math.sin(h2 * 7 - t * TAU * 2);
      const x2 = xc2 + Math.cos(d.wob + ph2 * TAU * d.speed) * R2 * (0.55 + 0.4 * Math.abs(d.orbit));
      const a = Math.pow(env, 0.7) * 0.8;
      s.line(x, y, x2, y2, d.size, mix(deb, core, 0.35), a, false, 0.85, 0.6);
      if (d.size > 0.024) s.glint(x, y, d.size * 1.5, core, a * 0.5, aa, 0.14);
    }

    // 柱底与柱顶的微光，强化体积感
    s.glow(0, botY, 0.24, mix(col, core, 0.4), 0.16, 1.6);
    s.glow(0, topY + 0.03, R0 * 0.9, mix(col, core, 0.5), 0.18, 1.5);
  },
});

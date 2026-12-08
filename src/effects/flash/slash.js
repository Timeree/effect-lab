import { defineEffect, TAU, mod, smoothstep, clamp, spawn, mix } from '../../core/index.js';

// 弧光斩：月牙形刀光，从起点扫向终点
// 增强：刀缘被噪声打出细碎锯齿、刀头带光点/拖尾/星芒、
//      斩击过程中沿刀弧溅出飞散火星。
export default defineEffect({
  id: 'flash.slash',
  name: '弧光斩',
  category: 'flash',
  desc: '月牙形刀光：刀缘锯齿、刀头光点与沿弧飞散的火星，单斩/十字斩/回旋斩',
  fps: 20,
  frames: 10,
  params: { color: '#7fe8ff', core: '#ffffff', radius: 0.7, thickness: 0.2, arc: 150, rot: -160, sparks: 12, style: 'crescent' },
  schema: [
    { key: 'color', label: '刀光色', type: 'color' },
    { key: 'core', label: '亮芯色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['crescent', '单斩'], ['cross', '十字斩'], ['spin', '回旋斩']] },
    { key: 'radius', label: '半径', type: 'range', min: 0.3, max: 0.9, step: 0.01 },
    { key: 'thickness', label: '厚度', type: 'range', min: 0.05, max: 0.4, step: 0.005 },
    { key: 'arc', label: '弧度', type: 'range', min: 40, max: 360, step: 5 },
    { key: 'rot', label: '起始角', type: 'range', min: -180, max: 180, step: 5 },
    { key: 'sparks', label: '火星数', type: 'int', min: 0, max: 24, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.3 },
  init(c) {
    c.sparks = spawn(c.fork('sparks'), Math.max(0, Math.round(c.p.sparks)), (r) => ({
      u: r.next(), life: r.range(0.22, 0.5), sp: r.range(0.18, 0.6), tan: r.range(-0.35, 0.35),
      sz: r.range(0.018, 0.04), b: r.range(0.5, 1),
    }));
  },
  render(c) {
    const { s, t, p, noise } = c;
    const col = c.color('color'), core = c.color('core');
    const fr = c.rngAt(c.frame); // 每帧独立：刀头/火星逐帧抖动
    const R = clamp(p.radius, 0.3, 0.9);
    const arc = p.style === 'spin' ? TAU : (p.arc * Math.PI) / 180;
    const start = (p.rot * Math.PI) / 180;
    const slash = (from, tt) => {
      if (tt <= 0 || tt >= 1) return;
      const sweep = tt * arc;
      const fade = 1 - smoothstep(0.55, 1, tt);
      const grow = 0.45 + 0.55 * smoothstep(0, 0.35, tt);
      s.eachIn(0, 0, R + p.thickness + 0.04, (x, y, px, py) => {
        const d = Math.hypot(x, y);
        const u = mod(from + sweep - Math.atan2(y, x), TAU) / arc; // 0 = 刀头，1 = 刀尾
        if (u > 1) return;
        const th = p.thickness * (0.2 + 0.8 * Math.pow(1 - u, 0.8)) * grow;
        const k = Math.max(0, 1 - Math.abs(d - R) / th);
        if (k <= 0) return;
        // 刀缘细碎锯齿/明暗，避免光滑几何感
        const jag = 0.82 + 0.36 * noise.n2(d * 9 + t * 4, u * 7);
        const tail = Math.pow(1 - u, 1.6);
        s.addPx(px, py, col[0], col[1], col[2], k * tail * fade * jag);
        const h = k * k * k * Math.pow(1 - u, 0.8) * fade * jag;
        if (h > 0.01) s.addPx(px, py, core[0], core[1], core[2], h);
      });
      // 刀头光点 + 短拖尾 + 星芒
      const tip = from + sweep;
      const tx = Math.cos(tip) * R, ty = Math.sin(tip) * R;
      const sign = arc >= 0 ? 1 : -1;
      s.glow(tx, ty, 0.07, core, fade * 0.8, 2);
      s.line(tx, ty, Math.cos(tip - 0.08 * sign) * R, Math.sin(tip - 0.08 * sign) * R, 0.02, core, fade * 0.7, true, 0.8);
      if (fade > 0.2) s.glint(tx, ty, 0.08, core, fade * 0.6, fr.angle() * 0.05, 0.07);
    };
    if (p.style === 'cross') {
      slash(start, t);
      slash(start + Math.PI, (t - 0.22) / 0.78);
    } else slash(start, t);
    // 斩击火星：沿刀弧甩出，带短拖尾
    for (const sp of c.sparks) {
      const delay = sp.u * 0.8;
      const age = (t - delay) / sp.life;
      if (age < 0 || age >= 1) continue;
      const ang = start + sp.u * arc;
      const ca = Math.cos(ang), sa = Math.sin(ang);
      const rad = R + sp.sp * age;
      const tang = sp.tan * age;
      const x = ca * rad - sa * tang;
      const y = sa * rad + ca * tang;
      const rad2 = R + sp.sp * Math.max(0, age - 0.1);
      const tang2 = sp.tan * Math.max(0, age - 0.1);
      const x2 = ca * rad2 - sa * tang2;
      const y2 = sa * rad2 + ca * tang2;
      const al = Math.pow(1 - age, 1.2) * sp.b;
      const c2 = mix(col, core, 0.35 + 0.3 * age);
      s.line(x, y, x2, y2, sp.sz * 0.5, c2, al, true, 0.85);
      if (al > 0.35) s.glow(x, y, sp.sz * 0.9, core, al * 0.5, 2);
    }
  },
});

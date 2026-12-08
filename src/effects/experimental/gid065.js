import { defineEffect, TAU, clamp, spawn } from '../../core/index.js';

// GID-065 眩晕：头顶一圈小星星绕圈旋转 + 虚线轨道 + 四散火花
export default defineEffect({
  id: 'exp.065',
  name: 'GID-065 眩晕',
  category: 'experimental',
  desc: '头顶一圈小星星绕椭圆轨道旋转、上下起伏，并拖着旋转的虚线光轨与零星火花',
  loop: true,
  fps: 14,
  frames: 18,
  params: { color: '#ffd23f', core: '#fffbe0', stars: 4, radius: 0.46, sparks: 8, dust: 10 },
  schema: [
    { key: 'color', label: '星光色', type: 'color' },
    { key: 'core', label: '星芯色', type: 'color' },
    { key: 'stars', label: '星星数', type: 'int', min: 2, max: 10, step: 1 },
    { key: 'radius', label: '轨道半径', type: 'range', min: 0.25, max: 0.65, step: 0.01 },
    { key: 'sparks', label: '火花数', type: 'range', min: 0, max: 20, step: 1 },
    { key: 'dust', label: '轨道微尘', type: 'int', min: 0, max: 20, step: 1 },
  ],
  post: { levels: 8, dither: 0.5, bloom: 0.24 },
  init(c) {
    const r = c.fork('stars');
    c.stars = spawn(r, Math.round(c.p.stars), (rg) => ({
      a0: rg.angle(), turns: rg.pick([1, 1, 2, -1]), ph: rg.next(),
      size: rg.range(0.13, 0.2), tilt: rg.range(-0.25, 0.25),
    }));
    c.sparks = spawn(c.fork('sparks'), Math.round(c.p.sparks), (rg) => ({
      a0: rg.angle(), ph: rg.next(), size: rg.range(0.02, 0.05),
      out: rg.range(0.05, 0.18), tw: rg.next(),
    }));
    // 轨道附近漂浮的细尘，补充一圈若有若无的星屑
    c.dust = spawn(c.fork('dust'), Math.round(c.p.dust), (rg) => ({
      a0: rg.angle(), rr: rg.range(0.92, 1.16), turns: rg.pick([1, -1, 2]),
      ph: rg.next(), size: rg.range(0.008, 0.02), tw: rg.next(),
    }));
  },
  render(c) {
    const { s, t, p } = c;
    const col = c.color('color'), core = c.color('core');
    const R = clamp(p.radius, 0.2, 0.7), cy = -0.5, ry = R * 0.34;
    // 逐帧细小的星光明灭，避免整体过于规整
    const twk = 0.88 + 0.12 * c.rngAt((c.frame | 0) * 23 + 4).next();
    // 虚线椭圆轨道，旋转一整圈；内外两层反向旋转
    s.eachIn(0, cy, R + 0.12, (x, y, px, py) => {
      const ex = x / R, ey = (y - cy) / ry;
      const d = Math.hypot(ex, ey);
      if (d < 0.88 || d > 1.08) return;
      const th = Math.atan2(ey, ex);
      const band = Math.max(0, 1 - Math.abs(d - 1) / 0.09);
      const dash = Math.pow(Math.max(0, Math.cos(6 * (th - t * TAU))), 2);
      const v = band * (0.3 + 0.7 * dash);
      if (v > 0.01) s.addPx(px, py, col[0], col[1], col[2], Math.min(0.9, v));
      const dash2 = Math.pow(Math.max(0, Math.cos(4 * (th + t * TAU))), 3);
      if (d > 0.88 && d < 1.02) {
        const v2 = band * dash2 * 0.5;
        if (v2 > 0.01) s.addPx(px, py, core[0], core[1], core[2], Math.min(0.7, v2));
      }
    });
    // 星星：整数圈公转，前后深度决定大小与亮度
    for (const st of c.stars) {
      const a = st.a0 + st.turns * t * TAU;
      const depth = Math.sin(a); // 前方（下方）更大
      const sc = 0.75 + 0.25 * depth;
      const x = Math.cos(a) * R;
      const y = cy + depth * ry + st.tilt * Math.cos(a);
      const tw = 0.7 + 0.3 * Math.sin((t + st.ph) * TAU * 2);
      const al = (0.7 + 0.3 * (0.5 + 0.5 * depth)) * tw * twk;
      // 星星身后拖一小段弧形光尾
      const dir = st.turns < 0 ? -1 : 1;
      let lx = x, ly = y;
      for (let k = 1; k <= 4; k++) {
        const ak = a - dir * k * 0.075;
        const tx = Math.cos(ak) * R;
        const ty = cy + Math.sin(ak) * ry + st.tilt * Math.cos(ak);
        s.line(tx, ty, lx, ly, st.size * (0.26 - k * 0.04), col, al * (0.3 - k * 0.055), true, 0.6);
        lx = tx; ly = ty;
      }
      s.glow(x, y, st.size * 1.35, col, 0.2 * al, 1.7);
      s.glint(x, y, st.size * sc * 1.15, col, al, a * 0.5, 0.12);
      s.glint(x, y, st.size * 0.62, core, al, a * 0.5, 0.18);
      s.disc(x, y, st.size * 0.14 * sc, core, 0.9 * al, 0.5, true);
    }
    // 零星火花：向外甩出后淡出，闪烁
    for (const sp of c.sparks) {
      const u = (t + sp.ph) % 1;
      const fade = Math.sin(u * Math.PI);
      if (fade <= 0.02) continue;
      const a = sp.a0 + u * TAU;
      const x = Math.cos(a) * R * (1.06 + sp.out * u);
      const y = cy + Math.sin(a) * ry * (1.06 + sp.out * u);
      const tw = 0.5 + 0.5 * Math.sin((u * 2 + sp.tw) * TAU);
      s.glint(x, y, sp.size * (0.5 + 0.5 * tw), col, fade * tw, a, 0.18);
    }
    // 轨道微尘：贴着椭圆轨道漂浮的细小星屑
    for (const d of c.dust) {
      const a = d.a0 + d.turns * t * TAU;
      const x = Math.cos(a) * R * d.rr;
      const y = cy + Math.sin(a) * ry * d.rr;
      const tw = 0.3 + 0.7 * Math.sin((t * 3 + d.ph) * TAU) ** 2;
      if (tw < 0.05) continue;
      s.glow(x, y, d.size * 3, col, tw * 0.22, 1.8);
      s.add(x, y, core, tw * 0.5);
    }
  },
});

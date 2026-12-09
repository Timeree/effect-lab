// 高级特效工具：能量壳 / 炮弹 / 护盾泡等复合构件
import { TAU, clamp, smoothstep, mix, hexCell, hash2 } from '../../core/index.js';

/**
 * 能量弹体：弹尖在 (x,y)、朝 dir 方向，锥形弹体 + 炽亮核心 + 噪声摆动尾焰。
 * len 为弹体长度，bulk 为弹体半径；尾焰长度 flame（默认 len*1.5）。
 * 尾焰噪声时间位移取整数周期 → 循环特效可用。
 */
export function energyBolt(s, x, y, dir, len, bulk, col, core, acc, noise, t, o = {}) {
  const P = 2;
  const cd = Math.cos(dir), sd = Math.sin(dir);
  const nx = -sd, ny = cd;
  const flame = o.flame === undefined ? len * 1.5 : o.flame;
  const fl = o.flameAlpha === undefined ? 0.5 : o.flameAlpha;
  // 尾焰：向 -dir 方向延伸的锥形光团，边缘用周期噪声摆动
  for (let i = 0; i < 14; i++) {
    const u = i / 13;
    const wob = (noise.pfbm2(u * 5 + 3, t * P, P, 2) - 0.5) * bulk * 0.7;
    const fx = x - cd * u * flame + nx * wob;
    const fy = y - sd * u * flame + ny * wob;
    s.glow(fx, fy, bulk * (0.95 - 0.68 * u), mix(col, acc, u * 0.7), Math.pow(1 - u, 1.4) * fl, 2);
    if (i % 5 === 0) s.glow(fx, fy, bulk * 0.5, core, Math.pow(1 - u, 1.4) * fl * 0.6, 2.2);
  }
  // 弹体：尾 → 尖的光团串，截面逐渐收细
  const beat = 1 + 0.05 * Math.sin(t * TAU * 3);
  for (let i = 0; i < 10; i++) {
    const u = i / 9;
    const bx = x - cd * len * (1 - u);
    const by = y - sd * len * (1 - u);
    const rr = bulk * (0.88 - 0.58 * u * u) * beat;
    s.glow(bx, by, rr, mix(col, core, 0.2 + 0.55 * u), 0.4 + 0.25 * u, 2);
    s.disc(bx, by, rr * 0.46, mix(col, core, 0.5), 0.4 + 0.3 * u, 0.55, true);
  }
  // 弹尖亮点与外围辉光
  s.glint(x, y, bulk * 1.1, core, o.tipAlpha === undefined ? 0.7 : o.tipAlpha, dir);
  if (o.aura !== false) s.glow(x - cd * len * 0.4, y - sd * len * 0.4, bulk * 2.6, col, 0.14, 2);
}

/**
 * 能量护盾泡：边缘（菲涅尔）亮、内部六边形网格微光 + 噪声流动。
 * o = { fresnel, cells, flow, hexSize }
 */
export function shieldBubble(s, x, y, r, col, core, noise, t, o = {}) {
  const P = 2;
  const fres = o.fresnel === undefined ? 1 : o.fresnel;
  const cells = o.cells === undefined ? 0.35 : o.cells;
  const flow = o.flow === undefined ? 0.5 : o.flow;
  const hexSize = o.hexSize || 0.09;
  const cell = {};
  s.eachIn(x, y, r * 1.08, (px, py, ix, iy) => {
    const dx = px - x, dy = py - y;
    const d = Math.hypot(dx, dy) / r;
    if (d >= 1.03) return;
    const n = noise.pfbm2(px * 3.1 + 4.2, py * 3.1 + 7.7 - t * P, P, 2);
    const rim = Math.pow(smoothstep(0.6, 0.98, d), fres) * (0.7 + 0.6 * n);
    let v = rim;
    if (cells > 0 && d < 0.99) {
      hexCell(dx, dy, hexSize, cell);
      const cb = hash2(cell.id, 11); // 每格固定相位
      const tw = 0.55 + 0.45 * Math.sin(TAU * (t + cb));
      const edge = smoothstep(0.72, 1, cell.edge);
      v += cells * edge * tw * (0.5 + 0.5 * n * flow);
    }
    if (v <= 0.01) return;
    const coreMix = rim > 0.55 ? 0.5 : 0;
    const c = coreMix ? mix(col, core, coreMix) : col;
    s.addPx(ix, iy, c[0], c[1], c[2], Math.min(1, v));
  });
}

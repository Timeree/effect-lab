// 高级特效工具：电弧 / 闪电束场
// 折线生成、分叉、环状电弧、沿路径辉光与多层描边；全部由调用方的 rng 驱动。
import { TAU, boltPath, drawBolt } from '../../core/index.js';

export { boltPath, drawBolt };

/**
 * 折线路径：把 (x0,y0)→(x1,y1) 分成 segs 段，垂向随机抖动。
 * 抖动幅度沿路径用 sin(u·π)^0.6 包络，anchor 控制端点是否钉死（0=两端焊死）。
 */
export function polyPath(rng, x0, y0, x1, y1, segs = 8, jag = 0.18, anchor = 0) {
  const dx = x1 - x0, dy = y1 - y0;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len;
  const pts = [[x0, y0]];
  for (let i = 1; i < segs; i++) {
    const u = i / segs;
    const env = anchor + (1 - anchor) * Math.pow(Math.sin(u * Math.PI), 0.6);
    const off = (rng.next() - 0.5) * 2 * jag * len * env;
    pts.push([x0 + dx * u + nx * off, y0 + dy * u + ny * off]);
  }
  pts.push([x1, y1]);
  return pts;
}

/** 从折线随机取点生成分叉：返回 [pts, ...] 数组 */
export function forkFrom(rng, pts, count = 2, o = {}) {
  const branches = [];
  const lenMin = o.lenMin === undefined ? 0.12 : o.lenMin;
  const lenMax = o.lenMax === undefined ? 0.3 : o.lenMax;
  for (let i = 0; i < count; i++) {
    const j = rng.int(1, pts.length - 2);
    const p = pts[j], q = pts[j + 1];
    let ang = Math.atan2(q[1] - p[1], q[0] - p[0]);
    ang += rng.sign() * rng.range(0.4, 1.2);
    const L = rng.range(lenMin, lenMax);
    branches.push(polyPath(rng, p[0], p[1], p[0] + Math.cos(ang) * L, p[1] + Math.sin(ang) * L, 5, o.jag === undefined ? 0.22 : o.jag, 0));
  }
  return branches;
}

/** 环状电弧：沿圆周 a0→a1 的折线点列（径向抖动，anchor 控制端点贴合半径） */
export function ringArcPts(rng, cx, cy, r, a0, a1, segs = 14, jag = 0.08, anchor = 0.6) {
  const pts = [];
  const span = a1 - a0;
  for (let i = 0; i <= segs; i++) {
    const u = i / segs;
    const env = anchor + (1 - anchor) * Math.pow(Math.sin(u * Math.PI), 0.6);
    const rr = r * (1 + (rng.next() - 0.5) * 2 * jag * env);
    const a = a0 + span * u;
    pts.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr]);
  }
  return pts;
}

/** 沿折线布置辉光点（等离子感），step 为每隔几个点放一盏 */
export function glowAlong(s, pts, step, radius, col, alpha, core = null) {
  for (let i = 1; i < pts.length; i += step) {
    const p = pts[i];
    s.glow(p[0], p[1], radius, col, alpha, 2);
    if (core) s.glow(p[0], p[1], radius * 0.5, core, alpha * 0.8, 2);
  }
}

/** 电弧描边：外辉光 + 次层 + 主体 + 亮芯（比 drawBolt 更厚重的多层描边） */
export function drawArc(s, pts, width, col, core, alpha = 1) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    s.line(a[0], a[1], b[0], b[1], width * 3.2, col, alpha * 0.22, true);
    s.line(a[0], a[1], b[0], b[1], width * 1.5, col, alpha * 0.5, true);
    s.line(a[0], a[1], b[0], b[1], width, col, alpha, true);
    if (core) s.line(a[0], a[1], b[0], b[1], width * 0.42, core, alpha, true);
  }
}

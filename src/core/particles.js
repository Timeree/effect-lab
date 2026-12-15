// 无状态粒子与闪电：位置由 (粒子参数, t) 解析求出，不做逐帧积分，
// 所以改变帧数、跳帧、逐帧导出都不会影响结果。

/**
 * 批量生成粒子。make(rng, i) 返回粒子描述：
 *   delay 出生时刻（0..1）  life 寿命（以 t 为单位）
 *   x, y  起点              vx, vy 初速度
 *   drag  阻力（越大越快停下） g 重力（向下为正）
 *   size → size2 起止大小    rot / spin 自转
 */
export function spawn(rng, count, make) {
  const list = new Array(count);
  for (let i = 0; i < count; i++) list[i] = make(rng, i);
  return list;
}

/** 求粒子在 t 时刻的状态；未出生或已消亡返回 null */
export function step(p, t) {
  const age = (t - p.delay) / p.life;
  if (!(age >= 0 && age < 1)) return null;
  // expm1 avoids cancellation when drag·age is tiny; the direct 1-exp(-x)
  // expression collapses to zero for weak drag and makes slow particles stick.
  const k = p.drag ? -Math.expm1(-p.drag * age) / p.drag : age;
  return {
    age,
    x: p.x + p.vx * k,
    y: p.y + p.vy * k + (p.g || 0) * age * age,
    size: p.size + ((p.size2 === undefined ? p.size : p.size2) - p.size) * age,
    rot: (p.rot || 0) + (p.spin || 0) * age,
  };
}

/** 遍历 t 时刻存活的粒子：fn(粒子, 状态) */
export function eachParticle(list, t, fn) {
  for (let i = 0; i < list.length; i++) {
    const st = step(list[i], t);
    if (st) fn(list[i], st);
  }
}

/** 中点位移法生成折线闪电，返回点列 [[x,y],...] */
export function boltPath(rng, x0, y0, x1, y1, sway = 0.22, depth = 4) {
  let pts = [[x0, y0], [x1, y1]];
  let amp = sway;
  for (let d = 0; d < depth; d++) {
    const next = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const off = (rng.next() - 0.5) * 2 * amp * len;
      next.push([(a[0] + b[0]) / 2 - (dy / len) * off, (a[1] + b[1]) / 2 + (dx / len) * off], b);
    }
    pts = next;
    amp *= 0.55;
  }
  return pts;
}

/** 画一条闪电：外层辉光 + 彩色主体 + 亮芯 */
export function drawBolt(s, pts, width, col, core, alpha = 1) {
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    s.line(a[0], a[1], b[0], b[1], width * 2.8, col, alpha * 0.3, true);
    s.line(a[0], a[1], b[0], b[1], width, col, alpha, true);
    if (core) s.line(a[0], a[1], b[0], b[1], width * 0.45, core, alpha, true);
  }
}

// 通用数学 / 缓动 / 几何工具（无 DOM 依赖，可在 Node 中直接运行）

export const PI = Math.PI;
export const TAU = Math.PI * 2;

export const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, v) => (v - a) / (b - a);
export const remap = (v, a, b, c, d) => c + (d - c) * clamp((v - a) / (b - a));
export const smoothstep = (a, b, v) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** 梯形包络：a→b 升起，c→d 落下 */
export const pulse = (t, a, b, c, d) => smoothstep(a, b, t) * (1 - smoothstep(c, d, t));
export const fract = (v) => v - Math.floor(v);
export const mod = (v, m) => ((v % m) + m) % m;
export const polar = (a, r = 1) => [Math.cos(a) * r, Math.sin(a) * r];
export const angleOf = (x, y) => Math.atan2(y, x);
export const rotate = (x, y, a) => {
  const c = Math.cos(a), s = Math.sin(a);
  return [x * c - y * s, x * s + y * c];
};

export const ease = {
  inQuad: (t) => t * t,
  outQuad: (t) => 1 - (1 - t) * (1 - t),
  inOutQuad: (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2),
  inCubic: (t) => t * t * t,
  outCubic: (t) => 1 - Math.pow(1 - t, 3),
  inOutCubic: (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2),
  inQuart: (t) => t * t * t * t,
  outQuart: (t) => 1 - Math.pow(1 - t, 4),
  outExpo: (t) => (t >= 1 ? 1 : 1 - Math.pow(2, -10 * t)),
  inExpo: (t) => (t <= 0 ? 0 : Math.pow(2, 10 * t - 10)),
  inOutSine: (t) => -(Math.cos(PI * t) - 1) / 2,
  outBack: (t) => {
    const c1 = 1.70158, c3 = c1 + 1;
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  },
  outElastic: (t) => {
    if (t <= 0) return 0;
    if (t >= 1) return 1;
    return Math.pow(2, -10 * t) * Math.sin(((t * 10 - 0.75) * TAU) / 3) + 1;
  },
  outBounce: (t) => {
    const n1 = 7.5625, d1 = 2.75;
    if (t < 1 / d1) return n1 * t * t;
    if (t < 2 / d1) return n1 * (t -= 1.5 / d1) * t + 0.75;
    if (t < 2.5 / d1) return n1 * (t -= 2.25 / d1) * t + 0.9375;
    return n1 * (t -= 2.625 / d1) * t + 0.984375;
  },
};

/** 整数格点哈希 → [0,1) */
export function hash2(x, y, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1274126177)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/** 整数格点哈希 → [0,1)，用于"第 k 帧/第 k 段"的确定性随机 */
export function hash1(k, seed = 0) {
  return hash2(k, 7919, seed);
}

const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
/** 4x4 有序抖动阈值，返回 [0,1) */
export const bayer = (x, y) => (BAYER4[((y & 3) << 2) | (x & 3)] + 0.5) / 16;

// ---------- 距离场 ----------

/** 正六边形"半径"距离（尖顶朝上，外接圆半径为 1 时边界为 1） */
export const sdHex = (x, y) => Math.max(Math.abs(x) * 0.8660254 + Math.abs(y) * 0.5, Math.abs(y));

/** 正 n 边形距离（外接圆半径 r），返回 <r 为内部 */
export function sdNgon(x, y, n, r = 1, rot = 0) {
  const a = Math.atan2(y, x) + rot;
  const seg = TAU / n;
  const d = Math.hypot(x, y) * Math.cos(mod(a, seg) - seg / 2);
  return d - r * Math.cos(seg / 2);
}

/**
 * 六边形网格：返回所在格子的中心、格子编号与到边缘的距离
 * size 为格子外接圆半径；edge ∈ [0,1]（0 = 中心，1 = 边线）
 */
export function hexCell(x, y, size, out = {}) {
  const q = (2 / 3) * x / size;
  const r = ((-1 / 3) * x + (Math.sqrt(3) / 3) * y) / size;
  let cx = q, cz = r, cy = -cx - cz;
  let rx = Math.round(cx), ry = Math.round(cy), rz = Math.round(cz);
  const dx = Math.abs(rx - cx), dy = Math.abs(ry - cy), dz = Math.abs(rz - cz);
  if (dx > dy && dx > dz) rx = -ry - rz;
  else if (dy > dz) ry = -rx - rz;
  else rz = -rx - ry;
  out.id = rx * 73856093 ^ ry * 19349663;
  out.cx = size * 1.5 * rx;
  out.cy = size * (Math.sqrt(3) * 0.5 * rx + Math.sqrt(3) * rz);
  const lx = x - out.cx, ly = y - out.cy;
  // 归一化到 0..1（1 为边线）
  out.edge = sdHex(lx, ly) / (size * 0.8660254);
  out.lx = lx / size;
  out.ly = ly / size;
  return out;
}

/** 线段距离：返回 [距离, 线段参数 t(0..1)] */
export function sdSegment(px, py, ax, ay, bx, by, out = [0, 0]) {
  const abx = bx - ax, aby = by - ay;
  const l2 = abx * abx + aby * aby;
  let t = l2 > 0 ? ((px - ax) * abx + (py - ay) * aby) / l2 : 0;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const dx = px - (ax + abx * t), dy = py - (ay + aby * t);
  out[0] = Math.sqrt(dx * dx + dy * dy);
  out[1] = t;
  return out;
}

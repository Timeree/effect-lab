// 带种子的值噪声 / fBm / Worley 噪声（无 DOM 依赖）
import { hash2 } from './util.js';

const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
const wrap = (v, p) => (p > 0 ? ((v % p) + p) % p : v);
const octaveCount = (n, fallback) => Math.max(0, Math.min(16, Math.floor(Number.isFinite(n) ? n : fallback)));

function lattice(x, y, z, seed, px, py, pz) {
  return hash2(wrap(x, px) + wrap(z, pz) * 57, wrap(y, py) + wrap(z, pz) * 131, seed);
}

/** 三维值噪声，返回 [0,1]；px/py/pz > 0 时在对应轴上按整数周期平铺（用于无缝循环） */
export function noise3(x, y, z = 0, seed = 0, px = 0, py = 0, pz = 0) {
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
  const fx = fade(x - x0), fy = fade(y - y0), fz = fade(z - z0);
  // At an integer z, fz is exactly zero. Only the lower z lattice plane
  // contributes, so skip the four upper-plane hashes used by the 3D path.
  if (fz === 0) {
    const a = lattice(x0, y0, z0, seed, px, py, pz), b = lattice(x0 + 1, y0, z0, seed, px, py, pz);
    const c = lattice(x0, y0 + 1, z0, seed, px, py, pz), d = lattice(x0 + 1, y0 + 1, z0, seed, px, py, pz);
    const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
    return ab + (cd - ab) * fy;
  }
  const a = lattice(x0, y0, z0, seed, px, py, pz), b = lattice(x0 + 1, y0, z0, seed, px, py, pz);
  const c = lattice(x0, y0 + 1, z0, seed, px, py, pz), d = lattice(x0 + 1, y0 + 1, z0, seed, px, py, pz);
  const e = lattice(x0, y0, z0 + 1, seed, px, py, pz), f = lattice(x0 + 1, y0, z0 + 1, seed, px, py, pz);
  const g = lattice(x0, y0 + 1, z0 + 1, seed, px, py, pz), h = lattice(x0 + 1, y0 + 1, z0 + 1, seed, px, py, pz);
  const ab = a + (b - a) * fx, cd = c + (d - c) * fx, ef = e + (f - e) * fx, gh = g + (h - g) * fx;
  const abcd = ab + (cd - ab) * fy, efgh = ef + (gh - ef) * fy;
  return abcd + (efgh - abcd) * fz;
}

export const noise2 = (x, y, seed = 0, px = 0, py = 0) => noise3(x, y, 0, seed, px, py, 0);

/** 分形布朗运动，返回约 [0,1]；octaves 规范到 0..16，0 层返回中性值 0.5。 */
export function fbm3(x, y, z = 0, octaves = 4, seed = 0, lac = 2, gain = 0.5) {
  octaves = octaveCount(octaves, 4);
  if (!octaves) return 0.5;
  let amp = 0.5, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x, y, z, seed + i * 101);
    norm += amp;
    x *= lac; y *= lac; z *= lac;
    amp *= gain;
  }
  return sum / norm;
}

export const fbm2 = (x, y, octaves = 4, seed = 0, lac = 2, gain = 0.5) => fbm3(x, y, 0, octaves, seed, lac, gain);

/** 可平铺 fBm：周期为 period（整数）；octaves 规范到 0..16，0 层返回 0.5。 */
export function pfbm2(x, y, period, octaves = 3, seed = 0, gain = 0.5) {
  octaves = octaveCount(octaves, 3);
  if (!octaves) return 0.5;
  let amp = 0.5, sum = 0, norm = 0, f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * noise3(x * f, y * f, 0, seed + i * 101, period * f, period * f, 0);
    norm += amp;
    f *= 2;
    amp *= gain;
  }
  return sum / norm;
}

// 右边和下边各复制一列/行，采样时只需包裹左上格点。保留 hash2 的双精度值。
function periodicGrid(period, seed) {
  const stride = period + 1, grid = new Float64Array(stride * stride);
  for (let y = 0; y < period; y++) {
    const row = y * stride;
    for (let x = 0; x < period; x++) grid[row + x] = hash2(x, y, seed);
    grid[row + period] = grid[row];
  }
  grid.copyWithin(period * stride, 0, stride);
  return grid;
}

// 格点已限于 32 位整数，周期至多 16，非整数商距整数至少 1/16，向下取整不会跨界。
function gridCoord(v, period) {
  const mask = period - 1;
  return (period & mask) === 0 ? v & mask : v - Math.floor(v / period) * period;
}

function cachedPfbm2(x, y, period, octaves, seed, layers) {
  let amp = 0.5, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    if (!layers[i]) layers[i] = periodicGrid(period, seed + i * 101);
    const grid = layers[i], stride = period + 1;
    const x0 = Math.floor(x), y0 = Math.floor(y);
    const fx = fade(x - x0), fy = fade(y - y0);
    const k = gridCoord(x0, period) + gridCoord(y0, period) * stride;
    const a = grid[k], b = grid[k + 1], c = grid[k + stride], d = grid[k + stride + 1];
    const ab = a + (b - a) * fx, cd = c + (d - c) * fx;
    sum += amp * (ab + (cd - ab) * fy);
    norm += amp;
    x *= 2; y *= 2; period *= 2; amp *= 0.5;
  }
  return sum / norm;
}

/** 脊状噪声，返回 [0,1]，值越大越接近"亮线"；octaves 规范到 0..16，0 层返回 0.5。 */
export function ridged2(x, y, octaves = 3, seed = 0) {
  octaves = octaveCount(octaves, 3);
  if (!octaves) return 0.5;
  let amp = 0.5, sum = 0, norm = 0;
  for (let i = 0; i < octaves; i++) {
    const n = 1 - Math.abs(noise3(x, y, 0, seed + i * 101) * 2 - 1);
    sum += amp * n * n;
    norm += amp;
    x *= 2; y *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

/** Worley（细胞）噪声：返回 [F1, F2]，可平铺（period 为整数） */
export function worley2(x, y, seed = 0, period = 0, out = [0, 0]) {
  const xi = Math.floor(x), yi = Math.floor(y);
  let f1 = 9, f2 = 9;
  const cell = (i, j) => {
    const cx = xi + i, cy = yi + j;
    // Cells outside the initial 3×3 are visited only if their nearest possible
    // point can still beat F2. The 7×7 bound is exact: outside it, distance is
    // at least 3, while two of the four axis-adjacent points are always < sqrt(5).
    const dx = x < cx ? cx - x : x > cx + 1 ? x - (cx + 1) : 0;
    const dy = y < cy ? cy - y : y > cy + 1 ? y - (cy + 1) : 0;
    if (dx * dx + dy * dy >= f2 * f2) return;
    const hx = wrap(cx, period), hy = wrap(cy, period);
    const px = cx + hash2(hx, hy, seed), py = cy + hash2(hx, hy, seed + 57);
    const d = Math.hypot(px - x, py - y);
    if (d < f1) { f2 = f1; f1 = d; } else if (d < f2) f2 = d;
  };
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) cell(i, j);
  for (let radius = 2; radius <= 3; radius++) {
    for (let j = -radius; j <= radius; j++) {
      for (let i = -radius; i <= radius; i++) {
        if (Math.max(Math.abs(i), Math.abs(j)) === radius) cell(i, j);
      }
    }
  }
  out[0] = f1; out[1] = f2;
  return out;
}

/** 绑定种子的噪声工具集，特效里直接用 c.noise */
export function makeNoise(seed) {
  let grids;
  return {
    seed,
    n2: (x, y) => noise2(x, y, seed),
    n3: (x, y, z) => noise3(x, y, z, seed),
    fbm2: (x, y, oct = 4) => fbm2(x, y, oct, seed),
    fbm3: (x, y, z, oct = 4) => fbm3(x, y, z, oct, seed),
    pfbm2: (x, y, period, oct = 3) => {
      // 每实例仅按需缓存三个周期、各最多三层（含边界共 744 个 Float64）。
      // 最高层坐标乘 4 后仍在有符号 32 位内，其余输入沿用通用路径。
      if ((period === 2 || period === 3 || period === 4) && (oct === 2 || oct === 3)
          && Number.isSafeInteger(seed) && typeof x === 'number' && typeof y === 'number'
          && Math.abs(x) < 2 ** 29 && Math.abs(y) < 2 ** 29) {
        if (!grids) grids = [];
        if (!grids[period]) grids[period] = [];
        return cachedPfbm2(x, y, period, oct, seed, grids[period]);
      }
      return pfbm2(x, y, period, oct, seed);
    },
    ridged: (x, y, oct = 3) => ridged2(x, y, oct, seed),
    worley: (x, y, period = 0) => worley2(x, y, seed, period),
  };
}

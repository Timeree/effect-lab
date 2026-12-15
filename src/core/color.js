// 颜色工具：颜色统一用 [r,g,b]（0..1 浮点）表示

export function hex(str) {
  if (Array.isArray(str)) {
    if (str.length < 3 || !str.slice(0, 3).every(Number.isFinite)) {
      throw new TypeError('颜色数组必须包含三个有限数值 [r, g, b]');
    }
    return str;
  }
  let h = String(str).trim().replace(/^#/, '');
  if (h.length === 3) h = h[0] + h[0] + h[1] + h[1] + h[2] + h[2];
  if (!/^[0-9a-f]{6}$/i.test(h)) throw new TypeError(`无效颜色 ${String(str)}：应使用 #rgb 或 #rrggbb`);
  const n = parseInt(h, 16);
  return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function toHex(c) {
  if (!c || c.length < 3 || ![c[0], c[1], c[2]].every(Number.isFinite)) {
    throw new TypeError('toHex 需要三个有限数值 [r, g, b]');
  }
  const v = (x) => Math.round(Math.min(1, Math.max(0, x)) * 255).toString(16).padStart(2, '0');
  return '#' + v(c[0]) + v(c[1]) + v(c[2]);
}

export const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
export const scale = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
export const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];

export function hsl(h, s, l) {
  h = ((h % 1) + 1) % 1;
  const f = (n) => {
    const k = (n + h * 12) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

/** 在 HSL 空间旋转色相（度） */
export function hueShift(c, deg) {
  const r = c[0], g = c[1], b = c[2];
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2, d = max - min;
  if (d < 1e-6) return [r, g, b];
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  let h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return hsl(h / 6 + deg / 360, s, l);
}

/**
 * 生成渐变映射函数：stops = [[位置, 颜色, 透明度?], ...]
 * 返回 (t, out?) => [r,g,b,a]，t 超出范围时钳制到两端
 */
export function ramp(stops) {
  if (!Array.isArray(stops) || stops.length === 0) throw new RangeError('ramp 至少需要一个颜色停靠点');
  for (const stop of stops) {
    if (!Array.isArray(stop) || stop.length < 2 || !Number.isFinite(stop[0])) {
      throw new TypeError('ramp 停靠点必须为 [有限位置, 颜色, 可选透明度]');
    }
    if (stop[2] !== undefined && !Number.isFinite(stop[2])) throw new TypeError('ramp 透明度必须是有限数值');
  }
  const st = stops.map(([pos, col, a = 1]) => [pos, hex(col), a]).sort((p, q) => p[0] - q[0]);
  return (t, out = [0, 0, 0, 0]) => {
    if (t <= st[0][0]) { const s = st[0]; out[0] = s[1][0]; out[1] = s[1][1]; out[2] = s[1][2]; out[3] = s[2]; return out; }
    const last = st[st.length - 1];
    if (t >= last[0]) { out[0] = last[1][0]; out[1] = last[1][1]; out[2] = last[1][2]; out[3] = last[2]; return out; }
    for (let i = 1; i < st.length; i++) {
      if (t <= st[i][0]) {
        const a = st[i - 1], b = st[i];
        const k = (t - a[0]) / (b[0] - a[0]);
        out[0] = a[1][0] + (b[1][0] - a[1][0]) * k;
        out[1] = a[1][1] + (b[1][1] - a[1][1]) * k;
        out[2] = a[1][2] + (b[1][2] - a[1][2]) * k;
        out[3] = a[2] + (b[2] - a[2]) * k;
        return out;
      }
    }
    return out;
  };
}

/**
 * 由"主色 → 亮色 → 白"构造一条适合能量类特效的色带
 * hot: 0 表示暗部为偏暗的主色，1 表示暗部直接透明
 */
export function energyRamp(main, core = '#ffffff', dark = 0.35) {
  const m = hex(main), c = hex(core);
  return ramp([
    [0, scale(m, dark), 0],
    [0.25, m, 0.75],
    [0.6, mix(m, c, 0.55), 1],
    [1, c, 1],
  ]);
}

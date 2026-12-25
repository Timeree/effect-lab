// 浮点像素画布：所有绘制都在"单位坐标"里进行
//   · 原点 (0,0) 在画面中心，x 向右、y 向下
//   · 画面长边对应 [-1, 1]（方形画面即 x,y ∈ [-1,1]）
//   · 半径 / 线宽同样以"半边长"为单位，因此特效与分辨率、缩放无关
// 缓冲为预乘 RGBA 浮点：add* 为加色（发光），over* 为普通覆盖。
import { bayer, smoothstep, sdSegment } from './util.js';
import { noise3 } from './noise.js';
import { hex } from './color.js';

/** 颜色参数既接受 [r,g,b] 数组，也接受 '#rrggbb' 字符串 */
const rgb = (c) => (typeof c === 'string' ? hex(c) : c);

export class Surface {
  constructor(w, h, zoom = 1) {
    this.w = w;
    this.h = h;
    this.data = new Float32Array(w * h * 4);
    this.heat = null; // 可选的标量场（热度），供 emit() 映射成颜色
    this._b1 = null;
    this._b2 = null;
    this._bRow = null;
    this.setZoom(zoom);
  }

  setZoom(z) {
    this.zoom = z;
    this.unit = (Math.max(this.w, this.h) / 2) * z; // 每单位对应的像素数
    this.cx = this.w / 2;
    this.cy = this.h / 2;
  }

  clear() {
    this.data.fill(0);
    if (this.heat) this.heat.fill(0);
  }

  /** 单位坐标 → 像素坐标 */
  X(x) { return this.cx + x * this.unit; }
  Y(y) { return this.cy + y * this.unit; }

  // ---------- 像素级操作（px, py 为整数像素坐标） ----------

  addPx(px, py, r, g, b, a = 1) {
    if (px < 0 || py < 0 || px >= this.w || py >= this.h) return;
    const i = (py * this.w + px) * 4, d = this.data;
    d[i] += r * a; d[i + 1] += g * a; d[i + 2] += b * a;
    d[i + 3] += a * (1 - d[i + 3]);
  }

  overPx(px, py, r, g, b, a = 1) {
    if (px < 0 || py < 0 || px >= this.w || py >= this.h) return;
    const i = (py * this.w + px) * 4, d = this.data, ia = 1 - a;
    d[i] = r * a + d[i] * ia; d[i + 1] = g * a + d[i + 1] * ia; d[i + 2] = b * a + d[i + 2] * ia;
    d[i + 3] = a + d[i + 3] * ia;
  }

  /** 像素级写入（additive 决定加色还是覆盖） */
  putPx(px, py, col, a, additive) {
    col = rgb(col);
    if (additive) this.addPx(px, py, col[0], col[1], col[2], a);
    else this.overPx(px, py, col[0], col[1], col[2], a);
  }

  /** 像素级压暗：把已有内容的颜色与透明度乘以 k（画裂纹、焦痕用） */
  mulPx(px, py, k) {
    if (px < 0 || py < 0 || px >= this.w || py >= this.h) return;
    const i = (py * this.w + px) * 4, d = this.data;
    d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; d[i + 3] *= k;
  }

  // ---------- 单位坐标基本图元 ----------

  add(x, y, col, a = 1) {
    col = rgb(col);
    this.addPx(Math.floor(this.X(x)), Math.floor(this.Y(y)), col[0], col[1], col[2], a);
  }

  over(x, y, col, a = 1) {
    col = rgb(col);
    this.overPx(Math.floor(this.X(x)), Math.floor(this.Y(y)), col[0], col[1], col[2], a);
  }

  /** 加色径向光晕：强度 = intensity * (1 - d/radius)^power，颜色与透明度同步缩放（淡出时不会发黑） */
  glow(x, y, radius, col, intensity = 1, power = 2) {
    col = rgb(col);
    const cx = this.X(x), cy = this.Y(y), R = radius * this.unit;
    if (R <= 0 || intensity <= 0) return;
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(this.w - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(this.h - 1, Math.ceil(cy + R));
    const ir = 1 / R, r = col[0], g = col[1], b = col[2];
    const pow2 = power === 2; // 最常用的情况用乘法，省掉逐像素 Math.pow
    for (let py = y0; py <= y1; py++) {
      const dy = py + 0.5 - cy;
      for (let px = x0; px <= x1; px++) {
        const dx = px + 0.5 - cx;
        const d = Math.sqrt(dx * dx + dy * dy) * ir;
        if (d >= 1) continue;
        let v;
        if (pow2) { const t = 1 - d; v = t * t; }
        else v = d <= 0 ? 1 : Math.pow(1 - d, power);
        this.addPx(px, py, r, g, b, v * intensity);
      }
    }
  }

  /** 实心圆：soft 为边缘柔化比例（0 = 硬边） */
  disc(x, y, radius, col, alpha = 1, soft = 0.2, additive = false) {
    col = rgb(col);
    const cx = this.X(x), cy = this.Y(y), R = radius * this.unit;
    if (R <= 0) return;
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(this.w - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(this.h - 1, Math.ceil(cy + R));
    const ir = 1 / R, inner = 1 - soft;
    for (let py = y0; py <= y1; py++) {
      const dy = py + 0.5 - cy;
      for (let px = x0; px <= x1; px++) {
        const dx = px + 0.5 - cx;
        const d = Math.sqrt(dx * dx + dy * dy) * ir;
        if (d >= 1) continue;
        const v = soft > 0 && d > inner ? smoothstep(1, inner, d) : 1;
        this.putPx(px, py, col, v * alpha, additive);
      }
    }
  }

  /** 旋转椭圆：rx/ry 为水平/垂直半径，rotation 为弧度；soft 为边缘柔化比例 */
  ellipse(x, y, rx, ry, col, alpha = 1, soft = 0.2, additive = false, rotation = 0) {
    col = rgb(col);
    const cx = this.X(x), cy = this.Y(y);
    const a = Math.max(0, rx) * this.unit, b = Math.max(0, ry) * this.unit;
    if (a <= 0 || b <= 0 || alpha <= 0) return;
    const c = Math.cos(rotation), sn = Math.sin(rotation);
    const ex = Math.sqrt(a * a * c * c + b * b * sn * sn);
    const ey = Math.sqrt(a * a * sn * sn + b * b * c * c);
    const x0 = Math.max(0, Math.floor(cx - ex)), x1 = Math.min(this.w - 1, Math.ceil(cx + ex));
    const y0 = Math.max(0, Math.floor(cy - ey)), y1 = Math.min(this.h - 1, Math.ceil(cy + ey));
    const inner = 1 - Math.max(0, Math.min(1, soft));
    for (let py = y0; py <= y1; py++) {
      const dy = py + 0.5 - cy;
      for (let px = x0; px <= x1; px++) {
        const dx = px + 0.5 - cx;
        const u = (dx * c + dy * sn) / a;
        const v = (dy * c - dx * sn) / b;
        const d = Math.sqrt(u * u + v * v);
        if (d >= 1) continue;
        const edge = soft > 0 && d > inner ? smoothstep(1, inner, d) : 1;
        this.putPx(px, py, col, edge * alpha, additive);
      }
    }
  }

  /** 圆环：radius 为中心半径，width 为环宽，soft 为环内柔化比例（1 = 完全平滑） */
  ring(x, y, radius, width, col, alpha = 1, soft = 1, additive = true) {
    this._band(x, y, radius, width, col, alpha, soft, additive);
  }

  /** 圆弧：a0→a1 为弧度（屏幕坐标，顺时针为正） */
  arc(x, y, radius, width, a0, a1, col, alpha = 1, soft = 0.6, additive = true) {
    this._band(x, y, radius, width, col, alpha, soft, additive, a0, a1 - a0);
  }

  // 逐行裁剪到外圆，跳过内圆空区。边界保守取整，仍由原距离公式决定覆盖率。
  _band(x, y, radius, width, col, alpha, soft, additive, a0, span) {
    col = rgb(col);
    const cx = this.X(x), cy = this.Y(y), R = radius * this.unit, hw = (width * this.unit) / 2;
    if (hw <= 0) return;
    const y0 = Math.max(0, Math.floor(cy - R - hw)), y1 = Math.min(this.h - 1, Math.ceil(cy + R + hw));
    const ihw = 1 / hw, outer2 = (R + hw) ** 2, inner2 = Math.max(0, R - hw) ** 2;
    for (let py = y0; py <= y1; py++) {
      const dy = py + 0.5 - cy;
      if (dy * dy > outer2) continue;
      const outer = Math.sqrt(outer2 - dy * dy), inner = Math.sqrt(Math.max(0, inner2 - dy * dy));
      const x0 = Math.max(0, Math.floor(cx - outer)), x1 = Math.min(this.w - 1, Math.ceil(cx + outer));
      const skip = Math.max(x0, Math.ceil(cx - inner)), resume = Math.floor(cx + inner);
      for (let px = x0; px <= x1; px++) {
        if (px === skip && resume > px) {
          if (resume > x1) break;
          px = resume;
        }
        const dx = px + 0.5 - cx;
        const k = 1 - Math.abs(Math.sqrt(dx * dx + dy * dy) - R) * ihw;
        if (k <= 0) continue;
        if (a0 !== undefined) {
          let da = (Math.atan2(dy, dx) - a0) % (2 * Math.PI);
          if (da < 0) da += 2 * Math.PI;
          if (da > span) continue;
        }
        const v = soft > 0 ? smoothstep(0, soft, k) : 1;
        this.putPx(px, py, col, v * alpha, additive);
      }
    }
  }

  /**
   * 胶囊线段：width 为线宽；tail > 0 时沿起点→终点方向渐隐（拖尾）
   * 返回线段长度（单位坐标），便于调用方做粒子拉伸
   */
  line(x0, y0, x1, y1, width, col, alpha = 1, additive = false, tail = 0, soft = 0.5) {
    col = rgb(col);
    const ax = this.X(x0), ay = this.Y(y0), bx = this.X(x1), by = this.Y(y1);
    const hw = (width * this.unit) / 2;
    if (hw <= 0) return;
    const pad = hw + 1;
    const minX = Math.max(0, Math.floor(Math.min(ax, bx) - pad)), maxX = Math.min(this.w - 1, Math.ceil(Math.max(ax, bx) + pad));
    const minY = Math.max(0, Math.floor(Math.min(ay, by) - pad)), maxY = Math.min(this.h - 1, Math.ceil(Math.max(ay, by) + pad));
    const seg = [0, 0], ihw = 1 / hw;
    // 长斜线的矩形包围盒大半为空。用无限长带的水平截距裁到胶囊两端的包围盒内。
    const clip = maxX - minX > 12 && Math.abs(by - ay) > 8;
    const slope = clip ? (bx - ax) / (by - ay) : 0;
    const reach = hw * Math.sqrt(1 + slope * slope);
    for (let py = minY; py <= maxY; py++) {
      const mid = ax + (py + 0.5 - ay) * slope;
      const left = clip ? Math.max(minX, Math.floor(mid - reach)) : minX;
      const right = clip ? Math.min(maxX, Math.ceil(mid + reach)) : maxX;
      for (let px = left; px <= right; px++) {
        sdSegment(px + 0.5, py + 0.5, ax, ay, bx, by, seg);
        const k = 1 - seg[0] * ihw;
        if (k <= 0) continue;
        const v = soft > 0 ? smoothstep(0, soft, k) : 1;
        const a = v * alpha * (tail > 0 ? 1 - tail * seg[1] : 1);
        this.putPx(px, py, col, a, additive);
      }
    }
  }

  /** 连续折线；points 为 [[x,y], ...]，closed 闭合，发光线在节点处会自然叠亮 */
  polyline(points, width, col, alpha = 1, additive = false, closed = false, soft = 0.5) {
    if (!points || points.length < 2 || width <= 0 || alpha <= 0) return;
    col = rgb(col);
    const count = closed ? points.length : points.length - 1;
    for (let i = 0; i < count; i++) {
      const a = points[i], b = points[(i + 1) % points.length];
      this.line(a[0], a[1], b[0], b[1], width, col, alpha, additive, 0, soft);
    }
  }

  /** 轴对齐矩形（x,y 为中心，w,h 为尺寸） */
  rect(x, y, w, h, col, alpha = 1, additive = false) {
    col = rgb(col);
    const x0 = Math.max(0, Math.floor(this.X(x - w / 2))), x1 = Math.min(this.w - 1, Math.ceil(this.X(x + w / 2)) - 1);
    const y0 = Math.max(0, Math.floor(this.Y(y - h / 2))), y1 = Math.min(this.h - 1, Math.ceil(this.Y(y + h / 2)) - 1);
    for (let py = y0; py <= y1; py++) {
      for (let px = x0; px <= x1; px++) this.putPx(px, py, col, alpha, additive);
    }
  }

  /** 十字星芒（闪光 / 星光），size 为芒长，thin 为芒宽比例（低分辨率下保证至少约 2 像素宽） */
  glint(x, y, size, col, alpha = 1, rot = 0, thin = 0.1) {
    col = rgb(col);
    const cx = this.X(x), cy = this.Y(y), S = size * this.unit;
    if (S <= 0) return;
    const c = Math.cos(rot), sn = Math.sin(rot);
    const hw = Math.max(S * thin, 1.25), ih = 1 / hw, is = 1 / S;
    const x0 = Math.max(0, Math.floor(cx - S)), x1 = Math.min(this.w - 1, Math.ceil(cx + S));
    const y0 = Math.max(0, Math.floor(cy - S)), y1 = Math.min(this.h - 1, Math.ceil(cy + S));
    for (let py = y0; py <= y1; py++) {
      const dy = py + 0.5 - cy;
      for (let px = x0; px <= x1; px++) {
        const dx = px + 0.5 - cx;
        const up = Math.abs(dx * c + dy * sn), vp = Math.abs(dy * c - dx * sn);
        const u = up * is, v = vp * is;
        if (u >= 1 && v >= 1) continue;
        let k = 0;
        if (u < 1) {
          const ac = 1 - vp * ih;
          if (ac > 0) k = Math.pow(1 - u, 1.5) * smoothstep(0, 0.6, ac);
        }
        if (v < 1) {
          const ac = 1 - up * ih;
          if (ac > 0) {
            const kk = Math.pow(1 - v, 1.5) * smoothstep(0, 0.6, ac);
            if (kk > k) k = kk;
          }
        }
        if (k > 0) this.addPx(px, py, col[0], col[1], col[2], k * alpha);
      }
    }
  }

  /** 实心三角形，顶点为 [x,y]。统一从上向下求交，像素中心左闭右开，共边只着色一次。 */
  triangle(a, b, c, col, alpha = 1, additive = false) {
    if (alpha <= 0) return;
    if (a[1] > b[1]) [a, b] = [b, a];
    if (b[1] > c[1]) [b, c] = [c, b];
    if (a[1] > b[1]) [a, b] = [b, a];
    const ax = this.X(a[0]), bx = this.X(b[0]), cx = this.X(c[0]);
    const ay = this.Y(a[1]), by = this.Y(b[1]), cy = this.Y(c[1]);
    const y0 = Math.max(0, Math.ceil(ay - 0.5)), y1 = Math.min(this.h, Math.ceil(cy - 0.5));
    if (y0 >= y1 || (bx - ax) * (cy - ay) === (cx - ax) * (by - ay)) return;
    col = rgb(col);
    const ac = (cx - ax) / (cy - ay);
    const ab = by > ay ? (bx - ax) / (by - ay) : 0;
    const bc = cy > by ? (cx - bx) / (cy - by) : 0;
    for (let py = y0; py < y1; py++) {
      const y = py + 0.5, u = ax + (y - ay) * ac;
      const v = y < by ? ax + (y - ay) * ab : bx + (y - by) * bc;
      const left = Math.max(0, Math.ceil(Math.min(u, v) - 0.5));
      const right = Math.min(this.w, Math.ceil(Math.max(u, v) - 0.5));
      for (let px = left; px < right; px++) this.putPx(px, py, col, alpha, additive);
    }
  }

  /**
   * 烟团 / 云块：边缘被噪声打毛的圆团，用来做烟、尘、爆炸团块
   *   rough 边缘起伏程度（0 = 正圆），seed 形状种子，soft 边缘柔化比例
   */
  puff(x, y, radius, col, alpha = 1, rough = 0.35, seed = 0, soft = 0.25, additive = false) {
    col = rgb(col);
    const cx = this.X(x), cy = this.Y(y), R = radius * this.unit;
    if (R <= 0) return;
    const x0 = Math.max(0, Math.floor(cx - R * (1 + rough))), x1 = Math.min(this.w - 1, Math.ceil(cx + R * (1 + rough)));
    const y0 = Math.max(0, Math.floor(cy - R * (1 + rough))), y1 = Math.min(this.h - 1, Math.ceil(cy + R * (1 + rough)));
    const ir = 1 / R, inner = 1 - soft;
    for (let py = y0; py <= y1; py++) {
      const dy = py + 0.5 - cy;
      for (let px = x0; px <= x1; px++) {
        const dx = px + 0.5 - cx;
        const d = Math.sqrt(dx * dx + dy * dy) * ir;
        if (d >= 1 + rough) continue;
        let dd = d;
        if (rough > 0 && d > 0.001) {
          const a = Math.atan2(dy, dx);
          dd = d / (1 + rough * (noise3(Math.cos(a) * 1.6 + seed * 7.31, Math.sin(a) * 1.6 + seed * 3.17, seed * 1.7) * 2 - 1));
        }
        if (dd >= 1) continue;
        const v = soft > 0 && dd > inner ? smoothstep(1, inner, dd) : 1;
        this.putPx(px, py, col, v * alpha, additive);
      }
    }
  }

  // ---------- 标量场 ----------

  /** 取得（必要时创建）标量场 Float32Array，下标为 py * w + px */
  field() {
    if (!this.heat) this.heat = new Float32Array(this.w * this.h);
    return this.heat;
  }

  /** 清空热度层，保留已绘制的 RGBA，用于同一帧内给不同标量场分别上色。 */
  clearHeat() {
    if (this.heat) this.heat.fill(0);
  }

  /** 像素级累加标量场 */
  heatPx(px, py, k) {
    if (px < 0 || py < 0 || px >= this.w || py >= this.h) return;
    this.field()[py * this.w + px] += k;
  }

  /** 向标量场累加一个径向衰减的量 */
  heatGlow(x, y, radius, amount, power = 2) {
    const H = this.field();
    const cx = this.X(x), cy = this.Y(y), R = radius * this.unit;
    if (R <= 0) return;
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(this.w - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(this.h - 1, Math.ceil(cy + R));
    const ir = 1 / R;
    for (let py = y0; py <= y1; py++) {
      const dy = py + 0.5 - cy;
      for (let px = x0; px <= x1; px++) {
        const dx = px + 0.5 - cx;
        const d = Math.sqrt(dx * dx + dy * dy) * ir;
        if (d >= 1) continue;
        H[py * this.w + px] += amount * Math.pow(1 - d, power);
      }
    }
  }

  /** 把热度场按色带映射成颜色：rampFn(heat) → [r,g,b,a] */
  emit(rampFn, additive = false, gain = 1) {
    const H = this.heat;
    if (!H) return;
    const col = [0, 0, 0, 0], w = this.w, h = this.h;
    for (let py = 0; py < h; py++) {
      for (let px = 0; px < w; px++) {
        const v = H[py * w + px];
        if (v <= 0.004) continue;
        rampFn(v * gain, col);
        this.putPx(px, py, col, col[3], additive);
      }
    }
  }

  // ---------- 遍历 ----------

  /** 遍历全部像素：fn(x, y, px, py)，x/y 为像素中心的单位坐标 */
  each(fn) {
    const w = this.w, h = this.h, iu = 1 / this.unit;
    for (let py = 0; py < h; py++) {
      const y = (py + 0.5 - this.cy) * iu;
      for (let px = 0; px < w; px++) {
        fn((px + 0.5 - this.cx) * iu, y, px, py);
      }
    }
  }

  /** 遍历以 (x,y) 为中心、半径 r 的包围盒内的像素 */
  eachIn(x, y, r, fn) {
    const cx = this.X(x), cy = this.Y(y), R = r * this.unit, iu = 1 / this.unit;
    const x0 = Math.max(0, Math.floor(cx - R)), x1 = Math.min(this.w - 1, Math.ceil(cx + R));
    const y0 = Math.max(0, Math.floor(cy - R)), y1 = Math.min(this.h - 1, Math.ceil(cy + R));
    for (let py = y0; py <= y1; py++) {
      const yy = (py + 0.5 - this.cy) * iu;
      for (let px = x0; px <= x1; px++) fn((px + 0.5 - this.cx) * iu, yy, px, py);
    }
  }

  // ---------- 后期 ----------

  /** 泛光：把模糊后的画面按 strength 叠回自身；半径限制在画布尺度内，参数必须有限 */
  bloom(radius, strength) {
    const { w, h, data } = this;
    if (!Number.isFinite(radius) || !Number.isFinite(strength)) throw new RangeError('泛光半径和强度必须是有限数');
    // 超过画布长边后只是重复边缘采样，不再增加空间细节；限制窗口也避免无界循环。
    const r = Math.min(Math.max(1, Math.round(radius)), Math.max(w, h));
    const n = w * h * 4;
    if (!this._b1) {
      this._b1 = new Float32Array(n);
      this._b2 = new Float32Array(n);
      this._bRow = new Float64Array(w * 4); // 纵向各列的 RGBA 滑窗和，保留 JS Number 精度
    }
    boxH(data, this._b1, w, h, r);
    boxV(this._b1, this._b2, w, h, r, this._bRow);
    boxH(this._b2, this._b1, w, h, r);
    boxV(this._b1, this._b2, w, h, r, this._bRow);
    const b = this._b2;
    for (let i = 0; i < n; i++) data[i] += b[i] * strength;
  }
}

// 横纵滑窗都先算进出样本之差，再加到窗口和上；改变运算顺序会影响浮点舍入。
function boxH(src, dst, w, h, r) {
  const k = 1 / (r + r + 1);
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    let red = 0, green = 0, blue = 0, alpha = 0;
    for (let i = -r; i <= r; i++) {
      const j = row + Math.min(w - 1, Math.max(0, i)) * 4;
      red += src[j]; green += src[j + 1]; blue += src[j + 2]; alpha += src[j + 3];
    }
    for (let x = 0; x < w; x++) {
      const j = row + x * 4;
      dst[j] = red * k; dst[j + 1] = green * k; dst[j + 2] = blue * k; dst[j + 3] = alpha * k;
      const add = row + Math.min(w - 1, x + r + 1) * 4;
      const sub = row + Math.max(0, x - r) * 4;
      red += src[add] - src[sub];
      green += src[add + 1] - src[sub + 1];
      blue += src[add + 2] - src[sub + 2];
      alpha += src[add + 3] - src[sub + 3];
    }
  }
}

function boxV(src, dst, w, h, r, acc) {
  const k = 1 / (r + r + 1), stride = w * 4;
  // 整行推进所有列的窗口，连续读写，避免按列跨行访问。
  acc.fill(0);
  for (let i = -r; i <= r; i++) {
    const row = Math.min(h - 1, Math.max(0, i)) * stride;
    for (let j = 0; j < stride; j++) acc[j] += src[row + j];
  }
  for (let y = 0; y < h; y++) {
    const row = y * stride;
    const add = Math.min(h - 1, y + r + 1) * stride;
    const sub = Math.max(0, y - r) * stride;
    for (let j = 0; j < stride; j++) {
      dst[row + j] = acc[j] * k;
      acc[j] += src[add + j] - src[sub + j];
    }
  }
}

/**
 * 浮点缓冲 → 8 位 RGBA（直通 alpha，可直接写入 ImageData 或编码 PNG）
 *   levels : 颜色与透明度的量化级数（越少越"像素风"）
 *   dither : 0..1，量化时使用 4x4 Bayer 有序抖动的强度
 */
export function toRGBA8(s, post, out) {
  const { w, h, data } = s;
  const L = Math.max(2, post.levels | 0);
  const lm = L - 1, inv = 255 / lm, dith = post.dither || 0;
  const AL = Math.max(2, (post.alphaLevels | 0) || L);
  const alm = AL - 1, ainv = 255 / alm;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let a = data[i + 3];
      if (!(a > 0.004)) { out[i] = out[i + 1] = out[i + 2] = out[i + 3] = 0; continue; }
      if (a > 1) a = 1;
      const ia = 1 / a;
      const b = (bayer(x, y) - 0.5) * dith;
      for (let c = 0; c < 3; c++) {
        let v = data[i + c] * ia;
        v = v < 0 ? 0 : v > 1 ? 1 : v;
        let k = Math.floor(v * lm + 0.5 + b);
        k = k < 0 ? 0 : k > lm ? lm : k;
        out[i + c] = (k * inv + 0.5) | 0;
      }
      let ka = Math.floor(a * alm + 0.5 + b);
      ka = ka < 0 ? 0 : ka > alm ? alm : ka;
      out[i + 3] = (ka * ainv + 0.5) | 0;
    }
  }
  return out;
}

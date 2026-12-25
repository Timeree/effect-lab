// 特效定义与实例
//
// 一个特效就是一个纯数据 + 两个函数的模块（见 src/effects/*）：
//   init(c)    可选：用 c.rng 预生成粒子等只与种子有关的数据
//   render(c)  必需：把 t ∈ [0,1] 这一帧画到 c.s（Surface）上
// render 只依赖 (种子, 参数, t)，不保存任何跨帧状态，
// 因此任意一帧都可以单独渲染 —— 预览拖动、逐帧导出都天然成立。
import { RNG, hashString, hash32 } from './rng.js';
import { makeNoise } from './noise.js';
import { Surface, toRGBA8 } from './surface.js';
import { hex } from './color.js';

export const ADVANCED_KEYS = ['seed', 'size', 'zoom', 'frames', 'speed', 'repeat', 'loop', 'scale', 'levels', 'alphaLevels', 'dither', 'bloom'];

// 自动取景：量测特效实际画到多远，必要时把画面拉远，避免内容在画面边缘被截成方形
const FIT_ZOOM = 0.3; // 探针视野 ≈ ±3.3，足以看到大幅超出画面的内容
const FIT_MAX = 2; // 最多拉远到 2 倍，确保冲击波这类大范围内容也能完整入画
const FIT_MARGIN = 1.12; // 留一点边（含泛光的扩散），防止量化后仍被切到
const FIT_ALPHA = 0.02; // 低于此透明度的像素视为不可见（忽略极淡的光晕尾巴）
const FIT_PROBE = 40; // 探针长边像素数（越小量测越快）
const FIT_FRAMES = 4; // 探针最多采样几帧
let FIT_PROBING = false; // 防止量测时递归再次量测
const FIT_CACHE = new Map(); // 同一组参数只需量测一次
const MAX_RENDER_BYTES = 128 * 1024 * 1024; // 单帧和整张图集的 RGBA8 输出缓冲上限：128 MiB
/** 一次性爆发型分类播完一轮后停在末帧的秒数（开火/闪光很短，爆炸/冲击波留长一点） */
const HOLD_BY_CATEGORY = { flash: 0.2, muzzle: 0.2, explosion: 1, shockwave: 1 };

/** 高级参数的取值范围（网页面板与校验共用） */
export const ADVANCED_SCHEMA = [
  { key: 'seed', label: '种子', type: 'int', min: 0, max: 99999, step: 1, hint: '相同种子逐帧可复现' },
  { key: 'size', label: '尺寸', type: 'range', min: 16, max: 256, step: 8, hint: '单帧长边像素数' },
  { key: 'zoom', label: '缩放', type: 'range', min: 0.25, max: 2, step: 0.05, hint: '特效在画面中的大小' },
  { key: 'frames', label: '帧数', type: 'int', min: 2, max: 30, step: 1, hint: '一个循环的帧数，越多越流畅（总时长不变）' },
  { key: 'speed', label: '速度', type: 'range', min: 0.25, max: 4, step: 0.05, hint: '播放速度倍率' },
  { key: 'repeat', label: '重复', type: 'int', min: 1, max: 8, step: 1, hint: '导出图集中循环的次数' },
  { key: 'loop', label: '循环', type: 'bool', hint: '首尾是否无缝衔接' },
  { key: 'scale', label: '导出放大', type: 'int', min: 1, max: 8, step: 1, hint: '导出 PNG 时每个像素放大几倍' },
  { key: 'levels', label: '色阶', type: 'int', min: 2, max: 32, step: 1, hint: '颜色量化级数，越少越像像素画' },
  { key: 'alphaLevels', label: '透明色阶', type: 'int', min: 0, max: 16, step: 1, hint: '透明度量化级数，0 表示与色阶相同；2 为硬边' },
  { key: 'dither', label: '抖动', type: 'range', min: 0, max: 1, step: 0.01, hint: '色阶之间的有序抖动' },
  { key: 'bloom', label: '泛光', type: 'range', min: 0, max: 1, step: 0.01, hint: '柔和辉光强度' },
];

/** 按长边算出单帧尺寸，允许列表在创建特效实例之前确定画布大小。 */
export function frameSize(def, size) {
  const [aw, ah] = def.aspect;
  const m = Math.max(aw, ah);
  return { w: Math.max(4, Math.round(size * aw / m)), h: Math.max(4, Math.round(size * ah / m)) };
}

/** 按最终输出尺寸校验，必须在渲染和分配像素缓冲前调用。 */
function scaledLayout(inst, scale, sheet = false) {
  if (!Number.isFinite(scale)) throw new RangeError('放大倍数 scale 必须是有限数');
  const k = Math.max(1, Math.round(scale));
  const fw = inst.w * k, h = inst.h * k;
  const w = sheet ? fw * inst.total : fw, bytes = w * h * 4;
  const label = sheet ? '图集' : '单帧';
  if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || !Number.isSafeInteger(bytes)) {
    throw new RangeError(`${label}尺寸或字节数超出安全整数范围：${w}×${h}，${bytes} bytes`);
  }
  if (bytes > MAX_RENDER_BYTES) {
    const method = sheet ? 'renderSheet' : 'renderFrameScaled';
    throw new RangeError(`${label}尺寸 ${w}×${h} 需要 ${bytes} bytes，超过 ${method} 上限 ${MAX_RENDER_BYTES} bytes`);
  }
  return { k, fw, w, h, bytes };
}

/** 把一帧最近邻放大后写入目标缓冲；逐源行扩展，避免按输出像素反复除法取样。 */
function blitScaledFrame(src, sw, sh, scale, dst, dstW, dstX = 0) {
  const rowBytes = sw * scale * 4;
  if (scale === 1) {
    if (dstW === sw) { dst.set(src); return; }
    for (let y = 0; y < sh; y++) {
      dst.set(src.subarray(y * sw * 4, (y + 1) * sw * 4), (y * dstW + dstX) * 4);
    }
    return;
  }

  // 每行直接写入目标，再向下复制，复用目标时也无需临时行缓冲。
  for (let y = 0; y < sh; y++) {
    const srcRow = y * sw * 4, row = (y * scale * dstW + dstX) * 4;
    for (let x = 0; x < sw; x++) {
      const si = srcRow + x * 4, r = src[si], g = src[si + 1], b = src[si + 2], a = src[si + 3];
      const dx = row + x * scale * 4;
      for (let k = 0; k < scale; k++) {
        const di = dx + k * 4;
        dst[di] = r; dst[di + 1] = g; dst[di + 2] = b; dst[di + 3] = a;
      }
    }
    for (let ky = 1; ky < scale; ky++) {
      dst.copyWithin(row + ky * dstW * 4, row, row + rowBytes);
    }
  }
}

/** 校验并补全特效定义 */
export function defineEffect(def) {
  if (!def || !def.id || !def.name || !def.category) throw new Error('特效定义缺少 id / name / category');
  if (typeof def.render !== 'function') throw new Error(`特效 ${def.id} 缺少 render`);
  def.params = def.params || {};
  def.schema = def.schema || [];
  if (!Number.isFinite(def.fps || 12) || (def.fps || 12) <= 0) throw new Error(`特效 ${def.id} 的 fps 必须大于 0`);
  const schemaKeys = new Set();
  for (const f of def.schema) {
    if (!f.key || schemaKeys.has(f.key)) throw new Error(`特效 ${def.id} 的参数 key 缺失或重复：${f.key || '(空)'}`);
    schemaKeys.add(f.key);
    if (!(f.key in def.params)) throw new Error(`特效 ${def.id} 的参数 ${f.key} 没有默认值`);
    if (!f.label) throw new Error(`特效 ${def.id} 的参数 ${f.key} 缺少 label`);
    const value = def.params[f.key];
    if ((f.type === 'range' || f.type === 'int') && (!Number.isFinite(value) || value < f.min || value > f.max)) {
      throw new Error(`特效 ${def.id} 的参数 ${f.key} 默认值超出范围`);
    }
    if (f.type === 'int' && !Number.isInteger(value)) throw new Error(`特效 ${def.id} 的参数 ${f.key} 默认值必须为整数`);
    if (f.type === 'color' && (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value))) {
      throw new Error(`特效 ${def.id} 的参数 ${f.key} 默认颜色必须是 #rrggbb`);
    }
    if (f.type === 'select' && (!Array.isArray(f.options) || !f.options.some(([option]) => option === value))) {
      throw new Error(`特效 ${def.id} 的参数 ${f.key} 默认值不在选项中`);
    }
  }
  for (const key of Object.keys(def.params)) {
    if (!schemaKeys.has(key)) throw new Error(`特效 ${def.id} 的参数 ${key} 缺少 schema`);
  }
  def.fps = def.fps || 12;
  def.aspect = def.aspect || [1, 1];
  def.loop = !!def.loop;
  def.post = { levels: 8, dither: 0.5, bloom: 0, ...(def.post || {}) };
  // 播完一轮后在末帧停留的秒数：开火、闪光留 0.2 秒，爆炸、冲击波留 1 秒，
  // 其余连续型特效（光效、护盾、弹道、循环环境效果）直接接上下一轮，不停顿
  if (def.hold === undefined) def.hold = def.loop ? 0 : (HOLD_BY_CATEGORY[def.category] || 0);
  for (const k of Object.keys(def.params)) {
    if (ADVANCED_KEYS.includes(k)) throw new Error(`特效 ${def.id} 的参数名 ${k} 与高级参数冲突，请换一个名字`);
  }
  return def;
}

/** 渲染上下文：特效与框架之间唯一的接口 */
class Context {
  constructor(inst) {
    this.inst = inst;
    this.s = inst.surface;
    this.p = inst.p;
    this.w = inst.w;
    this.h = inst.h;
    this.aim = inst.aim;
    this.rng = new RNG(inst.seed ^ hashString(inst.def.id));
    this.noise = makeNoise(this.rng.seed);
    this._colors = new Map();
    this.t = 0;
    this.frame = 0;
    this.frames = inst.frames;
    this.time = 0;
  }

  /** 读取颜色参数（带缓存） */
  color(key) {
    let c = this._colors.get(key);
    if (!c) { c = hex(this.p[key]); this._colors.set(key, c); }
    return c;
  }

  /** 派生随机流 */
  fork(label) { return this.rng.fork(label); }

  /** 第 k 段的随机流：闪电、闪烁这类"隔几帧重新随机"的特效用 */
  rngAt(k) { return new RNG(hash32(this.rng.seed, k | 0)); }

  /** 交互方向：未激活时返回参数里的角度（度） */
  angle(key = 'angle') {
    return this.aim.active ? this.aim.angle : ((this.p[key] || 0) * Math.PI) / 180;
  }

  /** 交互点：未激活时返回参数里的坐标 */
  point(xKey = 'x', yKey = 'y') {
    return this.aim.active ? [this.aim.x, this.aim.y] : [this.p[xKey] || 0, this.p[yKey] || 0];
  }
}

export class EffectInstance {
  /**
   * @param def    defineEffect() 的返回值
   * @param params 特效专属参数 + 高级参数（seed/size/zoom/frames/speed/repeat/loop/scale/levels/dither/bloom）
   * @param opts   { fit: false } 可跳过自动取景量测（缩略图等场景，省掉昂贵的探针渲染）
   */
  constructor(def, params = {}, opts = {}) {
    this.def = def;
    this.opts = opts;
    this.p = { ...def.params };
    this.aim = { active: false, x: 0, y: 0, angle: 0 };
    this.configure(params);
  }

  /** 更新参数（任意子集），会按 schema 钳制取值并重新初始化 */
  configure(params = {}) {
    const def = this.def;
    // schema 映射只建一次（拖动滑杆时 configure 会被高频调用）
    const schemaMap = def._schemaMap || (def._schemaMap = new Map(def.schema.map((f) => [f.key, f])));
    for (const [k, v] of Object.entries(params)) {
      if (k in def.params) {
        const f = schemaMap.get(k);
        let val = v;
        if (f) {
          if (f.type === 'bool') val = !!v;
          else if (f.type === 'range' || f.type === 'int') {
            val = Number(v);
            if (!Number.isFinite(val)) val = def.params[k];
            if (f.min !== undefined) val = Math.max(f.min, val);
            if (f.max !== undefined) val = Math.min(f.max, val);
            if (f.type === 'int') val = Math.round(val);
          } else if (f.type === 'color') {
            val = typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v.toLowerCase() : def.params[k];
          } else if (f.type === 'select') {
            val = f.options.some(([option]) => option === v) ? v : def.params[k];
          }
        }
        this.p[k] = val;
      }
    }
    const A = (this.adv = { seed: 1, size: 64, zoom: 1, frames: def.frames || 12, speed: 1, repeat: 1, loop: def.loop, scale: 1, alphaLevels: 0, ...def.post, ...this.adv });
    for (const f of ADVANCED_SCHEMA) {
      if (params[f.key] === undefined) continue;
      let val = f.type === 'bool' ? !!params[f.key] : Number(params[f.key]);
      if (f.type !== 'bool' && !Number.isFinite(val)) continue;
      if (f.min !== undefined) val = Math.max(f.min, val);
      if (f.max !== undefined) val = Math.min(f.max, val);
      A[f.key] = f.type === 'int' ? Math.round(val) : val;
    }
    this._setup();
    return this;
  }

  _setup() {
    const A = this.adv, def = this.def;
    const { w, h } = frameSize(def, A.size);
    this.w = w;
    this.h = h;
    this.frames = Math.max(1, A.frames);
    this.repeat = Math.max(1, A.repeat);
    this.total = this.frames * this.repeat;
    this.loop = A.loop;
    // 帧数只影响采样密度：帧数越多越流畅，一轮的总时长保持不变
    const baseFrames = def.frames || 12;
    this.fps = def.fps * A.speed * (this.frames / baseFrames);
    this.seed = (A.seed | 0) >>> 0;
    this.hold = def.hold || 0;
    if (!this.surface || this.surface.w !== this.w || this.surface.h !== this.h) {
      this.surface = new Surface(this.w, this.h, A.zoom);
      this.out = { w: this.w, h: this.h, data: new Uint8ClampedArray(this.w * this.h * 4) };
    } else {
      this.surface.setZoom(A.zoom);
    }
    this.ctx = new Context(this);
    if (def.init) def.init(this.ctx);
    // 自动取景：内容超出画面时拉远视野，保证不会被截断（声明 bleed 的特效除外）
    // configure 也按输入配置查缓存：构图参数改变会重新测量，无关高级参数直接命中缓存。
    this.fit = this._measureFit();
    if (this.fit > 1) this.surface.setZoom(A.zoom / this.fit);
  }

  /**
   * 用缩小视野的探针渲染几帧，量出内容最远画到多少（单位坐标），
   * 返回需要把视野拉远的倍数；1 表示内容没有超出画面。
   * 声明 bleed 的特效（满屏闪光、横贯画面的光束、飞过画面的弹道等）不参与。
   */
  _measureFit() {
    const key = `${this.def.id}|${this.w}x${this.h}|${this.frames}|${this.loop ? 1 : 0}|${this.seed}|${this.adv.bloom}|${JSON.stringify(this.p)}`;
    // Global cache 会定期淘汰旧条目；当前实例的同一构图配置仍可直接复用，避免
    // 调整缩放、重复、量化等无关参数时因为淘汰而重新跑探针。
    if (this._fitKey === key && this.fit !== undefined) return this.fit;
    if (FIT_PROBING) return 1;
    if (this.def.bleed || (this.opts && this.opts.fit === false)) {
      this._fitKey = key;
      return 1;
    }
    const cached = FIT_CACHE.get(key);
    if (cached !== undefined) {
      this._fitKey = key;
      return cached;
    }
    const long = FIT_PROBE;
    const prop = Math.max(this.w, this.h);
    const pw = Math.max(8, Math.round((long * this.w) / prop));
    const ph = Math.max(8, Math.round((long * this.h) / prop));
    const ctx = this.ctx, prev = { s: ctx.s, w: ctx.w, h: ctx.h, t: ctx.t, frame: ctx.frame, time: ctx.time, aim: ctx.aim };
    const prevSurface = this.surface, prevAim = this.aim;
    let mx = 0, my = 0;
    FIT_PROBING = true;
    try {
      const probe = new Surface(pw, ph, FIT_ZOOM);
      this.surface = probe;
      // 取景缓存只对应静态参数，探针不能读写当前鼠标姿态。
      this.aim = ctx.aim = { active: false, x: 0, y: 0, angle: 0 };
      ctx.s = probe; ctx.w = pw; ctx.h = ph; ctx.frames = this.frames;
      const unit = probe.unit, d = probe.data;
      const bloomR = Math.max(1, Math.min(pw, ph) / 20), bloomK = this.adv.bloom;
      // 帧数不多时逐帧量测，帧数多时均匀采样（含首末帧），避免漏掉峰值帧
      const n = this.frames <= FIT_FRAMES ? this.frames : FIT_FRAMES;
      for (let k = 0; k < n; k++) {
        const f = n === 1 ? 0 : Math.round((k * (this.frames - 1)) / (n - 1));
        ctx.t = this.progress(f);
        ctx.frame = f;
        ctx.time = (ctx.t * this.frames) / this.fps;
        ctx.rng.s = ctx.rng.seed;
        probe.clear();
        this.def.render(ctx);
        if (bloomK > 0) probe.bloom(bloomR, bloomK); // 泛光会向外扩散，量测时一并计入
        // 这一帧已经铺到探针边缘 → 说明它本来就是满屏内容（如全屏闪光），跳过
        let touches = false;
        for (let px = 0; px < pw && !touches; px++) if (d[px * 4 + 3] > FIT_ALPHA || d[((ph - 1) * pw + px) * 4 + 3] > FIT_ALPHA) touches = true;
        for (let py = 0; py < ph && !touches; py++) if (d[(py * pw) * 4 + 3] > FIT_ALPHA || d[(py * pw + pw - 1) * 4 + 3] > FIT_ALPHA) touches = true;
        if (touches) continue;
        for (let py = 0; py < ph; py++) {
          for (let px = 0; px < pw; px++) {
            if (d[(py * pw + px) * 4 + 3] <= FIT_ALPHA) continue;
            const ux = Math.abs((px + 0.5 - pw / 2) / unit);
            const uy = Math.abs((py + 0.5 - ph / 2) / unit);
            if (ux > mx) mx = ux;
            if (uy > my) my = uy;
          }
        }
      }
    } finally {
      this.surface = prevSurface;
      this.aim = prevAim; ctx.aim = prev.aim;
      ctx.s = prev.s; ctx.w = prev.w; ctx.h = prev.h; ctx.t = prev.t; ctx.frame = prev.frame; ctx.time = prev.time;
      FIT_PROBING = false;
    }
    const ratioX = this.w / Math.max(this.w, this.h), ratioY = this.h / Math.max(this.w, this.h);
    const need = Math.max(mx / ratioX, my / ratioY) * FIT_MARGIN;
    const fit = Math.min(FIT_MAX, Math.max(1, need));
    if (FIT_CACHE.size > 400) FIT_CACHE.clear();
    FIT_CACHE.set(key, fit);
    this._fitKey = key;
    return fit;
  }

  /** 第 i 帧的归一化进度：循环特效不取到 1（保证首尾无缝），单次特效首帧 0、末帧 1 */
  progress(i) {
    const f = ((i % this.frames) + this.frames) % this.frames;
    return this.loop ? f / this.frames : this.frames > 1 ? f / (this.frames - 1) : 0;
  }

  /** 渲染第 i 帧（0..total-1），返回 { w, h, data }（RGBA8，data 为复用缓冲） */
  renderFrame(i) {
    const c = this.ctx, f = ((i % this.frames) + this.frames) % this.frames;
    const t = this.progress(i);
    c.t = t;
    c.frame = f;
    c.frames = this.frames;
    c.time = (t * this.frames) / this.fps;
    // 每帧重新从同一条随机流起点出发；init 或乱序渲染不会改变这一帧。
    c.rng.s = c.rng.seed;
    this.surface.clear();
    this.def.render(c);
    const post = this.adv;
    if (post.bloom > 0) this.surface.bloom(Math.max(1, Math.min(this.w, this.h) / 20), post.bloom);
    toRGBA8(this.surface, post, this.out.data);
    return this.out;
  }

  /** 独立持有某帧的像素；renderFrame() 的快速路径会复用缓冲，缓存/异步调用请用此方法 */
  snapshot(i) {
    const { w, h, data } = this.renderFrame(i);
    return { w, h, data: data.slice() };
  }

  /** 最近邻放大单帧；默认独立持有像素，可传入等长的 Uint8ClampedArray 复用。 */
  renderFrameScaled(i, scale = this.adv.scale, target = undefined) {
    const { k, w, h, bytes } = scaledLayout(this, scale);
    if (target !== undefined) {
      if (!(target instanceof Uint8ClampedArray)) throw new TypeError('target 必须是 Uint8ClampedArray');
      if (target.length !== bytes) throw new RangeError(`target 长度应为 ${bytes}（${w}×${h} RGBA8），实际为 ${target.length}`);
      if (target.buffer === this.out.data.buffer) throw new RangeError('target 不得与内部输出缓冲共用内存');
    }
    const fr = this.renderFrame(i);
    const data = target ?? new Uint8ClampedArray(bytes);
    blitScaledFrame(fr.data, fr.w, fr.h, k, data, w);
    return { w, h, data };
  }

  /** 渲染整张横向图集；scale 为每个像素的整数放大倍数，RGBA 缓冲超过 128 MiB 时抛出 RangeError。 */
  renderSheet(scale = this.adv.scale) {
    const { k, fw, w, h, bytes } = scaledLayout(this, scale, true);
    const data = new Uint8ClampedArray(bytes);
    for (let f = 0; f < this.frames; f++) {
      const fr = this.renderFrame(f).data;
      blitScaledFrame(fr, this.w, this.h, k, data, w, f * fw);
    }
    // renderFrame 按周期取模；在输出缓冲内逐行复制首个周期的 RGBA8 字节。
    if (this.repeat > 1) {
      const cycleBytes = fw * this.frames * 4;
      for (let y = 0; y < h; y++) {
        const row = y * w * 4;
        for (let r = 1; r < this.repeat; r++) data.copyWithin(row + r * cycleBytes, row, row + cycleBytes);
      }
    }
    return { w, h, data };
  }

  /** 导出用元数据 */
  toJSON() {
    return {
      id: this.def.id,
      name: this.def.name,
      category: this.def.category,
      frameWidth: this.w,
      frameHeight: this.h,
      frames: this.total,
      cycleFrames: this.frames,
      repeat: this.repeat,
      fps: Math.round(this.fps * 100) / 100,
      loop: this.loop,
      scale: this.adv.scale,
      seed: this.adv.seed,
      blend: this.def.blend || 'normal',
      params: { ...this.p },
      advanced: { ...this.adv },
    };
  }
}

/** 便捷工厂 */
export function createEffect(def, params, opts) {
  return new EffectInstance(def, params, opts);
}

// 特效网格：缩略图卡片，懒加载 + 精灵表缓存 + 空闲预渲染。
//
// 性能要点：
//   · 屏幕内的卡片才播动画，且最多 maxAnim 张（默认 8，触屏 4）；
//   · 播放时只做 drawImage 贴精灵表，不再逐帧 renderFrame；
//   · 精灵表在后台一次性合成为一张大 ImageData，仅上传一次，避免逐帧 putImageData；
//   · 帧数多的特效做等距抽帧（上限 12 帧），缩略图看不出差别，成本却低一半；
//   · 预渲染跑在 requestIdleCallback 里，滚动 / 弹窗 / 页面隐藏时完全让路；
//   · 只读取 IntersectionObserver 回调里的位置数据来挑选动画卡，不做布局查询。
import { createEffect, CATEGORY_MAP } from '../core/index.js';
import { h } from './dom.js';

const THUMB = 96; // 缩略图渲染长边（桌面）
const THUMB_COARSE = 80; // 触屏设备略小，省内存也省 GPU
const THUMB_SLOW = 64; // 逐帧很重的特效再降一档
const MAX_SHEET_FRAMES = 12; // 精灵表最多抽这么多帧
const WARM = 240; // 视口外仅预热一帧海报的距离
const TICK_MS = 1000 / 30; // 缩略图目标帧率（贴图很便宜，30fps 更顺滑）
const BUDGET_MS = 12; // 每个空闲回调用于预渲染的时间预算（一张海报约 3~10ms，够做两三张）
const TICK_BUDGET = 6; // 单帧播放的时间预算
const SCROLL_QUIET = 130; // 滚动停下多久后恢复绘制
const MAX_ANIM = 30; // 同时播放动画的缩略图上限（只算屏幕内，贴图很便宜）
const PICK_MS = 120; // 挑选动画卡的最小间隔

/** 统计一帧里有多少不透明像素，用来给海报挑更有内容的帧 */
function coverage(data) {
  // 用"不透明像素的总量"而不是个数：更能代表这一帧里有多少看得见的内容
  let s = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 8) s += data[i];
  return s;
}

export class EffectList {
  /**
   * @param root 网格容器
   * @param opts { getParams, onOpen, isFav, onFav }
   */
  constructor(root, opts = {}) {
    this.root = root;
    this.getParams = opts.getParams || (() => ({}));
    this.onOpen = opts.onOpen || (() => {});
    this.isFav = opts.isFav || (() => false);
    this.onFav = opts.onFav || (() => {});

    this.rows = [];
    this.byId = new Map();
    this.vis = [];
    this.paused = false;
    this.motion = true;
    this.raf = 0;
    this.next = 0;
    this.lastTick = 0;
    this.cursor = 0;
    this.buildCursor = 0;
    this.pumpId = 0;
    this.pickId = 0;
    this.wakeId = 0;
    this.scrollUntil = 0;
    this.dirty = false;
    this.slowTicks = 0;
    this.reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    this.thumb = coarse ? THUMB_COARSE : THUMB;
    this.maxAnim = coarse ? 12 : MAX_ANIM;
    this.idle = window.requestIdleCallback
      ? (fn) => window.requestIdleCallback(fn, { timeout: 260 })
      : (fn) => setTimeout(fn, 24);
    // 不用 cancelIdleCallback：Chrome 里取消后同帧再排会整段延迟，宁可让到期的回调空跑一次
    this.cancelIdle = () => {};
    this.cardH = 220;

    // 近处（含预热距离）：负责生成静态海报与预渲染
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const r = e.target._row;
          if (r) r.visible = e.isIntersecting;
        }
        this._trim();
        this._kick();
        this._pumpSoon();
      },
      { rootMargin: `${WARM}px 0px` }
    );
    // 真正在屏幕内：只有这些卡片有机会播放动画
    this.animObserver = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const r = e.target._row;
          if (!r) continue;
          r.anim = e.isIntersecting;
          // 直接复用回调里的数据，避免再触发一次布局
          r.ratio = e.intersectionRatio || 0;
          r.top = e.boundingClientRect ? e.boundingClientRect.top : 0;
        }
        this._kick();
        this._pumpSoon();
      }
    );
    document.addEventListener('visibilitychange', () => { this._kick(); this._pumpSoon(); });
    window.addEventListener('scroll', () => {
      this.scrollUntil = performance.now() + SCROLL_QUIET;
      this._kick();
      // 停手后把预渲染重新唤醒（同时刷新要为哪些卡出海报）
      clearTimeout(this.wakeId);
      this.wakeId = setTimeout(() => {
        if (this.paused) return;
        this.dirty = true;
        this._pick();
        this._kick0();
        this._pump();
      }, SCROLL_QUIET + 20);
    }, { passive: true });
  }

  /** 重建网格（切换分类 / 搜索时调用） */
  setItems(defs) {
    for (const r of this.rows) {
      this.observer.unobserve(r.el);
      this.animObserver.unobserve(r.el);
    }
    if (this.pickId) { clearTimeout(this.pickId); this.pickId = 0; }
    this.rows = [];
    this.byId.clear();
    this.vis = [];
    this.cursor = 0;
    this.buildCursor = 0;

    if (!defs.length) {
      this.root.replaceChildren(h('div', { class: 'empty', text: '没有匹配的特效' }));
      this._kick();
      return;
    }

    const frag = document.createDocumentFragment();
    defs.forEach((def, i) => {
      const canvas = h('canvas');
      const cat = CATEGORY_MAP.get(def.category);
      const open = () => this.onOpen(def.id);
      const star = h('button', {
        class: 'card-fav' + (this.isFav(def.id) ? ' on' : ''),
        type: 'button',
        title: '收藏',
        'aria-label': '收藏',
        text: this.isFav(def.id) ? '★' : '☆',
        onclick: (e) => { e.stopPropagation(); this.onFav(def.id); },
      });
      const el = h('article', {
        class: 'card' + (i < 30 ? ' rise' : ''),
        tabindex: 0,
        'data-id': def.id,
        'aria-label': `${def.name}（${cat ? cat.name : def.category}）`,
        style: `--d:${i < 24 ? i * 12 : 0}ms`,
        onclick: open,
        onkeydown: (e) => {
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
        },
      },
        h('div', { class: 'card-thumb' }, canvas, star),
        h('div', { class: 'card-meta' },
          h('span', { class: 'card-name', text: def.name }),
          h('span', { class: 'card-sub' },
            cat ? h('span', { class: 'nav-dot', style: `background:${cat.color}` }) : null,
            def.id)));

      const r = {
        def, el, star, canvas, ctx: canvas.getContext('2d', { alpha: true }),
        inst: null, image: null, size: 0,
        // 精灵表：整段动画横向排开，播放时 drawImage 取样
        sheet: null, buf: null, steps: null, sheetDone: 0, sheetTotal: 0,
        poster: false, picked: false,
        frame: 0, acc: 0, hold: 0,
        visible: false, anim: false, ratio: 0, top: 0,
        slow: false, cost: 0,
        frameCov: null, steps0: null, posterFrame: undefined,
        holdAt: undefined, playRate: 0, playTotal: 0,
      };
      el._row = r;
      this.rows.push(r);
      this.byId.set(def.id, r);
      this.observer.observe(el);
      this.animObserver.observe(el);
      frag.append(el);
    });

    this.root.replaceChildren(frag);
    // 只量一次行高，之后挑选动画卡不再触发布局
    this.cardH = this.rows[0].el.offsetHeight || 220;
    this._kick();
    this._pump();
  }

  /** 视口外的行释放精灵表（画布保留最后一帧，滚回来不会白屏） */
  _trim() {
    for (const r of this.rows) {
      if (r.visible || r.picked || !r.sheet) continue;
      r.sheet = null;
      r.buf = null;
      r.steps = null;
      r.steps0 = null;
      r.frameCov = null;
      r.sheetDone = 0;
      r.sheetTotal = 0;
      r.playTotal = 0;
      r.playFrom = 0;
      r.frame = 0;
      r.acc = 0;
      r.hold = 0;
    }
  }

  /** 确保实例与画布尺寸就绪（不改动画布已有像素） */
  _ensure(r) {
    if (r.inst) return true;
    const size = r.slow ? THUMB_SLOW : this.thumb;
    r.inst = createEffect(r.def, { ...this.getParams(r.def.id), size }, { fit: false });
    r.size = size;
    const { w, h } = r.inst;
    if (r.canvas.width !== w || r.canvas.height !== h) {
      r.canvas.width = w;
      r.canvas.height = h;
      r.poster = false;
    }
    r.image = new ImageData(w, h);
    return true;
  }

  /** 渲染一帧到卡片画布，作为滚动中的静态海报 */
  _poster(r) {
    if (r.poster || !this._ensure(r)) return false;
    // 排队期间已经滚远的卡就不要浪费一次渲染了
    const b = r.el.getBoundingClientRect();
    if (b.bottom < -WARM || b.top > (window.innerHeight || 900) + WARM) return true;
    const t0 = performance.now();
    const inst = r.inst, n = inst.frames;
    // 候选帧等距取几张，选内容最多的一张当海报 —— 固定取 65% 会挑到
    // 已经散尽的空帧（闪光/爆炸类的缩略图几乎全黑），观感上就像"预览错了"
    const ks = n <= 4
      ? Array.from({ length: n }, (_, i) => i)
      : (inst.loop ? [0, 0.2, 0.4, 0.6, 0.8] : [0.15, 0.3, 0.45, 0.6, 0.8])
        .map((k) => Math.round((n - 1) * k));
    let bestC = -1, bestF = ks[0];
    for (const f of ks) {
      const fr = inst.renderFrame(f);
      const c = coverage(fr.data);
      if (c > bestC) { bestC = c; bestF = f; r.image.data.set(fr.data); }
      if (performance.now() - t0 > 9) break; // 贵的特效至少保住一张，不再多比较
    }
    r.ctx.putImageData(r.image, 0, 0);
    r.posterFrame = bestF;
    r.poster = true;
    this._adapt(r, performance.now() - t0);
    return true;
  }

  /** 建表：只分配一次大缓冲，逐帧渲染时直接写进去 */
  _beginSheet(r) {
    if (!r.inst && !this._ensure(r)) return false;
    if (r.buf) return true;
    const { w, h, frames } = r.inst;
    // 等距抽帧，末帧保留（单次特效的高潮在结尾）
    const count = Math.min(frames, MAX_SHEET_FRAMES);
    const steps = new Array(count);
    for (let i = 0; i < count; i++) steps[i] = Math.round((i * (frames - 1)) / Math.max(1, count - 1));
    if (w * count > 4096) return false; // 超过常见纹理上限就不做动画

    r.steps = steps;
    r.sheetTotal = count;
    r.sheetDone = 0;
    r.playTotal = count;
    r.playFrom = 0;
    r.steps0 = steps; // 建表完成后定播放范围时还要用
    r.playRate = (r.inst.fps * count) / Math.max(1, frames);
    r.buf = new ImageData(w * count, h);
    return true;
  }

  /** 把下一帧写进大缓冲；返回是否还有剩余帧 */
  _build(r) {
    if (!this._beginSheet(r)) return false;
    if (r.sheetDone >= r.sheetTotal) return false;
    if (!r.inst || !r.buf || !r.steps) return false;
    const t0 = performance.now();
    const i = r.sheetDone;
    const { w, h, data } = r.inst.renderFrame(r.steps[i]);
    const rowBytes = w * 4;
    const dst = r.buf.data;
    for (let y = 0; y < h; y++) {
      dst.set(data.subarray(y * rowBytes, y * rowBytes + rowBytes), (y * w * r.sheetTotal + i * w) * 4);
    }
    // 顺手记下这一帧的内容量：建完表就能知道尾部哪几帧其实已经散尽
    if (!r.frameCov) r.frameCov = new Float64Array(r.sheetTotal);
    r.frameCov[i] = coverage(data);
    r.sheetDone++;
    this._adapt(r, performance.now() - t0);

    if (r.sheetDone >= r.sheetTotal) {
      // 一次性上传整张表
      r.sheet = document.createElement('canvas');
      r.sheet.width = r.buf.width;
      r.sheet.height = r.buf.height;
      r.sheet.getContext('2d').putImageData(r.buf, 0, 0);
      r.buf = null;
      r.steps = null;
      this._finishSheet(r);
      // 从海报帧开始播，避免"好看的海报 → 突然跳到空帧"的闪烁
      r.frame = r.holdAt || 0;
      this._blit(r);
    }
    return r.sheetDone < r.sheetTotal;
  }

  /** 表建好后定播放范围：掐掉两端空帧，单次特效停在代表帧 */
  _finishSheet(r) {
    const cov = r.frameCov;
    const total = r.sheetTotal;
    let lo = 0, hi = total - 1; // hi 为开区间上界（含）
    if (cov) {
      let peak = 0;
      for (let i = 0; i < total; i++) if (cov[i] > peak) peak = cov[i];
      const eps = peak * 0.06;
      // 两端都裁：首帧为空时（如弧光斩 f0 是纯黑）循环回去会闪一下空白
      while (lo < hi && cov[lo] < eps) lo++;
      while (hi > lo && cov[hi] < eps) hi--;
    }
    r.playFrom = lo;
    r.playTotal = hi - lo + 1;

    // 停在内容最多（或最接近海报帧）的那一帧，别停在空画面上
    let best = lo;
    if (cov) for (let i = lo; i <= hi; i++) if (cov[i] > cov[best]) best = i;
    if (r.posterFrame !== undefined) {
      let bd = Infinity;
      for (let i = lo; i <= hi; i++) {
        const d = Math.abs(r.steps0[i] - r.posterFrame);
        if (d < bd) { bd = d; best = i; }
      }
    }
    r.holdAt = best;
    r.frameCov = null;
    r.steps0 = null;
  }

  /** 精灵表就绪后，把当前帧贴到画布 */
  _blit(r) {
    if (!r.sheet || !r.sheetDone) return;
    // 尺寸以精灵表为准：实例可能在降级后换过，按旧实例取源区域会越界
    const w = r.canvas.width, h = r.canvas.height;
    const f = Math.min(r.frame % r.sheetTotal, r.sheetDone - 1);
    // 精灵表帧是带透明度的，必须整块替换而不是叠加；
    // 用 copy 模式一次搞定，比 clearRect + drawImage 少一次全画布填充
    r.ctx.globalCompositeOperation = 'copy';
    r.ctx.drawImage(r.sheet, f * w, 0, w, h, 0, 0, w, h);
    r.ctx.globalCompositeOperation = 'source-over';
  }

  /** 单帧太贵就降一档分辨率重来 */
  _adapt(r, cost) {
    r.cost = r.cost ? r.cost * 0.7 + cost * 0.3 : cost;
    if (r.slow || r.cost <= 26) return;
    // 只把之后的重建降到小尺寸（下一轮 _ensure 生效）；
    // 这里若立刻丢实例，正在进行的精灵表就没有渲染器了
    r.slow = true;
  }

  _resetInst(r) {
    r.inst = null;
    r.image = null;
    r.sheet = null;
    r.buf = null;
    r.steps = null;
    r.sheetDone = 0;
    r.sheetTotal = 0;
    r.poster = false;
    r.posterFrame = undefined;
    r.holdAt = undefined;
    r.playRate = 0;
    r.size = 0;
    r.acc = 0;
    r.hold = 0;
    r.frame = 0;
    r.cost = 0;
  }

  /** 弹窗里改过参数后，同步这一行 */
  refresh(id) {
    const r = this.byId.get(id);
    if (!r) return;
    this._resetInst(r);
    r.slow = false;
    this._pump();
    if (r.visible) this._poster(r);
  }

  /** 更新某张卡片的收藏状态 */
  setFav(id, on) {
    const r = this.byId.get(id);
    if (!r) return;
    r.star.classList.toggle('on', !!on);
    r.star.textContent = on ? '★' : '☆';
  }

  pause() { this.paused = true; this._kick(); }
  resume() { this.paused = false; this._kick(); this._pump(); }

  /** 关闭后列表只保留静态帧，完全停止动画运算 */
  setMotion(on) {
    this.motion = !!on;
    this._kick();
    this._pump();
  }

  /**
   * 从「当前在屏幕内」的卡片里挑出最多 maxAnim 张播放动画。
   * 只用 IntersectionObserver 给的比例和位置排序，不读取布局。
   * 已入选的卡有滞回优势，滚动时不会频繁重建精灵表。
   */
  _pick() {
    const vh = window.innerHeight || 900;
    const mid = vh * 0.42;
    const cand = [];
    // 候选只有屏幕内的十几张，读一次位置只会触发一次布局
    for (const r of this.rows) {
      if (!r.anim) { r.picked = false; continue; }
      const b = r.el.getBoundingClientRect();
      cand.push({ r, d: Math.abs(b.top + b.height * 0.5 - mid) - (r.picked ? 70 : 0) });
    }
    cand.sort((a, b) => a.d - b.d);
    const n = Math.min(this.maxAnim, cand.length);
    const keep = new Set();
    for (let i = 0; i < n; i++) keep.add(cand[i].r);
    let changed = false;
    for (const r of this.rows) {
      const on = keep.has(r);
      if (on !== r.picked) changed = true;
      r.picked = on;
    }
    this.vis = this.rows.filter((r) => r.picked);
    // 新入选的卡立刻排队补表
    if (changed) this._pumpSoon();
  }

  _kick() {
    if (!this.paused && this.motion) {
      // 滚动时 IntersectionObserver 会连续回调，别每次都重算
      if (this.vis.length && performance.now() < this.scrollUntil) {
        // 用上次的结果继续播放，滚动停下后再重挑
        if (!this.pickId) {
          this.pickId = setTimeout(() => {
            this.pickId = 0;
            if (this.paused || !this.motion) return;
            this._pick();
            this._kick0();
          }, PICK_MS);
        }
      } else {
        this._pick();
      }
    } else {
      for (const r of this.rows) r.picked = false;
      this.vis = [];
    }
    // 刚进屏幕还没海报的卡立刻补一张：快滚时也不留白格
    this._posterNow();
    this._kick0();
  }

  /** 屏幕内还没海报的卡同步补画（限时限张），剩下的交给空闲队列 */
  _posterNow() {
    if (this.paused || !this.motion || document.hidden) return;
    const t0 = performance.now();
    const need = [];
    for (const r of this.rows) if (r.anim && !r.poster) need.push(r);
    if (need.length > 1) need.sort((a, b) => a.top - b.top);
    for (const r of need) {
      this._poster(r);
      if (performance.now() - t0 > 14) return;
    }
  }

  _kick0() {
    const need = !this.paused && !document.hidden && this.motion && this.vis.length > 0;
    if (need && !this.raf) {
      this.next = 0;
      this.raf = requestAnimationFrame((t) => this._tick(t));
    } else if (!need && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    if (this.paused && this.pumpId) {
      this.cancelIdle(this.pumpId);
      this.pumpId = 0;
    }
  }

  _schedule() {
    if (!this.paused && !document.hidden && this.motion && this.vis.length) {
      if (!this.raf) this.raf = requestAnimationFrame((t) => this._tick(t));
    } else {
      this.raf = 0;
    }
  }

  /** 空闲预渲染：海报优先，然后给入选的少量卡片补精灵表 */
  _pump() {
    if (this.paused || document.hidden || this.pumpId) return;
    this.pumpId = this.idle((dl) => {
      this.pumpId = 0;
      this._pumpStep();
    });
  }

  /** 滚动中请求预渲染：先记下来，等滚动停下再真正排队 */
  _pumpSoon() {
    this.dirty = true;
    this._pump();
  }

  _pumpStep() {
    if (this.paused || document.hidden) return;
    const scrolling = performance.now() < this.scrollUntil;
    this.dirty = false;

    const t0 = performance.now();
    let did = false, cut = false;
    const over = () => performance.now() - t0 > BUDGET_MS;

    // 1) 屏幕内先出海报，保证任何时刻都看不到白格（先排离视口中线最近的）
    const near = [];
    for (const r of this.rows) if (r.anim && !r.poster) near.push(r);
    if (near.length > 1) near.sort((a, b) => a.top - b.top);
    for (const r of near) {
      if (this._poster(r)) did = true;
      if (over()) { cut = true; break; }
    }
    // 2) 预热区海报：滚进视口时已经有画面（滚动中也要补，否则快滚会留下一片空白卡）
    if (!cut) {
      for (const r of this.rows) {
        if (r.anim || !r.visible || r.poster) continue;
        if (this._poster(r)) did = true;
        if (over()) { cut = true; break; }
      }
    }

    // 3) 只给入选的少量卡片补精灵表，屏幕外的卡绝不参与运算；
    //    滚动中先不建表，把算力让给海报和滚动本身
    if (!scrolling && !cut && this.motion && !this.reduceMotion && this.vis.length) {
      const n = this.vis.length;
      const start = this.buildCursor % n;
      for (let k = 0; k < n; k++) {
        const r = this.vis[(start + k) % n];
        if (!r.poster || !r.inst) continue;
        if (r.sheetDone >= r.sheetTotal && r.sheet) continue;
        if (this._build(r)) did = true; else did = true;
        if (over()) { this.buildCursor = (start + k + 1) % n; cut = true; break; }
      }
    }

    // 只要这一轮做了事、或因预算被截断，就继续排下一轮
    if (did || cut) this._pump();
  }

  _tick(now) {
    this.raf = 0;

    if (now < this.next) { this._schedule(); return; }

    // 用「上一次真正绘制的时刻」计算步长，否则动画会慢成 1/3 速
    const dt = this.lastTick ? Math.min(0.2, (now - this.lastTick) / 1000) : 0;
    this.lastTick = now;
    this.next = now + TICK_MS;

    // 自适应降级：持续掉帧就减少同时播放的缩略图数量
    if (dt > 0.12) this.slowTicks++;
    else this.slowTicks = Math.max(0, this.slowTicks - 1);
    if (this.slowTicks >= 12 && this.maxAnim > 2) {
      this.maxAnim = Math.max(2, this.maxAnim >> 1);
      this.slowTicks = 0;
      this._pick();
    }

    // 滚动中不绘制，把整帧留给滚动与合成
    if (performance.now() < this.scrollUntil) { this._schedule(); return; }

    const n = this.vis.length;
    if (!n) { this._schedule(); return; }

    const start = performance.now();
    for (let i = 0; i < n; i++) {
      const r = this.vis[(this.cursor + i) % n];
      if (!r.anim || !r.inst || !r.sheet || r.sheetDone < r.sheetTotal) continue;
      if (this.reduceMotion) continue;

      if (r.hold > 0) {
        r.hold -= dt;
        if (r.hold > 0) continue;
        r.hold = 0;
        r.acc = 0;
        r.frame = r.playFrom || 0;
        this._blit(r);
      } else {
        r.acc += dt * (r.playRate || r.inst.fps);
        if (r.acc >= 1) {
          const steps = Math.floor(r.acc);
          r.acc %= 1;
          const from = r.playFrom || 0;
          const total = r.playTotal || r.sheetTotal;
          let f = r.frame + steps;
          if (f >= from + total) {
            if (r.inst.hold > 0) {
              // 停在代表帧上（末帧通常是散尽的空白），停够 hold 再播下一轮
              f = r.holdAt !== undefined ? r.holdAt : from + total - 1;
              r.acc = 0;
              r.hold = r.inst.hold;
            } else {
              f = from + ((f - from) % total);
            }
          }
          r.frame = f;
          this._blit(r);
        }
      }

      // 超出预算就把剩下的卡片留到下一轮，从下一个位置继续，保证公平
      if (performance.now() - start > TICK_BUDGET) {
        this.cursor = (this.cursor + i + 1) % n;
        this._schedule();
        return;
      }
    }
    this.cursor = 0;
    this._schedule();
  }
}

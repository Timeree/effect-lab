// 特效网格：缩略图卡片，懒加载 + 精灵表缓存 + 空闲预渲染。
//
// 性能要点：
//   · 屏幕内的卡片才播动画，且最多 maxAnim 张（默认 30，触屏 12）；
//   · 播放时只做 drawImage 贴精灵表，不再逐帧 renderFrame；
//   · 精灵表在后台一次性合成为一张大 ImageData，仅上传一次，避免逐帧 putImageData；
//   · 保留全帧，仅在精灵表幅宽超过 4096 时抽帧；
//   · 预渲染跑在 requestIdleCallback 里，滚动 / 弹窗 / 页面隐藏时完全让路；
//   · IntersectionObserver 维护候选范围，停下滚动后再更新位置和卡片选择。
import { createEffect, CATEGORY_MAP } from '../core/index.js';
import { h } from './dom.js';

const THUMB = 96; // 缩略图渲染长边（桌面）
const THUMB_COARSE = 64; // 触屏缩略图降低单帧主线程峰值
const THUMB_SLOW = 64; // 逐帧很重的特效再降一档
// 精灵表帧数上限：特效最多 28 帧，直接全量出帧，不再等距抽帧。
// 抽帧会让动作一跳一跳（28 帧砍到 12 帧尤其明显），而整张表只上传一次，
// 多十几帧的贴图成本可以忽略。幅宽上限只是防止 canvas 过大。
const MAX_SHEET_FRAMES = 30;
const SHEET_MAX_W = 4096;
const WARM = 240; // 视口外仅预热一帧海报的距离
const BUDGET_MS = 12; // 每个空闲回调用于预渲染的时间预算（一张海报约 3~10ms，够做两三张）
const TICK_BUDGET = 6; // 单帧播放的时间预算
const SCROLL_QUIET = 130; // 滚动停下多久后恢复绘制
const MAX_ANIM = 30; // 同时播放动画的缩略图上限（只算屏幕内，贴图很便宜）
const PICK_MS = 120; // 挑选动画卡的最小间隔
const SINGLE_HOLD = 1; // 单次特效播完后静置的秒数（不重复的特效不能立刻重播，否则鬼畜闪烁）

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
    this.motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (this.motionQuery) {
      const onMotionPreference = (e) => {
        this.reduceMotion = e.matches;
        this._kick();
        this._pumpSoon();
      };
      if (this.motionQuery.addEventListener) this.motionQuery.addEventListener('change', onMotionPreference);
      else if (this.motionQuery.addListener) this.motionQuery.addListener(onMotionPreference);
    }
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
        // 停手后立刻把屏幕内的白格补上，别等空闲回调（快滚后它会晚 300ms 才跑）
        this._fillVisible(20);
        this._pump();
      }, SCROLL_QUIET + 20);
    }, { passive: true });
  }

  /**
   * 把视口内还没画面的卡补上一张单帧海报。
   * 只在滚动停下后调用：读一帧就要几毫秒到二十毫秒，滚动中同步做会直接卡住。
   */
  _fillVisible(limitMs) {
    if (this.paused || !this.motion || document.hidden) return;
    const t0 = performance.now();
    const vh = window.innerHeight || 900;
    const need = [];
    for (const r of this.rows) {
      if (r.poster || !r.anim) continue;
      need.push(r);
    }
    if (!need.length) return;
    need.sort((a, b) => a.top - b.top);
    for (const r of need) {
      // 单帧速描：不比较候选帧，画到哪帧算哪帧，先把白格填上
      this._quickPoster(r);
      if (performance.now() - t0 > limitMs) return;
    }
  }

  /** 只渲染一帧当海报（比 _poster 快很多，用于补白格） */
  _quickPoster(r) {
    if (!this._ensure(r)) return false;
    const inst = r.inst;
    const f = inst.loop ? 0 : Math.round((inst.frames - 1) * 0.45);
    const fr = inst.renderFrame(f);
    r.image.data.set(fr.data);
    r.ctx.putImageData(r.image, 0, 0);
    r.posterFrame = f;
    r.poster = true;
    this._adapt(r, 0);
    return true;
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
        'aria-pressed': String(this.isFav(def.id)),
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
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
        },
      },
        h('div', { class: 'card-thumb' }, canvas, star,
          h('span', { class: 'card-mode', text: def.loop ? '循环' : '单次' })),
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
        frame: 0,
        visible: false, anim: false, ratio: 0, top: 0,
        slow: false, cost: 0,
        frameCov: null, steps0: null, posterFrame: undefined,
        holdAt: undefined, playRate: 0, playTotal: 0, playFrom: 0, rest: 0,
        frameAt: 0, holdUntil: 0, lo0: 0, needRebuild: false, rebuilding: false, probed: false,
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
      if (r.visible || r.picked) continue;
      if (r.sheet) {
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
        r.frameAt = 0;
        r.holdUntil = 0;
      }
      // The canvas already owns its poster pixels. Drop the per-effect Surface
      // and typed arrays outside the warm intersection region; they are rebuilt
      // lazily if the card returns to the viewport.
      if (r.inst || r.image || r.buf) {
        r.inst = null;
        r.image = null;
        r.buf = null;
        r.steps = null;
        r.steps0 = null;
        r.frameCov = null;
        r.probed = false;
      }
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
    // Idle callbacks may run during continuous scrolling; defer every frame
    // render until the scroll-quiet timer wakes the list again.
    if (r.poster || performance.now() < this.scrollUntil || !this._ensure(r)) return false;
    // 排队期间已经滚远的卡就不要浪费一次渲染了
    const b = r.el.getBoundingClientRect();
    if (b.bottom < -WARM || b.top > (window.innerHeight || 900) + WARM) return true;
    const t0 = performance.now();
    const inst = r.inst, n = inst.frames;
    // 候选帧从"最可能有内容"的位置往外扩散：单次特效的高潮在中后段，
    // 而重特效往往第一张就耗尽预算（见下面的 9ms 上限），起点必须选对，
    // 否则海报和停帧就落在纯黑的起手帧上 —— 用户看到的"预览错了"。
    const order = inst.loop ? [0, 0.25, 0.5, 0.75, 0.4, 0.9, 0.1] : [0.45, 0.6, 0.3, 0.75, 0.15, 0.9, 0.05];
    const ks = n <= 4 ? Array.from({ length: n }, (_, i) => i)
      : order.map((k) => Math.round((n - 1) * k))
        .filter((v, i, a) => a.indexOf(v) === i);
    let bestC = -1, bestF = ks[0];
    for (const f of ks) {
      if (performance.now() < this.scrollUntil) break;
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
    // 先估一帧的成本：96px 太贵就当场换成 64px 再建。
    // 否则会先整轮建完才发现该降级，白建一遍还要重建，首屏拖慢一两秒。
    if (!r.probed) {
      r.probed = true;
      const f = r.inst.loop ? 0 : Math.round((r.inst.frames - 1) * 0.45);
      const t = performance.now();
      r.inst.renderFrame(f);
      const cost = performance.now() - t;
      if (!r.slow && cost > 22 && this.thumb > THUMB_SLOW) {
        // 丢掉 96px 的实例，按 64px 重建
        r.inst = null;
        r.slow = true;
        if (!this._ensure(r)) return false;
      }
    }
    const { w, h, frames } = r.inst;
    // 尽量全量出帧：只有画布太宽时才抽帧。抽帧会让动作一跳一跳。
    const fit = Math.max(2, Math.floor(SHEET_MAX_W / Math.max(1, w)));
    const count = Math.max(2, Math.min(frames, MAX_SHEET_FRAMES, fit));
    const steps = new Array(count);
    if (count >= frames) {
      for (let i = 0; i < count; i++) steps[i] = i;
    } else {
      for (let i = 0; i < count; i++) steps[i] = Math.round((i * (frames - 1)) / Math.max(1, count - 1));
    }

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

  /** 把接下来的帧写进大缓冲（一次调用尽量多写几帧）；返回是否还有剩余帧 */
  _build(r) {
    if (!this._beginSheet(r)) return false;
    if (r.sheetDone >= r.sheetTotal) return false;
    if (!r.inst || !r.buf || !r.steps) return false;
    const t0 = performance.now();
    // 一次空闲回调里把这张表连续建几帧，别每轮只建一帧：
    // 28 帧的卡如果按一帧一轮建，要好几秒才动得起来，看起来就是"卡住不动"。
    // 有 8ms 软上限，单帧特别贵时也至少完成一帧再让路。
    while (r.sheetDone < r.sheetTotal) {
      const i = r.sheetDone;
      const fi = performance.now();
      const { w, h, data } = r.inst.renderFrame(r.steps[i]);
      const rowBytes = w * 4;
      const dst = r.buf.data;
      for (let y = 0; y < h; y++) {
        dst.set(data.subarray(y * rowBytes, y * rowBytes + rowBytes), (y * w * r.sheetTotal + i * w) * 4);
      }
      // 顺手记下这一帧的内容量：建完表就能知道两端哪几帧其实没有内容
      if (!r.frameCov) r.frameCov = new Float64Array(r.sheetTotal);
      r.frameCov[i] = coverage(data);
      r.sheetDone++;
      // 每帧各自的耗时（不能用循环总耗时，否则后面的帧会被误判成重特效）
      this._adapt(r, performance.now() - fi);
      if (performance.now() - t0 > 8) break;
    }

    if (r.sheetDone >= r.sheetTotal) {
      // 一次性上传整张表
      r.sheet = document.createElement('canvas');
      r.sheet.width = r.buf.width;
      r.sheet.height = r.buf.height;
      r.sheet.getContext('2d').putImageData(r.buf, 0, 0);
      r.buf = null;
      r.steps = null;
      this._finishSheet(r);
      // 从起手帧开始播，不要从停帧起播（否则一上来就是结尾画面，像闪一下）
      r.frame = r.lo0;
      r.rebuilding = false;
      this._blit(r);
      // 这一轮建完才发现帧太贵：按小尺寸重建（丢弃旧表和旧实例，重新来一轮）
      if (r.needRebuild) this._demote(r);
    }
    return r.sheetDone < r.sheetTotal;
  }

  /** 表建好后定播放范围：掐掉两端空帧；单次特效停在淡出后的尾帧 */
  _finishSheet(r) {
    const cov = r.frameCov;
    const total = r.sheetTotal;
    let lo = 0, hi = total - 1;
    if (cov) {
      let peak = 0;
      for (let i = 0; i < total; i++) if (cov[i] > peak) peak = cov[i];
      // 两端的空帧（内容不足峰值 6%）不播：弧光斩首帧纯黑，循环回去会闪一帧空白
      const eps = peak * 0.06;
      while (lo < hi && cov[lo] < eps) lo++;
      while (hi > lo && cov[hi] < eps) hi--;
    }
    r.playFrom = lo;
    r.lo0 = lo;
    r.playTotal = hi - lo + 1;

    // 单次特效的停帧：取"余晖还看得见"的最后一帧，而不是最亮的爆点，
    // 也不是几乎全黑的尾帧。停在爆点会像画面卡住抽搐；停在快散尽的尾帧
    // 又会让卡片黑掉一整秒。取内容 >= 峰值 25% 的最后一帧最稳。
    let hold = hi;
    if (cov) {
      let peak = 0;
      for (let i = lo; i <= hi; i++) if (cov[i] > peak) peak = cov[i];
      const need = peak * 0.25;
      hold = lo;
      for (let i = lo; i <= hi; i++) if (cov[i] >= need) hold = i;
    }
    r.holdAt = hold;
    // 单次特效播完后静置一会儿再重播：默认 hold 是 0，直接接下一轮就成了鬼畜闪烁
    r.rest = r.inst.loop ? 0 : Math.max(r.inst.hold || 0, SINGLE_HOLD);
    r.frameCov = null;
    r.steps0 = null;
  }

  /** 精灵表就绪后，把当前帧贴到画布 */
  _blit(r) {
    if (!r.sheet) return;
    // 重建期间旧表还可用，继续贴着播；只有真正建好表才按完整帧数播
    if (!r.rebuilding && !r.sheetDone) return;
    // 源区域必须按"精灵表自己的帧宽"来算：画布可能在降级后换过尺寸，
    // 用画布宽去截表会整片错位（画面错乱）。目标区域才用画布尺寸。
    const sw = r.sheet.width / r.sheetTotal;
    const sh = r.sheet.height;
    const dw = r.canvas.width, dh = r.canvas.height;
    const total = r.sheetTotal || 1;
    const f = Math.min(r.frame % total, r.sheetDone ? r.sheetDone - 1 : total - 1);
    // 精灵表帧是带透明度的，必须整块替换而不是叠加；
    // 用 copy 模式一次搞定，比 clearRect + drawImage 少一次全画布填充
    r.ctx.globalCompositeOperation = 'copy';
    r.ctx.imageSmoothingEnabled = false;
    r.ctx.drawImage(r.sheet, f * sw, 0, sw, sh, 0, 0, dw, dh);
    r.ctx.globalCompositeOperation = 'source-over';
  }

  /** 单帧太贵就降一档分辨率重来 */
  _adapt(r, cost) {
    r.cost = r.cost ? r.cost * 0.7 + cost * 0.3 : cost;
    if (r.slow || r.cost <= 26 || r.size <= THUMB_SLOW) return;
    // 建表途中不换尺寸（会把正在写的大缓冲作废）；等这一轮建完再降级，
    // 由 _build 的收尾处调用 _demote。
    r.slow = true;
    r.needRebuild = true;
  }

  /** 按 64px 重新建表：画面小一点但能稳定出帧，也好过掉帧卡顿 */
  _demote(r) {
    if (!r.needRebuild) return;
    r.needRebuild = false;
    // 保留旧表直到新表建好，避免降级瞬间画布变白
    r.inst = null;      // 下次 _ensure 会按 THUMB_SLOW 重建实例
    r.buf = null;
    r.steps = null;
    r.sheetDone = 0;
    r.sheetTotal = 0;
    r.playTotal = 0;
    r.playFrom = 0;
    r.lo0 = 0;
    r.frameAt = 0;
    r.holdUntil = 0;
    // 新表还没建好，旧表继续贴着用（尺寸不同也没关系，_blit 会缩放）
    r.rebuilding = true;
    this._pumpSoon();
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
    r.playTotal = 0;
    r.playFrom = 0;
    r.rest = 0;
    r.frameAt = 0;
    r.holdUntil = 0;
    r.lo0 = 0;
    r.needRebuild = false;
    r.rebuilding = false;
    r.probed = false;
    r.size = 0;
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
    r.star.setAttribute('aria-pressed', String(!!on));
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
    // 这里要读 getBoundingClientRect，不能对所有行都读（会连续触发布局）。
    // 只对"屏幕内"的卡读；若观察器回调偶尔漏标，用与中间带 260px 的容差兜底。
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
    if (!this.paused && this.motion && !this.reduceMotion) {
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
    this._kick0();
  }

  _kick0() {
    const need = !this.paused && !document.hidden && this.motion && this.vis.length > 0;
    if (need && !this.raf) {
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
    if (scrolling) {
      // The scroll handler's quiet timer restarts the pump after motion ends.
      // Do not spin idle callbacks or render posters while the page is moving.
      this.dirty = true;
      return;
    }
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
    // 2) 停滚后补预热区海报，降低下一次滚入视口时的空白等待。
    if (!cut) {
      for (const r of this.rows) {
        if (r.anim || !r.visible || r.poster) continue;
        if (this._poster(r)) did = true;
        if (over()) { cut = true; break; }
      }
    }

    // 3) 只给入选的少量卡片补精灵表，屏幕外的卡绝不参与运算；
    //    滚动中整个 pump 都已让路。
    if (!cut && this.motion && !this.reduceMotion && this.vis.length) {
      const n = this.vis.length;
      let start = this.buildCursor % n;
      for (let k = 0; k < n; k++) {
        const r = this.vis[(start + k) % n];
        // 重建中的卡 inst 是空的（要按新尺寸重建），不能因此跳过
        if (!r.rebuilding && !r.poster) continue;
        if (!r.inst && !this._ensure(r)) continue;
        // 已完成就不用再建；正在降级重建的卡要重新建一遍
        if (!r.rebuilding && r.sheetDone >= r.sheetTotal && r.sheet) continue;
        // 一张卡一次尽量建完（内部有 8ms 软上限），别让 28 帧的卡拖好几秒
        let built = false;
        do {
          const before = r.sheetDone;
          const more = this._build(r);
          if (r.sheetDone > before) built = true;
          if (!more) break;
          if (performance.now() - t0 > BUDGET_MS) break;
        } while (true);
        if (built) did = true;
        if (over()) { this.buildCursor = (start + k + 1) % n; cut = true; break; }
      }
      if (!cut) this.buildCursor = 0;
    }

    // 只要这一轮做了事、或因预算被截断，就继续排下一轮
    if (did || cut) this._pump();
  }

  _tick(now) {
    this.raf = 0;
    // 不再按 30Hz 节流：缩略图只是贴精灵表，成本很低，
    // 而 30Hz 的时间粒度和 12~20fps 的特效对不上，会变成忽快忽慢的抖动。
    // 每帧检查一次"该不该换帧"，换不换由各自的绝对时钟决定。
    const dt = this.lastTick ? Math.min(0.2, (now - this.lastTick) / 1000) : 0;
    this.lastTick = now;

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

    // 用绝对时钟推进：每张卡记住"这一帧开始于何时"，按 真实经过时间/帧间隔
    // 算出该走到第几帧。这样即使某一帧被推迟（滚动、掉帧），节奏也不会累积漂移，
    // 也就不会出现"忽快忽慢"的抖动。
    const nowMs = performance.now();
    const start = nowMs;
    for (let i = 0; i < n; i++) {
      const r = this.vis[(this.cursor + i) % n];
      if (!r.anim || !r.inst || !r.sheet || r.sheetDone < r.sheetTotal) continue;
      if (this.reduceMotion) continue;

      const from = r.playFrom || 0;
      const total = r.playTotal || r.sheetTotal;
      const rate = r.playRate || r.inst.fps;
      const stepMs = 1000 / rate;

      // 刚入选/刚建好表的卡没有时间锚点，先对一次钟再从首帧开始
      if (!r.frameAt) { r.frameAt = nowMs; continue; }

      // 静置中：等到时间再从首帧开始下一轮
      if (r.holdUntil > nowMs) continue;
      if (r.holdUntil) {
        r.holdUntil = 0;
        r.frame = from;
        r.frameAt = nowMs;
        this._blit(r);
        continue;
      }

      if (nowMs < r.frameAt + stepMs) continue;

      // 追帧：跳过已经错过的帧，但最多只跳一整轮，避免卡顿后疯狂刷帧
      const elapsed = Math.floor((nowMs - r.frameAt) / stepMs);
      const steps = Math.min(elapsed, total);
      let f = r.frame + steps;
      let wrapped = false;
      if (f >= from + total) {
        wrapped = true;
        if (r.rest > 0) {
          // 单次特效：停在代表帧上静置 rest 秒，避免一闪一停像鬼畜
          f = r.holdAt !== undefined ? r.holdAt : from + total - 1;
          r.holdUntil = nowMs + r.rest * 1000;
        } else {
          f = from + ((f - from) % total);
        }
      }
      r.frame = f;
      // 锚点按理论时间前进，而不是"现在"：否则每次晚到一点点都会累积成慢放
      r.frameAt = wrapped ? nowMs : r.frameAt + steps * stepMs;
      this._blit(r);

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

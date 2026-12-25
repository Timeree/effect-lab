// 特效网格：缩略图卡片，懒加载 + 精灵表缓存 + 空闲预渲染。
//
// 性能要点：
//   · 屏幕内的卡片才播动画，且最多 maxAnim 张（默认 30，触屏 12）；
//   · 播放时只做 drawImage 贴精灵表，不再逐帧 renderFrame；
//   · 精灵表在后台一次性合成为一张大 ImageData，仅上传一次，避免逐帧 putImageData；
//   · 保留全帧，仅在精灵表幅宽超过 4096 时抽帧；
//   · 预渲染跑在 requestIdleCallback 里，滚动 / 弹窗 / 页面隐藏时完全让路；
//   · IntersectionObserver 维护候选范围，停下滚动后再更新位置和卡片选择。
import { createEffect, frameSize, CATEGORY_MAP } from '../core/index.js';
import { h, icon } from './dom.js';

const THUMB = 96; // 缩略图渲染长边（桌面）
const THUMB_COARSE = 48; // 触屏缩略图降低单帧主线程峰值
const THUMB_SLOW = 64; // 桌面重特效的低分辨率档
const THUMB_SLOW_COARSE = 32; // 触屏重特效再降一档
// 4x CPU-throttled stress runs show expensive first frames at the 48px touch size.
const SLOW_THUMB_IDS = new Set(['light.rays', 'exp.114', 'exp.116', 'exp.132']);
// 精灵表帧数上限：特效最多 30 帧，直接全量出帧，不再等距抽帧。
// 抽帧会让动作一跳一跳（28 帧砍到 12 帧尤其明显），而整张表只上传一次，
// 多十几帧的贴图成本可以忽略。幅宽上限只是防止 canvas 过大。
const MAX_SHEET_FRAMES = 30;
const SHEET_MAX_W = 4096;
const WARM = 240; // 视口外仅预热一帧海报的距离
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

// 只有真正离屏或失去播放名额才重播。弹窗暂停也会清空 picked，但要保留当前帧。
function leavePlayback(r) {
  if (!r.picked || !r.sheet) return;
  r.frameAt = 0;
  r.holdUntil = 0;
  r.restartOnEntry = true;
}

// 只重置海报状态，不碰画布；补图仍由停滚后的空闲队列负责。
function resetPoster(r) {
  r.poster = false;
  r.posterProbe = null;
  r.posterFrame = undefined;
  r.lastFrameEmpty = false;
}

function isSlowThumb(r) {
  return r.slow || SLOW_THUMB_IDS.has(r.def.id);
}

function posterOrder(a, b) {
  // 同级先用普通卡预热渲染路径；可见重卡的首帧仍排在预热区和所有候选之前。
  return Number(b.anim) - Number(a.anim)
    || Number(isSlowThumb(a)) - Number(isSlowThumb(b))
    || a.top - b.top;
}

// 色样取自用户当前的参数，而不是从缩略图采样；即便末帧透明也能辨认配色。
function cardDetails(def, params) {
  const palette = h('span', { class: 'card-palette' });
  for (const f of def.schema.filter(f => f.type === 'color').slice(0, 3)) {
    const value = params[f.key];
    const sample = h('span', { title: `${f.label} ${value}` });
    sample.style.backgroundColor = value;
    palette.append(sample);
  }
  return h('div', { class: 'card-details' },
    h('span', { class: 'card-mode' }, icon(def.loop ? 'loop' : 'once'), def.loop ? '循环' : '单次'),
    h('span', { class: 'card-frames', text: `${params.frames} 帧` }),
    def.interactive && h('span', { class: 'card-aim', title: '支持指针交互' }, icon('target')),
    palette);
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
      const onMotionPreference = (e) => this._setReduceMotion(e.matches);
      if (this.motionQuery.addEventListener) this.motionQuery.addEventListener('change', onMotionPreference);
      else if (this.motionQuery.addListener) this.motionQuery.addListener(onMotionPreference);
    }
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    this.thumb = coarse ? THUMB_COARSE : THUMB;
    this.slowThumb = coarse ? THUMB_SLOW_COARSE : THUMB_SLOW;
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
          // 滚动中可能在两次 _pick 之间就离屏又返回。
          if (!r.anim) leavePlayback(r);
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
      this.wakeId = setTimeout(() => this._onScrollQuiet(), SCROLL_QUIET + 20);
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
      this.root.replaceChildren(h('div', { class: 'empty' }, icon('search'), '没有匹配的特效'));
      this._kick();
      return;
    }

    const frag = document.createDocumentFragment();
    defs.forEach((def) => {
      // 挂入网格前就确定固有尺寸，避免每张首帧把默认 300×150 改小，引起整页重排。
      const size = SLOW_THUMB_IDS.has(def.id) ? this.slowThumb : this.thumb;
      const { w: width, h: height } = frameSize(def, size);
      const canvas = h('canvas', { width, height });
      const params = this.getParams(def.id);
      const [prefix, ...suffix] = def.id.split('.');
      const cat = CATEGORY_MAP.get(def.category);
      const open = () => this.onOpen(def.id);
      const star = h('button', {
        class: 'card-fav' + (this.isFav(def.id) ? ' on' : ''),
        type: 'button',
        title: this.isFav(def.id) ? '取消收藏' : '收藏',
        'aria-label': `收藏${def.name}`,
        'aria-pressed': String(this.isFav(def.id)),
        onclick: (e) => { e.stopPropagation(); this.onFav(def.id); },
      }, icon('star'));
      const el = h('article', {
        class: 'card',
        tabindex: 0,
        'data-id': def.id,
        'aria-label': `${def.name}（${cat ? cat.name : def.category}${def.interactive ? '，可交互' : ''}），按 Enter 或空格打开预览`,
        'aria-haspopup': 'dialog',
        'aria-keyshortcuts': 'Enter Space',
        onclick: open,
        onkeydown: (e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
        },
      },
        h('div', { class: 'card-thumb' }, canvas),
        h('div', { class: 'card-meta' },
          // 实验项的编号已在下方 ID 中显示。标题保留中文名，完整名称仍可搜索和朗读。
          h('span', { class: 'card-name', text: def.name.replace(/^GID-\d+\s+/, ''), title: def.name }), star,
          h('span', { class: 'card-sub mono', title: def.id }, prefix, suffix.length ? '.' : '', h('wbr'), suffix.join('.')),
          cardDetails(def, params)));

      const r = {
        def, el, star, canvas, ctx: canvas.getContext('2d', { alpha: true }),
        inst: null, image: null, size: 0,
        // 精灵表：整段动画横向排开，播放时 drawImage 取样
        sheet: null, buf: null, steps: null, sheetDone: 0, sheetTotal: 0,
        poster: false, posterProbe: null, picked: false,
        frame: 0,
        visible: false, anim: false, ratio: 0, top: 0,
        slow: false, cost: 0,
        frameCov: null, steps0: null, posterFrame: undefined, lastFrameEmpty: false,
        holdAt: undefined, playRate: 0, playTotal: 0, playFrom: 0, rest: 0,
        frameAt: 0, holdUntil: 0, lo0: 0, restartOnEntry: false, needRebuild: false, rebuilding: false,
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
        r.restartOnEntry = false;
      }
      // The canvas already owns its poster pixels. Drop the per-effect Surface
      // and typed arrays outside the warm intersection region; they are rebuilt
      // lazily if the card returns to the viewport.
      if (r.inst || r.image || r.buf) {
        r.inst = null;
        r.image = null;
        r.buf = null;
        // 只有探测被中断、尚无内容的动态海报需要重试。
        if (this.motion && !this.reduceMotion && r.posterProbe?.bestCoverage === 0) resetPoster(r);
        else r.posterProbe = null;
        r.steps = null;
        r.steps0 = null;
        r.frameCov = null;
      }
    }
  }

  /** 确保实例与画布尺寸就绪（不改动画布已有像素） */
  _ensure(r) {
    if (r.inst) return true;
    r.slow = isSlowThumb(r);
    const size = r.slow ? this.slowThumb : this.thumb;
    r.inst = createEffect(r.def, { ...this.getParams(r.def.id), size }, { fit: false });
    r.size = size;
    const { w, h } = r.inst;
    if (r.canvas.width !== w || r.canvas.height !== h) {
      r.canvas.width = w;
      r.canvas.height = h;
      r.poster = false;
    }
    r.image = new ImageData(w, h);
    r.posterFrame = undefined; // 回屏时画布仍可保留海报，但新分配的 ImageData 没有其像素。
    return true;
  }

  /** 渲染一帧到卡片画布，作为滚动中的静态海报 */
  _poster(r) {
    // Idle callbacks may run during continuous scrolling; defer every frame
    // render until the scroll-quiet timer wakes the list again.
    if ((r.poster && !r.posterProbe) || performance.now() < this.scrollUntil) return false;
    if (!r.posterProbe) {
      // 排队期间已经滚远的卡就不要浪费一次渲染了。继续扫描时依赖
      // IntersectionObserver 的候选状态，避免每个候选帧都强制读布局。
      const b = r.el.getBoundingClientRect();
      if (b.bottom < -WARM || b.top > (window.innerHeight || 900) + WARM) return false;
      if (!this._ensure(r)) return false;
      const inst = r.inst, n = inst.frames;
      // Start from a likely-content frame and extend the candidate scan over
      // later idle callbacks. One callback renders at most one frame.
      const order = inst.loop ? [0, 0.25, 0.5, 0.75, 0.4, 0.9, 0.1] : [0.45, 0.6, 0.3, 0.75, 0.15, 0.9, 0.05];
      const frames = this.motion === false || this.reduceMotion === true ? [n - 1]
        : n <= 4 ? Array.from({ length: n }, (_, i) => i)
          : order.map((k) => Math.round((n - 1) * k))
            .filter((v, i, a) => a.indexOf(v) === i);
      r.posterProbe = { frames, next: 0, bestCoverage: -1, spent: 0 };
    }

    const inst = r.inst;
    const probe = r.posterProbe;
    const f = probe.frames[probe.next++];
    const t0 = performance.now();
    const fr = inst.renderFrame(f);
    const c = coverage(fr.data);
    if (f === inst.frames - 1) r.lastFrameEmpty = c === 0;
    if (c > probe.bestCoverage) {
      probe.bestCoverage = c;
      r.image.data.set(fr.data);
      r.ctx.putImageData(r.image, 0, 0);
      r.posterFrame = f;
      r.poster = true;
    }
    const cost = performance.now() - t0;
    this._adapt(r, cost);
    if (!r.slow && cost > 22 && r.size > this.slowThumb) {
      r.slow = true;
      r.needRebuild = true;
    }
    // Preserve the old 9ms total scan cap: slow effects keep the first likely
    // frame, while cheaper effects can improve the poster across idle turns.
    probe.spent += cost;
    if (probe.spent > 9) probe.next = probe.frames.length;
    if (probe.next >= probe.frames.length) r.posterProbe = null;
    if (r.needRebuild && !r.sheet && !r.buf) {
      r.posterProbe = null;
      this._demote(r);
    }
    return true;
  }

  /** 建表：只分配一次大缓冲，逐帧渲染时直接写进去 */
  _beginSheet(r) {
    if (!r.inst && !this._ensure(r)) return false;
    if (r.buf) return true;
    // Do not spend a throwaway render to estimate frame cost: the first frame
    // written to the sheet below provides the same signal and avoids two heavy
    // renders in one idle callback.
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

  /** 把接下来的帧写进大缓冲；返回是否还有剩余帧 */
  _build(r) {
    if (!this._beginSheet(r)) return false;
    if (r.sheetDone >= r.sheetTotal) return false;
    if (!r.inst || !r.buf || !r.steps) return false;
    const t0 = performance.now();
    while (r.sheetDone < r.sheetTotal) {
      const i = r.sheetDone;
      const fi = performance.now();
      const { w, h } = r.inst;
      const reuse = r.steps[i] === r.posterFrame;
      const data = reuse ? r.image.data : r.inst.renderFrame(r.steps[i]).data;
      const rowBytes = w * 4;
      const dst = r.buf.data;
      for (let y = 0; y < h; y++) {
        dst.set(data.subarray(y * rowBytes, y * rowBytes + rowBytes), (y * w * r.sheetTotal + i * w) * 4);
      }
      // 顺手记下这一帧的内容量：建完表就能知道两端空帧
      if (!r.frameCov) r.frameCov = new Float64Array(r.sheetTotal);
      r.frameCov[i] = coverage(data);
      r.sheetDone++;
      if (!reuse) this._adapt(r, performance.now() - fi);
      if (r.needRebuild) {
        this._demote(r);
        return true;
      }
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
      r.posterProbe = null; // 播放接管画布，落选后也不能再贴旧候选。
      this._finishSheet(r);
      // 从起手帧开始播，不要从停帧起播（否则一上来就是结尾画面，像闪一下）
      r.frame = r.lo0;
      r.rebuilding = false;
      this._blit(r);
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

    // 单次特效自然播完后停在播放范围的真正末帧；透明尾帧也允许，
    // 不能用覆盖度阈值回退到中途代表帧，造成停顿时像卡住了一半。
    r.holdAt = total - 1;
    r.lastFrameEmpty = cov?.[r.holdAt] === 0;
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
    if (r.slow || r.cost <= 26 || r.size <= this.slowThumb) return;
    // 当前帧写完后由 _build 降档，避免继续渲染整轮高成本帧。
    r.slow = true;
    r.needRebuild = true;
  }

  /** 按低分辨率档重新建表：画面小一点但能稳定出帧，也好过掉帧卡顿 */
  _demote(r) {
    if (!r.needRebuild) return;
    r.needRebuild = false;
    if (!r.sheet) {
      // No old sheet can keep the thumbnail visible; rerender its poster at
      // the lower resolution before building animation frames.
      resetPoster(r);
    }
    // 保留旧表直到新表建好，避免降级瞬间画布变白
    r.inst = null;      // 下次 _ensure 会按低分辨率档重建实例
    r.buf = null;
    r.steps = null;
    r.steps0 = null;
    r.frameCov = null;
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
    r.steps0 = null;
    r.frameCov = null;
    r.sheetDone = 0;
    r.sheetTotal = 0;
    resetPoster(r);
    r.holdAt = undefined;
    r.playRate = 0;
    r.playTotal = 0;
    r.playFrom = 0;
    r.rest = 0;
    r.frameAt = 0;
    r.holdUntil = 0;
    r.restartOnEntry = false;
    r.lo0 = 0;
    r.needRebuild = false;
    r.rebuilding = false;
    r.size = 0;
    r.frame = 0;
    r.cost = 0;
  }

  /** 弹窗里改过参数后，同步这一行 */
  refresh(id) {
    const r = this.byId.get(id);
    if (!r) return;
    r.el.querySelector('.card-details').replaceWith(cardDetails(r.def, this.getParams(id)));
    this._resetInst(r);
    r.slow = false;
    this._pump();
  }

  /** 更新某张卡片的收藏状态 */
  setFav(id, on) {
    const r = this.byId.get(id);
    if (!r) return;
    r.star.classList.toggle('on', !!on);
    r.star.title = on ? '取消收藏' : '收藏';
    r.star.setAttribute('aria-pressed', String(!!on));
  }

  pause() {
    this.paused = true;
    for (const r of this.rows) {
      r.frameAt = 0;
      r.holdUntil = 0;
    }
    this._kick();
  }
  resume() { this.paused = false; this._kick(); this._pump(); }

  _setReduceMotion(on) {
    const wasReduced = this.reduceMotion;
    this.reduceMotion = !!on;
    if (this.reduceMotion) this._freezeRows();
    else if (wasReduced && this.motion) this._restartRows();
    this._kick();
    this._pumpSoon();
  }

  /** 关闭后列表只保留静态帧，完全停止动画运算 */
  setMotion(on) {
    const wasOn = this.motion;
    this.motion = !!on;
    if (!this.motion || this.reduceMotion) this._freezeRows();
    else if (!wasOn) this._restartRows();
    this._kick();
    this._pump();
  }

  _freezeRows() {
    for (const r of this.rows) {
      r.frameAt = 0;
      r.holdUntil = 0;
      r.restartOnEntry = false;
      if (r.sheet && !r.rebuilding && r.sheetDone >= r.sheetTotal) {
        r.frame = r.sheetTotal - 1;
        this._blit(r);
        continue;
      }

      resetPoster(r);
      r.ctx.clearRect(0, 0, r.canvas.width, r.canvas.height);
    }
  }

  _restartRows() {
    for (const r of this.rows) {
      if (!r.sheet || r.rebuilding || r.sheetDone < r.sheetTotal) {
        // 静止时必须保留原始末帧。仅在恢复动态后，才为无表的透明末帧补海报。
        if (r.lastFrameEmpty) resetPoster(r);
        continue;
      }
      r.frame = r.lo0;
      r.frameAt = 0;
      r.holdUntil = 0;
      this._blit(r);
    }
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
      if (!r.anim) continue;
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
      if (on !== r.picked) {
        changed = true;
        if (!on) leavePlayback(r);
      }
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
            if (this.paused || !this.motion || this.reduceMotion) return;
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
    const need = !this.paused && !document.hidden && this.motion && !this.reduceMotion && this.vis.length > 0;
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
    if (!this.paused && !document.hidden && this.motion && !this.reduceMotion && this.vis.length) {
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

  _onScrollQuiet() {
    if (this.paused) return;
    this.dirty = true;
    this._kick();
    // Render posters through the idle queue; a single heavy card can
    // exceed the whole interaction budget, so avoid a synchronous batch.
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

    // 1) 每张卡先补一帧，屏幕内优先于预热区。
    const first = [], probes = [];
    for (const r of this.rows) {
      if (!r.anim && !r.visible) continue;
      if (!r.poster) first.push(r);
      else if (r.posterProbe && !r.picked) probes.push(r);
    }
    for (const r of first.sort(posterOrder)) {
      if (this._poster(r)) return this._pump();
    }

    // 2) 入选卡直接建表，避免 24ms 定时器路径先等完每张卡的所有候选。
    if (this.motion && !this.reduceMotion && this.vis.length) {
      const n = this.vis.length;
      const start = this.buildCursor % n;
      for (let k = 0; k < n; k++) {
        const r = this.vis[(start + k) % n];
        // 重建中的卡 inst 是空的（要按新尺寸重建），不能因此跳过
        if (!r.rebuilding && !r.poster) continue;
        if (!r.inst && !this._ensure(r)) continue;
        // 已完成就不用再建；正在降级重建的卡要重新建一遍
        if (!r.rebuilding && r.sheetDone >= r.sheetTotal && r.sheet) continue;
        const before = r.sheetDone;
        const more = this._build(r);
        if (more || r.sheetDone > before) {
          // A callback handles one card's small batch, then rotates to the
          // next card. Demotion also yields before any lower-size render.
          this.buildCursor = (start + k + 1) % n;
          this._pump();
          return;
        }
      }
      this.buildCursor = 0;
    }

    // 3) 未入选和预热区的卡仍逐帧寻找覆盖度更高的海报。
    for (const r of probes.sort(posterOrder)) {
      if (this._poster(r)) return this._pump();
    }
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

      // 重选可能发生在滚动中，延迟到第一个允许绘制的 tick 再贴有效首帧。
      if (!r.frameAt) {
        r.frameAt = nowMs;
        if (r.restartOnEntry) {
          r.restartOnEntry = false;
          r.frame = r.lo0;
          this._blit(r);
        }
        continue;
      }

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

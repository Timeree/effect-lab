// 特效网格：缩略图卡片，懒加载 + 精灵表缓存 + 空闲预渲染。
//
// 性能要点：
//   · 只为进入视口附近的卡片创建特效实例（IntersectionObserver）；
//   · 每张卡把整段动画预渲染进一张横向精灵表，播放时只做 drawImage（GPU 贴图），
//     不再逐帧 renderFrame + putImageData；
//   · 预渲染分摊到多帧空闲时间里，滚动 / 弹窗 / 页面隐藏时让路；
//   · 真正在视口内的卡片才播放动画，滚出预热范围立刻释放精灵表内存；
//   · 滚动期间暂停绘制，滚动停下后自动恢复，保证翻页始终跟手。
import { createEffect, CATEGORY_MAP } from '../core/index.js';
import { h } from './dom.js';

const THUMB = 80; // 缩略图渲染长边（桌面）
const THUMB_COARSE = 64; // 触屏设备用更小的尺寸，省内存也省 GPU
const THUMB_SLOW = 48; // 逐帧很重的特效降分辨率，保证网格不卡
const WARM = 480; // 视口外预热距离
const TICK_MS = 1000 / 20; // 缩略图目标帧率
const BUDGET_MS = 6; // 每个 rAF 用于预渲染的时间预算
const SCROLL_QUIET = 140; // 滚动停下多久后恢复绘制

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
    this.raf = 0;
    this.next = 0;
    this.lastTick = 0;
    this.cursor = 0;
    this.buildCursor = 0;
    this.pumpRaf = 0;
    this.scrollUntil = 0;
    this.reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    this.thumb = coarse ? THUMB_COARSE : THUMB;

    // 近处（含预热距离）：负责生成静态海报与预渲染
    this.observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const r = e.target._row;
          if (r) r.visible = e.isIntersecting;
        }
        this._trim();
        this._kick();
        this._pump();
      },
      { rootMargin: `${WARM}px 0px` }
    );
    // 真正在视口内：只有这些卡片播放动画
    this.animObserver = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const r = e.target._row;
          if (r) r.anim = e.isIntersecting;
        }
        this._kick();
        this._pump();
      }
    );
    document.addEventListener('visibilitychange', () => { this._kick(); this._pump(); });
    window.addEventListener('scroll', () => {
      this.scrollUntil = performance.now() + SCROLL_QUIET;
    }, { passive: true });
  }

  /** 重建网格（切换分类 / 搜索时调用） */
  setItems(defs) {
    for (const r of this.rows) {
      this.observer.unobserve(r.el);
      this.animObserver.unobserve(r.el);
    }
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
        sheet: null, sheetCtx: null, sheetDone: 0, sheetTotal: 0,
        poster: false,
        frame: 0, acc: 0, hold: 0,
        visible: false, anim: false,
        slow: false, cost: 0,
      };
      el._row = r;
      this.rows.push(r);
      this.byId.set(def.id, r);
      this.observer.observe(el);
      this.animObserver.observe(el);
      frag.append(el);
    });

    this.root.replaceChildren(frag);
    this._kick();
    this._pump();
  }

  /** 视口外的行释放精灵表（画布保留最后一帧，滚回来不会白屏） */
  _trim() {
    for (const r of this.rows) {
      if (r.visible || r.anim || !r.sheet) continue;
      r.sheet = null;
      r.sheetCtx = null;
      r.sheetDone = 0;
      r.sheetTotal = 0;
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
    // 单次特效的首帧往往是空的，海报与动画都从内容最饱满的阶段开始
    if (!r.inst.loop) r.frame = Math.max(0, Math.round((r.inst.frames - 1) * 0.42));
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
    const t0 = performance.now();
    const fr = r.inst.renderFrame(r.frame);
    r.image.data.set(fr.data);
    r.ctx.putImageData(r.image, 0, 0);
    r.poster = true;
    this._adapt(r, performance.now() - t0, true);
    return true;
  }

  /** 把下一帧写进精灵表；返回是否还有剩余帧 */
  _build(r) {
    if (!r.inst && !this._ensure(r)) return false;
    if (!r.sheet) {
      const { w, h, frames } = r.inst;
      // 超长动画横向排开会超过常见纹理上限，直接放弃动画，留静态海报
      if (w * frames > 4096) return false;
      r.sheet = document.createElement('canvas');
      r.sheet.width = w * frames;
      r.sheet.height = h;
      r.sheetCtx = r.sheet.getContext('2d');
      r.sheetDone = 0;
      r.sheetTotal = frames;
    }
    if (r.sheetDone >= r.sheetTotal) return false;
    const t0 = performance.now();
    const f = r.sheetDone;
    const fr = r.inst.renderFrame(f);
    r.image.data.set(fr.data);
    r.sheetCtx.putImageData(r.image, f * r.inst.w, 0);
    r.sheetDone++;
    this._adapt(r, performance.now() - t0, false);
    return r.sheetDone < r.sheetTotal;
  }

  /** 精灵表就绪后，把当前帧贴到画布 */
  _blit(r) {
    if (!r.sheet || !r.sheetDone) {
      if (!r.poster) this._poster(r);
      return;
    }
    const w = r.inst.w, h = r.inst.h;
    const f = Math.min(r.frame % r.sheetTotal, r.sheetDone - 1);
    r.ctx.drawImage(r.sheet, f * w, 0, w, h, 0, 0, w, h);
    r.poster = true;
  }

  /** 根据单帧耗时自适应：极重的特效降分辨率，并降低更新频率 */
  _adapt(r, cost, created) {
    r.cost = created ? cost : r.cost * 0.7 + cost * 0.3;
    if (r.slow) return;
    if (created && cost > 22) {
      r.slow = true;
      this._resetInst(r);
    }
  }

  _resetInst(r) {
    r.inst = null;
    r.image = null;
    r.sheet = null;
    r.sheetCtx = null;
    r.sheetDone = 0;
    r.sheetTotal = 0;
    r.poster = false;
    r.size = 0;
    r.acc = 0;
    r.hold = 0;
    r.frame = 0;
  }

  /** 弹窗里改过参数后，同步这一行 */
  refresh(id) {
    const r = this.byId.get(id);
    if (!r) return;
    this._resetInst(r);
    this._pump();
    if (r.visible) { this._poster(r); this._blit(r); }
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

  _kick() {
    this.vis = this.rows.filter((r) => r.anim);
    const need = !this.paused && !document.hidden && this.vis.length > 0;
    if (need && !this.raf) {
      this.next = 0;
      this.raf = requestAnimationFrame((t) => this._tick(t));
    } else if (!need && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
    }
    if (this.paused && this.pumpRaf) {
      cancelAnimationFrame(this.pumpRaf);
      this.pumpRaf = 0;
    }
  }

  _schedule() {
    if (!this.paused && !document.hidden && this.vis.length) {
      if (!this.raf) this.raf = requestAnimationFrame((t) => this._tick(t));
    } else {
      this.raf = 0;
    }
  }

  /** 空闲预渲染：先视口内卡片（海报 + 精灵表），再预热区海报 */
  _pump() {
    if (this.paused || document.hidden || this.pumpRaf) return;
    this.pumpRaf = requestAnimationFrame(() => this._pumpStep());
  }

  _pumpStep() {
    this.pumpRaf = 0;
    if (this.paused || document.hidden) return;
    if (performance.now() < this.scrollUntil) { this._pump(); return; }

    const t0 = performance.now();
    let did = false, cut = false;
    const over = () => performance.now() - t0 > BUDGET_MS;

    // 1) 视口内先全部出海报，保证任何时刻都看不到白格
    for (const r of this.vis) {
      if (r.poster) continue;
      if (this._poster(r)) did = true;
      if (over()) { cut = true; break; }
    }

    // 2) 预热区海报：滚进视口时已经有画面
    if (!cut) {
      for (const r of this.rows) {
        if (r.anim || !r.visible || r.poster) continue;
        if (this._poster(r)) did = true;
        if (over()) { cut = true; break; }
      }
    }

    // 3) 精灵表按行轮转推进，避免前面的卡先播、后面的卡一直静态
    if (!cut && !this.reduceMotion && this.vis.length) {
      const n = this.vis.length;
      let i = this.buildCursor % n;
      let progressed = true;
      while (progressed && !over()) {
        progressed = false;
        for (let k = 0; k < n; k++) {
          const r = this.vis[(i + k) % n];
          if (!r.poster || !r.inst) continue;
          if (r.sheet && r.sheetDone >= r.sheetTotal) continue;
          this._build(r);
          did = true;
          progressed = true;
          if (over()) { i = (i + k + 1) % n; break; }
        }
      }
      this.buildCursor = i;
      if (over()) cut = true;
    }

    // 只要这一轮做了事、或因预算被截断，就继续排下一轮
    if (did || cut) this._pump();
  }

  _tick(now) {
    this.raf = 0;

    // 统一限帧：不必跟着 60Hz 刷新多张缩略图
    if (now < this.next) { this._schedule(); return; }

    // 用「上一次真正绘制的时刻」计算步长，否则动画会慢成 1/3 速
    const dt = this.lastTick ? Math.min(0.2, (now - this.lastTick) / 1000) : 0;
    this.lastTick = now;
    this.next = now + TICK_MS;

    // 滚动中不绘制，把整帧留给滚动与合成
    if (performance.now() < this.scrollUntil) { this._schedule(); return; }

    const n = this.vis.length;
    if (!n) { this._schedule(); return; }

    const start = performance.now();
    for (let i = 0; i < n; i++) {
      const r = this.vis[(this.cursor + i) % n];
      if (!r.anim || !r.poster) continue;
      if (!r.sheet || !r.sheetDone) continue;
      if (this.reduceMotion) continue;

      if (r.hold > 0) {
        r.hold -= dt;
        if (r.hold > 0) continue;
        r.hold = 0;
        r.acc = 0;
        r.frame = 0;
        this._blit(r);
      } else {
        r.acc += dt * r.inst.fps;
        if (r.acc >= 1) {
          const steps = Math.floor(r.acc);
          r.acc %= 1;
          let f = r.frame + steps;
          if (f >= r.sheetTotal) {
            if (r.inst.hold > 0) {
              f = r.sheetTotal - 1;
              r.acc = 0;
              r.hold = r.inst.hold;
            } else {
              f %= r.sheetTotal;
            }
          }
          r.frame = f;
          this._blit(r);
        }
      }

      // 超出预算就把剩下的卡片留到下一轮，从下一个位置继续，保证公平
      if (performance.now() - start > BUDGET_MS) {
        this.cursor = (this.cursor + i + 1) % n;
        this._schedule();
        return;
      }
    }
    this.cursor = 0;
    this._schedule();
  }
}

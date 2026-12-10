// 特效网格：缩略图卡片，懒渲染 + 限帧 + 时间预算。
//
// 性能要点：
//   · 只为进入视口附近的卡片创建特效实例（IntersectionObserver）；
//   · 所有卡片共用一个 rAF，按 ~20fps 统一推进，并限制每帧绘制耗时；
//   · 弹窗打开 / 页面隐藏 / prefers-reduced-motion 时停止动画。
import { createEffect, CATEGORY_MAP } from '../core/index.js';
import { h } from './dom.js';

const THUMB = 96; // 缩略图渲染长边
const THUMB_SLOW = 48; // 逐帧很重的特效降分辨率，保证网格不卡
const WARM = 220; // 视口外预热距离
const TICK_MS = 1000 / 20; // 缩略图目标帧率
const BUDGET_MS = 7; // 每个 tick 最多花在绘制上的时间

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
    this.last = 0;
    this.next = 0;
    this.cursor = 0;
    this.primeToken = 0;
    this.reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          const r = e.target._row;
          if (r) r.visible = e.isIntersecting;
        }
        this._kick();
      },
      { rootMargin: `${WARM}px 0px` }
    );
    document.addEventListener('visibilitychange', () => this._kick());
  }

  /** 重建网格（切换分类 / 搜索时调用） */
  setItems(defs) {
    for (const r of this.rows) this.observer.unobserve(r.el);
    this.rows = [];
    this.byId.clear();
    this.vis = [];
    this.cursor = 0;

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
        inst: null, image: null, frame: 0, acc: 0, hold: 0, visible: false,
        lastDraw: 0, interval: 0, slow: false,
      };
      el._row = r;
      this.rows.push(r);
      this.byId.set(def.id, r);
      this.observer.observe(el);
      frag.append(el);
    });

    this.root.replaceChildren(frag);
    this._kick();
    this._prime();
  }

  /** 首屏优先：分批把视口内的卡片先画出来，避免空白格停留 */
  _prime() {
    const token = ++this.primeToken;
    const step = () => {
      if (token !== this.primeToken || this.paused || document.hidden) return;
      const t0 = performance.now();
      const vh = window.innerHeight;
      let more = false;
      for (const r of this.rows) {
        if (r.inst) continue;
        const rect = r.el.getBoundingClientRect();
        if (rect.top > vh + 40) break;
        if (rect.bottom < -40) continue;
        this._draw(r);
        if (performance.now() - t0 > 18) { more = true; break; }
      }
      if (more) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /** 弹窗里改过参数后，同步这一行 */
  refresh(id) {
    const r = this.byId.get(id);
    if (!r) return;
    r.inst = null;
    r.frame = 0;
    r.acc = 0;
    r.hold = 0;
    if (r.visible) this._draw(r);
  }

  /** 更新某张卡片的收藏状态 */
  setFav(id, on) {
    const r = this.byId.get(id);
    if (!r) return;
    r.star.classList.toggle('on', !!on);
    r.star.textContent = on ? '★' : '☆';
  }

  pause() { this.paused = true; this._kick(); }
  resume() { this.paused = false; this._kick(); }

  _kick() {
    this.vis = this.rows.filter((r) => r.visible);
    const need = !this.paused && !document.hidden && this.vis.length > 0;
    if (need && !this.raf) {
      this.last = 0;
      this.next = 0;
      this.raf = requestAnimationFrame((t) => this._tick(t));
    } else if (!need && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.last = 0;
    }
  }

  _schedule() {
    if (!this.paused && !document.hidden && this.vis.length) {
      if (!this.raf) this.raf = requestAnimationFrame((t) => this._tick(t));
    } else {
      this.raf = 0;
      this.last = 0;
    }
  }

  _tick(now) {
    this.raf = 0;
    const dt = this.last ? Math.min(0.2, (now - this.last) / 1000) : 0;
    this.last = now;

    // 统一限帧：不必跟着 60Hz 刷新播放十几张缩略图
    if (now < this.next) { this._schedule(); return; }
    this.next = now + TICK_MS;

    const n = this.vis.length;
    if (!n) { this._schedule(); return; }

    const start = performance.now();
    for (let i = 0; i < n; i++) {
      const r = this.vis[(this.cursor + i) % n];
      if (!r.visible) continue;
      // 慢特效降频更新，避免一张缩略图占满整个主线程
      if (r.inst && r.interval && now - r.lastDraw < r.interval) continue;

      if (!r.inst) {
        this._draw(r);
      } else if (this.reduceMotion) {
        continue;
      } else if (r.hold > 0) {
        // 爆发型特效：末帧停留一拍，再从头开始
        r.hold -= dt;
        if (r.hold > 0) continue;
        r.hold = 0;
        r.acc = 0;
        r.frame = 0;
        this._draw(r);
      } else {
        r.acc += dt * r.inst.fps;
        if (r.acc >= 1) {
          const steps = Math.floor(r.acc);
          r.acc %= 1;
          let f = r.frame + steps;
          if (f >= r.inst.frames) {
            if (r.inst.hold > 0) {
              f = r.inst.frames - 1;
              r.acc = 0;
              r.hold = r.inst.hold;
            } else {
              f %= r.inst.frames;
            }
          }
          r.frame = f;
          this._draw(r);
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

  _draw(r) {
    const t0 = performance.now();
    let created = false;
    if (!r.inst) {
      // 缩略图不需要自动取景探针（那会多渲染好几帧），轻微裁切无伤大雅
      r.inst = createEffect(r.def, { ...this.getParams(r.def.id), size: r.slow ? THUMB_SLOW : THUMB }, { fit: false });
      // 单次特效的首帧往往是空的，缩略图从内容最饱满的阶段开始
      if (!r.inst.loop) r.frame = Math.max(0, Math.round((r.inst.frames - 1) * 0.42));
      const { w, h } = r.inst;
      r.canvas.width = w;
      r.canvas.height = h;
      r.image = new ImageData(w, h);
      created = true;
    }
    const fr = r.inst.renderFrame(r.frame);
    r.image.data.set(fr.data);
    r.ctx.putImageData(r.image, 0, 0);
    r.lastDraw = performance.now();

    // 自适应：第一帧就很重 → 降分辨率并按耗时降低更新频率
    const cost = r.lastDraw - t0;
    if (r.slow) {
      r.interval = Math.max(200, Math.min(700, cost * 7));
    } else if (created && cost > 20) {
      r.slow = true;
      r.inst = null;
      r.acc = 0;
      r.interval = 240;
    } else if (cost > 10) {
      r.interval = 110;
    } else if (created) {
      r.interval = 0;
    }
  }
}

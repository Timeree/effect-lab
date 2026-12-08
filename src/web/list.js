// 特效列表：每行一个缩略图。
// 性能要点：
//   · 缩略图实例在行滚动到可见区域附近时才创建（IntersectionObserver 预热），不可见的行不渲染；
//   · 所有可见行共用一个 requestAnimationFrame，弹窗打开或页面切到后台时整个循环停掉；
//   · 列表里统一限帧（MAX_FPS），避免几十个特效同时跑满帧率。
import { createEffect, CATEGORY_MAP } from '../core/index.js';
import { h } from './dom.js';

const THUMB = 112; // 缩略图渲染尺寸（显示尺寸由 CSS 决定；比显示框略大，保证放大后依然清晰）
const WARM = 240; // 距离视口多少像素开始预热

export class EffectList {
  /**
   * @param root     列表容器
   * @param getParams (id) => 该特效当前保存的参数
   * @param onOpen   (id) => 点击某一行
   */
  constructor(root, getParams, onOpen) {
    this.root = root;
    this.getParams = getParams;
    this.onOpen = onOpen;
    this.rows = [];
    this.byId = new Map();
    this.paused = false;
    this.raf = 0;
    this.last = 0;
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

  /** 重建列表（切换分类 / 搜索时调用） */
  setItems(defs) {
    for (const r of this.rows) this.observer.unobserve(r.el);
    this.rows = [];
    this.byId.clear();
    if (!defs.length) {
      this.root.replaceChildren(h('div', { class: 'list-empty', text: '没有匹配的特效' }));
      this._kick();
      return;
    }
    const frag = document.createDocumentFragment();
    for (const def of defs) {
      const canvas = h('canvas');
      const cat = CATEGORY_MAP.get(def.category);
      const open = () => this.onOpen(def.id);
      const el = h('div', { class: 'row', role: 'button', tabindex: 0, onclick: open, onkeydown: (e) => {
        if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); }
      } },
        h('div', { class: 'row-thumb' }, canvas),
        h('div', { class: 'row-main' },
          h('div', { class: 'row-name' },
            h('span', { class: 'cat-dot', style: `background:${cat ? cat.color : '#888'}` }),
            h('span', { text: def.name })),
          h('div', { class: 'row-desc', text: def.desc || '' }),
          h('div', { class: 'row-meta' },
            h('span', { text: def.id }),
            h('span', { text: `${def.frames || 12} 帧` }),
            h('span', { text: def.loop ? '循环' : '单次' }),
            def.interactive ? h('span', { class: 'hot', text: '可交互' }) : null)));
      const r = { def, el, canvas, ctx: canvas.getContext('2d'), inst: null, image: null, frame: 0, acc: 0, hold: 0, visible: false };
      el._row = r;
      this.rows.push(r);
      this.byId.set(def.id, r);
      this.observer.observe(el);
      frag.append(el);
    }
    this.root.replaceChildren(frag);
    this._kick();
  }

  /** 弹窗里改过参数后，同步这一行的缩略图 */
  refresh(id) {
    const r = this.byId.get(id);
    if (!r) return;
    r.inst = null;
    r.frame = 0;
    r.acc = 0;
    r.hold = 0;
    if (r.visible) this._draw(r);
  }

  /** 弹窗打开时暂停列表动画 */
  pause() { this.paused = true; this._kick(); }
  resume() { this.paused = false; this._kick(); }

  _kick() {
    const need = !this.paused && !document.hidden && this.rows.some((r) => r.visible);
    if (need && !this.raf) {
      this.last = 0; // 首帧 dt 记为 0，避免恢复播放时瞬间跳到中间帧
      this.raf = requestAnimationFrame((t) => this._tick(t));
    } else if (!need && this.raf) {
      cancelAnimationFrame(this.raf);
      this.raf = 0;
      this.last = 0;
    }
  }

  _tick(now) {
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0;
    this.last = now;
    for (const r of this.rows) {
      if (!r.visible) continue;
      if (!r.inst) { this._draw(r); continue; } // 首次进入视口：创建实例并画出第一帧
      // 爆发型特效（开火/闪光/爆炸等）播完一轮停在末帧一拍，其余特效直接接上下一轮
      if (r.hold > 0) {
        r.hold -= dt;
        if (r.hold > 0) continue;
        r.hold = 0;
        r.acc = 0;
        r.frame = 0;
        this._draw(r);
        continue;
      }
      // 与弹窗预览完全一致：直接按特效自身的帧率推进，不做限帧
      r.acc += dt * r.inst.fps;
      if (r.acc >= 1) {
        const n = Math.floor(r.acc);
        r.acc %= 1;
        if (r.frame + n >= r.inst.frames) {
          if (r.inst.hold > 0) {
            r.frame = r.inst.frames - 1;
            r.acc = 0;
            r.hold = r.inst.hold;
          } else {
            r.frame = (r.frame + n) % r.inst.frames;
          }
        } else {
          r.frame += n;
        }
        this._draw(r);
      }
    }
    if (!this.paused && !document.hidden && this.rows.some((r) => r.visible)) {
      this.raf = requestAnimationFrame((t) => this._tick(t));
    } else {
      this.raf = 0;
      this.last = 0;
    }
  }

  _draw(r) {
    if (!r.inst) {
      r.inst = createEffect(r.def, { ...this.getParams(r.def.id), size: THUMB });
      // 内容超出画面的特效会自动拉远取景；按同样比例抬高渲染分辨率，放大后仍然清晰
      if (r.inst.fit > 1.02) r.inst.configure({ size: Math.min(176, Math.round(THUMB * r.inst.fit)) });
      const { w, h: hh } = r.inst;
      r.canvas.width = w;
      r.canvas.height = hh;
      r.image = new ImageData(w, hh);
    }
    const fr = r.inst.renderFrame(r.frame);
    r.image.data.set(fr.data);
    r.ctx.putImageData(r.image, 0, 0);
  }
}

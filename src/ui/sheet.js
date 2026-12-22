// 图集预览：把逐帧横向排开的图集画出来，点击某一帧可跳转。
// 逐帧增量渲染（空闲时间画一帧），重特效也不会卡住界面。
import { createEffect } from '../core/index.js';

const PREVIEW_SIZE = 40; // 图集预览的渲染尺寸（导出不受影响）

export class SheetView {
  constructor(scroll, inner, canvas, cursor, onSeek, onInfo) {
    this.scroll = scroll;
    this.inner = inner;
    this.canvas = canvas;
    this.cursor = cursor;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.onInfo = onInfo || null;
    this.def = null;
    this.params = null;
    this.inst = null;
    this.image = null;
    this.k = 1;
    this.timer = 0;
    this.paintTimer = 0;
    this.paintUsesIdle = false;
    this.idleId = 0;
    this.idleUsesIdle = false;
    this.token = 0;
    this.done = 0;
    this.frame = 0;

    canvas.addEventListener('click', (e) => {
      if (!this.inst || this.done < this.inst.total) return;
      const r = canvas.getBoundingClientRect();
      const f = Math.floor((e.clientX - r.left) / (this.inst.w * this.k));
      if (f >= 0 && f < this.inst.total) onSeek(f % this.inst.frames);
    });
    canvas.addEventListener('keydown', (e) => {
      if (!['ArrowLeft', 'ArrowDown', 'ArrowRight', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation(); // 不要同时触发全局播放器逐帧快捷键
      if (!this.inst || this.done < this.inst.total) return;
      let frame = this.frame;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') frame--;
      else if (e.key === 'ArrowRight' || e.key === 'ArrowUp') frame++;
      else if (e.key === 'Home') frame = 0;
      else if (e.key === 'End') frame = this.inst.frames - 1;
      onSeek(Math.max(0, Math.min(this.inst.frames - 1, frame)));
    });
    new ResizeObserver(() => this._layout()).observe(scroll);
  }

  set(def, params) {
    this._invalidate();
    this.def = def;
    this.params = { ...params };
    // The old atlas belongs to the previous definition/parameters. Keep it
    // visible only as inert pixels until the replacement can be rendered.
    this.inst = null;
    this.done = 0;
    this.frame = 0;
    this.canvas.setAttribute('aria-disabled', 'true');
    this.canvas.setAttribute('tabindex', '-1');
    this.canvas.setAttribute('aria-valuemin', '1');
    this.canvas.setAttribute('aria-valuemax', '1');
    this.canvas.setAttribute('aria-valuenow', '1');
    this.canvas.setAttribute('aria-valuetext', '图集正在更新');
    this.canvas.width = 0;
    this.canvas.height = 0;
    this.canvas.style.width = '0px';
    this.canvas.style.height = '0px';
    this.cursor.style.width = '0px';
    this.cursor.style.height = '0px';
    this.scroll.scrollLeft = 0;
    if (this.onInfo) this.onInfo('');
    this.schedule(180);
  }

  schedule(delay = 180) {
    clearTimeout(this.timer);
    this._cancelIdle();
    this.timer = setTimeout(() => this._idle(), delay);
  }

  _idle() {
    this.timer = 0;
    const token = this.token;
    const run = () => {
      this.idleId = 0;
      if (token === this.token) this.render();
    };
    if (window.requestIdleCallback) {
      this.idleUsesIdle = true;
      this.idleId = window.requestIdleCallback(run, { timeout: 700 });
    } else {
      this.idleUsesIdle = false;
      this.idleId = setTimeout(run, 0);
    }
  }

  render() {
    if (!this.def) return;
    this._cancelIdle();
    this._cancelPaint();
    // 图集预览只是缩略演示：限制尺寸并跳过自动取景探针
    const inst = createEffect(this.def, { ...this.params, size: Math.min(this.params.size, PREVIEW_SIZE) }, { fit: false });
    this.inst = inst;
    this.token++;
    this.done = 0;
    this.canvas.setAttribute('tabindex', '-1');
    this.canvas.setAttribute('aria-disabled', 'true');
    this.canvas.setAttribute('aria-valuemin', '1');
    this.canvas.setAttribute('aria-valuemax', String(inst.frames));
    this.canvas.setAttribute('aria-valuenow', '1');
    this.canvas.setAttribute('aria-valuetext', '图集正在生成');
    const { w, h, total } = inst;
    if (this.canvas.width !== w * total || this.canvas.height !== h) {
      this.canvas.width = w * total;
      this.canvas.height = h;
    }
    if (!this.frameImage || this.frameImage.width !== w || this.frameImage.height !== h) {
      this.frameImage = new ImageData(w, h);
    }
    const m = Math.max(this.def.aspect[0], this.def.aspect[1]);
    const sc = this.params.scale || 1;
    const ew = Math.max(4, Math.round((this.params.size * this.def.aspect[0]) / m)) * sc;
    const eh = Math.max(4, Math.round((this.params.size * this.def.aspect[1]) / m)) * sc;
    this.info = `${w}×${h} px × ${total} 帧 → ${ew}×${eh} px`;
    if (this.onInfo) this.onInfo(this.info);
    this._layout();

    this._paint(this.token);
  }

  _paint(token) {
    if (token !== this.token || !this.inst) return;
    const inst = this.inst, { w, h, total } = inst;
    const start = performance.now();
    // 一个空闲时段尽量多画几帧，但单次不超过 10ms，重特效会自动让出主线程
    while (this.done < total && performance.now() - start < 10) {
      const fr = inst.renderFrame(this.done);
      this.frameImage.data.set(fr.data);
      this.ctx.putImageData(this.frameImage, this.done * w, 0);
      this.done++;
    }
    if (this.done >= total) {
      this.canvas.setAttribute('tabindex', '0');
      this.canvas.setAttribute('aria-disabled', 'false');
      this.setCursor(this.frame);
      return;
    }
    if (this.done < total) {
      const next = () => {
        this.paintTimer = 0;
        this._paint(token);
      };
      this.paintUsesIdle = !!window.requestIdleCallback;
      this.paintTimer = this.paintUsesIdle
        ? window.requestIdleCallback(next, { timeout: 500 })
        : setTimeout(next, 24);
    }
  }

  clear() {
    this._invalidate();
    this.def = null;
    this.params = null;
    this.inst = null;
    this.done = 0;
    this.canvas.setAttribute('aria-disabled', 'true');
    this.canvas.setAttribute('tabindex', '-1');
    if (this.canvas.width) this.canvas.width = 0;
    if (this.canvas.height) this.canvas.height = 0;
    if (this.onInfo) this.onInfo('');
  }

  /** 立即让旧任务失效，避免快速调参时旧帧覆盖新图集 */
  _invalidate() {
    this.token++;
    clearTimeout(this.timer);
    this.timer = 0;
    this._cancelIdle();
    this._cancelPaint();
  }

  _cancelIdle() {
    if (!this.idleId) return;
    if (this.idleUsesIdle && window.cancelIdleCallback) window.cancelIdleCallback(this.idleId);
    else clearTimeout(this.idleId);
    this.idleId = 0;
  }

  _cancelPaint() {
    if (!this.paintTimer) return;
    if (this.paintUsesIdle && window.cancelIdleCallback) window.cancelIdleCallback(this.paintTimer);
    else clearTimeout(this.paintTimer);
    this.paintTimer = 0;
  }

  _layout() {
    if (!this.inst) return;
    const { w, h, total } = this.inst;
    const avail = Math.max(80, this.scroll.clientWidth - 22);
    let k = Math.min(avail / (w * total), 118 / h);
    k = Math.max(k, 32 / w); // 太小就改为横向滚动
    this.k = k;
    this.canvas.style.width = Math.round(w * total * k) + 'px';
    this.canvas.style.height = Math.round(h * k) + 'px';
    this.setCursor(this.frame);
  }

  setCursor(frame) {
    this.frame = frame;
    if (!this.inst) return;
    if (this.done >= this.inst.total) {
      this.canvas.setAttribute('aria-valuenow', String(frame + 1));
      this.canvas.setAttribute('aria-valuetext', `第 ${frame + 1} 帧，共 ${this.inst.frames} 帧`);
    }
    const { w, h } = this.inst;
    const fw = w * this.k;
    const s = this.cursor.style;
    s.left = Math.round(frame * fw) + 'px';
    s.width = Math.round(fw) + 'px';
    s.height = Math.round(h * this.k) + 'px';
    // 选中的帧超出可视范围时，把胶片条平滑带到它附近
    const outer = this.scroll, vw = outer.clientWidth, pad = 10;
    const x = frame * fw;
    if (x < outer.scrollLeft + pad) outer.scrollLeft = Math.max(0, x - pad);
    else if (x + fw > outer.scrollLeft + vw - pad) outer.scrollLeft = x + fw - vw + pad;
  }
}

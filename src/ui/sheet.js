// 图集预览：把逐帧横向排开的图集画出来，点击某一帧可跳转。
// 空闲时分批渲染，每帧只计算一次，直接写到各轮对应的位置。
import { ADVANCED_SCHEMA, clamp, createEffect } from '../core/index.js';

const PREVIEW_SIZE = 40; // 图集预览的渲染尺寸（导出不受影响）
const SIZE_SCHEMA = ADVANCED_SCHEMA.find(f => f.key === 'size');
const SCALE_SCHEMA = ADVANCED_SCHEMA.find(f => f.key === 'scale');

function outputSize(params) {
  const size = Number(params.size);
  return Number.isFinite(size) ? clamp(size, SIZE_SCHEMA.min, SIZE_SCHEMA.max) : 64;
}

export class SheetView {
  constructor(scroll, inner, canvas, cursor, onSeek, onInfo, ruler = null) {
    this.scroll = scroll;
    this.inner = inner;
    this.canvas = canvas;
    this.cursor = cursor;
    this.ruler = ruler;
    this.activeTick = null;
    this.cycle = 0;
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

    const seekAt = (e) => {
      if (!this.inst || this.done < this.inst.total) return;
      const r = canvas.getBoundingClientRect();
      const f = Math.floor((e.clientX - r.left) / this.cellWidth);
      if (f >= 0 && f < this.inst.total) {
        this.cycle = Math.floor(f / this.inst.frames);
        onSeek(f % this.inst.frames);
      }
    };
    canvas.addEventListener('click', seekAt);
    ruler?.addEventListener('click', seekAt);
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

  set(def, params, fit = 1) {
    // 放大只改变最终 PNG 的尺寸，保留已完成的胶片、选帧和进行中的绘制。
    if (def === this.def && this.params && this.fit === fit && params.scale !== this.params.scale
      && Object.keys({ ...params, ...this.params }).every(k => k === 'scale' || params[k] === this.params[k])) {
      this.params.scale = params.scale;
      if (this.inst) {
        const scale = Number(params.scale);
        this.inst.adv.scale = Number.isFinite(scale) ? Math.round(clamp(scale, SCALE_SCHEMA.min, SCALE_SCHEMA.max)) : 1;
        this._updateInfo();
      }
      return;
    }
    this._invalidate();
    // 同一特效调参时，播放器可能已在 set 前同步了暂停帧。
    if (this.def !== def) this.frame = 0;
    this.def = def;
    this.params = { ...params };
    this.fit = fit;
    this.inst = null;
    this.done = 0;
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
    // 画布收起后浏览器会将滚动位置钳回起点；这里写 scrollLeft 会同步布局整个弹窗。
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
      if (token !== this.token) return;
      this.idleId = 0;
      this.render();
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
    const size = outputSize(this.params);
    // 复用详情取景，避免重跑探针；直接设置画布缩放，避免被参数下限 0.25 截断。
    const inst = createEffect(this.def, { ...this.params, size: Math.min(size, PREVIEW_SIZE) }, { fit: false });
    inst.fit = this.fit;
    if (inst.fit > 1) inst.surface.setZoom(inst.adv.zoom / inst.fit);
    this.inst = inst;
    this.frame = Math.min(this.frame, inst.frames - 1);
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
    if (this.ruler) {
      const ticks = document.createDocumentFragment();
      for (let i = 0; i < total; i++) {
        const tick = document.createElement('span');
        tick.textContent = String(i % inst.frames + 1).padStart(2, '0');
        if (i && i % inst.frames === 0) tick.className = 'cycle-start';
        ticks.append(tick);
      }
      this.ruler.replaceChildren(ticks);
    }
    this._updateInfo();
    this._layout();

    this._paint(this.token);
  }

  _updateInfo() {
    const [aw, ah] = this.def.aspect;
    const size = outputSize(this.params);
    const side = v => Math.max(4, Math.round(size * v / Math.max(aw, ah))) * this.inst.adv.scale;
    const { total } = this.inst;
    this.info = `PNG ${side(aw) * total}×${side(ah)} px · ${total} 帧`;
    if (this.onInfo) this.onInfo(this.info);
  }

  _paint(token) {
    if (token !== this.token || !this.inst) return;
    this.paintTimer = 0;
    const inst = this.inst, { w, frames, repeat, total } = inst;
    const start = performance.now();
    // 一个空闲时段尽量多画几帧，但单次不超过 10ms，重特效会自动让出主线程
    while (this.done < total && performance.now() - start < 10) {
      const frame = this.done / repeat; // done 统计已写入的格数
      this.frameImage.data.set(inst.renderFrame(frame).data);
      for (let i = frame; i < total; i += frames) {
        this.ctx.putImageData(this.frameImage, i * w, 0);
        this.done++;
      }
    }
    if (this.done >= total) {
      this.canvas.setAttribute('tabindex', '0');
      this.canvas.setAttribute('aria-disabled', 'false');
      this.setCursor(this.frame);
      return;
    }
    const next = () => this._paint(token);
    this.paintUsesIdle = !!window.requestIdleCallback;
    this.paintTimer = this.paintUsesIdle
      ? window.requestIdleCallback(next, { timeout: 500 })
      : setTimeout(next, 24);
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
    this.ruler?.replaceChildren();
    this.activeTick = null;
    this.cycle = 0;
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
    const width = Math.round(w * total * k);
    this.cellWidth = width / total;
    this.canvas.style.width = width + 'px';
    this.canvas.style.height = Math.round(h * k) + 'px';
    this.setCursor(this.frame);
  }

  setCursor(frame) {
    this.frame = frame;
    if (!this.inst) return;
    // 播放器只持有一轮。选中重复的格子后仍在该轮定位，不把滚动条拉回第一轮。
    const index = this.cycle * this.inst.frames + frame;
    if (this.done >= this.inst.total) {
      this.canvas.setAttribute('aria-valuenow', String(frame + 1));
      this.canvas.setAttribute('aria-valuetext', `第 ${frame + 1} 帧，共 ${this.inst.frames} 帧`);
      const tick = this.ruler?.children[index];
      if (tick !== this.activeTick) {
        this.activeTick?.classList.remove('current');
        tick?.classList.add('current');
        this.activeTick = tick;
      }
    }
    const { h } = this.inst;
    const fw = this.cellWidth;
    const s = this.cursor.style;
    s.left = Math.round(index * fw) + 'px';
    s.width = Math.round(fw) + 'px';
    s.height = Math.round(h * this.k) + 'px';
    // 选中的帧超出可视范围时，把胶片条平滑带到它附近
    const outer = this.scroll, vw = outer.clientWidth, pad = 10;
    const x = index * fw;
    if (x < outer.scrollLeft + pad) outer.scrollLeft = Math.max(0, x - pad);
    else if (x + fw > outer.scrollLeft + vw - pad) outer.scrollLeft = x + fw - vw + pad;
  }
}

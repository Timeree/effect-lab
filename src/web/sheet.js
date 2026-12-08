// 图集预览：把逐帧横向排开的图集画出来，点击某一帧可跳转
import { createEffect } from '../core/index.js';

const MAX_PIXELS = 4.5e6; // 预览超过这个像素量时降采样，避免卡顿（导出不受影响）

export class SheetView {
  constructor(scroll, inner, canvas, cursor, onSeek, onInfo) {
    this.scroll = scroll;
    this.inner = inner;
    this.canvas = canvas;
    this.cursor = cursor;
    this.ctx = canvas.getContext('2d');
    this.onInfo = onInfo || null;
    this.def = null;
    this.params = null;
    this.inst = null;
    this.k = 1;
    this.timer = 0;
    this.frame = 0;

    canvas.addEventListener('click', (e) => {
      if (!this.inst) return;
      const r = canvas.getBoundingClientRect();
      const f = Math.floor((e.clientX - r.left) / (this.inst.w * this.k));
      if (f >= 0 && f < this.inst.total) onSeek(f % this.inst.frames);
    });
    new ResizeObserver(() => this._layout()).observe(scroll);
  }

  set(def, params) {
    this.def = def;
    this.params = { ...params };
    this.schedule(0);
  }

  schedule(delay = 140) {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.render(), delay);
  }

  render() {
    if (!this.def) return;
    const p = this.params;
    const full = createEffect(this.def, p);
    let inst = full, note = '';
    if (full.w * full.h * full.total > MAX_PIXELS) {
      inst = createEffect(this.def, { ...p, size: Math.min(p.size, 96), repeat: 1 });
      note = '（预览已降采样，导出仍为原始尺寸）';
    }
    this.inst = inst;
    const { w, h, total } = inst;
    const sheet = inst.renderSheet(1);
    if (this.canvas.width !== sheet.w || this.canvas.height !== sheet.h) {
      this.canvas.width = sheet.w;
      this.canvas.height = sheet.h;
    }
    this.ctx.putImageData(new ImageData(sheet.data, sheet.w, sheet.h), 0, 0);
    this.info = `${w}×${h} px × ${total} 帧 → ${full.w * full.adv.scale * full.total}×${full.h * full.adv.scale} px${note}`;
    if (this.onInfo) this.onInfo(this.info);
    this._layout();
  }

  _layout() {
    if (!this.inst) return;
    const { w, h, total } = this.inst;
    const avail = Math.max(80, this.scroll.clientWidth - 22);
    let k = Math.min(avail / (w * total), 132 / h);
    k = Math.max(k, 40 / w); // 太小就改为横向滚动
    this.k = k;
    this.canvas.style.width = Math.round(w * total * k) + 'px';
    this.canvas.style.height = Math.round(h * k) + 'px';
    this.setCursor(this.frame);
  }

  setCursor(frame) {
    this.frame = frame;
    if (!this.inst) return;
    const { w, h } = this.inst;
    const s = this.cursor.style;
    s.left = Math.round(frame * w * this.k) + 'px';
    s.width = Math.round(w * this.k) + 'px';
    s.height = Math.round(h * this.k) + 'px';
  }
}

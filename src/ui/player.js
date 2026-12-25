// 预览播放器：按特效自身的帧率推进帧，并把当前帧画到 canvas 上
import { createEffect } from '../core/index.js';
import { clamp } from './dom.js';
import { openRenderer, prefersWorker, renderSettings, requestRender } from './worker-client.js';

export class Player {
  constructor(canvas, wrap, onFrame) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.wrap = wrap;
    this.onFrame = onFrame || (() => {});
    this.inst = null;
    this.frame = 0;
    this.playing = true;
    this.loopPlayback = true;
    this.acc = 0;
    this.hold = 0;
    this.last = 0;
    this.dirty = false;
    this.image = null;
    this.cache = [];
    this.cacheOn = false;
    this.gen = 0;
    this.prefetchId = 0;
    this.prefetchUsesIdle = false;
    this.prefetchToken = 0;
    this.running = false;
    this.raf = 0;
    this.tapAim = null;
    this.gesture = 0;
    this.worker = null;
    this.job = null;
    this.waiting = false;

    const clearAim = () => this._clearAim(this.inst?.aim);
    wrap.addEventListener('pointermove', (e) => this._pointer(e));
    wrap.addEventListener('pointerdown', (e) => this._pointer(e));
    wrap.addEventListener('pointerleave', clearAim);
    wrap.addEventListener('pointercancel', clearAim);
    wrap.addEventListener('click', (e) => {
      if (e.button !== 0 || !this.inst || this.inst.loop) return;
      this.restart();
      // 触屏通常先 pointerleave 再 click，确认轻点后按落点重新瞄准。
      if (e.pointerType === 'touch') this._pointer(e, true);
    });
    new ResizeObserver(() => this.fit()).observe(wrap);
    document.addEventListener('visibilitychange', () => {
      this.last = 0;
      if (document.hidden) {
        this._cancelPrefetch();
        this._closeWorker();
      } else if (this.running && this.inst) {
        this._openWorker();
        this._schedule();
        if (!this.playing && this.cacheOn && !this.inst.aim.active) this._prefetch(this.gen);
      }
    });
  }

  /** 开始 / 停止帧循环（弹窗关闭后完全停掉，不占 CPU） */
  start() {
    if (this.running) return;
    this.running = true;
    this.last = 0;
    this._prime();
    this._schedule();
  }

  stop() {
    this.running = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
    this._clearAim(this.tapAim);
    this._resetCache();
    this._closeWorker();
  }

  setEffect(def, params) {
    this._closeWorker();
    if (this.inst && this.inst.def !== def) this.ctx.clearRect?.(0, 0, this.canvas.width, this.canvas.height);
    this.inst = createEffect(def, params);
    this.restart();
    this._resetCache();
    if (this.running) this._prime();
  }

  configure(params) {
    const inst = this.inst;
    if (!inst) return;
    const before = { ...inst.p, ...inst.adv };
    inst.configure(params);
    // 面板传整份参数，按校验后的变化判断。仅跳过导出项，speed 也会改变渲染上下文的 time。
    const after = { ...inst.p, ...inst.adv };
    const changed = Object.keys(after).filter((key) => before[key] !== after[key]);
    if (changed.every((key) => key === 'repeat' || key === 'scale')) return;
    this._clearAim(this.tapAim);
    this.frame = Math.min(this.frame, inst.frames - 1);
    this._resetCache();
    this._openWorker();
    this._invalidate();
  }

  _schedule() {
    if (this.running && !this.raf && !document.hidden && (this.playing || this.dirty)) {
      this.raf = requestAnimationFrame(t => this._tick(t));
    }
  }

  _invalidate() {
    this.dirty = true;
    this._schedule();
  }

  _openWorker() {
    const inst = this.inst;
    if (!this.running || !inst || this.worker || document.hidden) return;
    if (prefersWorker(inst)) this.worker = openRenderer(inst.def);
  }

  _prime() {
    // 小尺寸首帧利用刚跑完探针的热缓存，先出图，再为后续帧启动 Worker。
    this.localFirst = this.inst && Math.max(this.inst.w, this.inst.h) <= 64;
    if (this.localFirst) return;
    this._openWorker();
    if (this.worker && this.dirty) {
      this.dirty = false;
      this._paint(this.frame);
    }
  }

  _closeWorker() {
    this.job?.abort();
    this.job = null;
    this.worker?.terminate();
    this.worker = null;
    if (this.waiting) this.dirty = true;
    this.waiting = false;
  }

  /** 作废全部缓存帧和待处理的预取任务 */
  _resetCache() {
    this.cache.length = 0;
    const inst = this.inst;
    this.cacheOn = !!inst && inst.w * inst.h * 4 * inst.frames <= 24e6;
    this.gen++;
    this._cancelPrefetch();
  }

  _cancelPrefetch() {
    this.prefetchToken++;
    if (this.prefetchId) {
      if (this.prefetchUsesIdle && window.cancelIdleCallback) window.cancelIdleCallback(this.prefetchId);
      else if (!this.prefetchUsesIdle) clearTimeout(this.prefetchId);
    }
    this.prefetchId = 0;
    this.prefetchUsesIdle = false;
  }

  restart() { this.frame = 0; this.playing = true; this._resetClock(); }
  seek(f) { this.frame = clamp(f | 0, 0, this.inst.frames - 1); this._resetClock(); }
  toggle() {
    if (!this.playing && this.frame >= this.inst.frames - 1) this.frame = 0;
    this.playing = !this.playing;
    this._resetClock();
  }

  _resetClock() {
    this._clearAim(this.tapAim);
    this.last = 0;
    this.acc = 0;
    this.hold = 0;
    this._invalidate();
  }

  /** 等比铺满预览区（最近邻放大，像素保持锐利；不做整数取整，改尺寸时只改变清晰度） */
  fit() {
    if (!this.inst) return;
    const { w, h } = this.inst;
    const cw = Math.max(40, this.wrap.clientWidth - 20), ch = Math.max(40, this.wrap.clientHeight - 20);
    const k = clamp(Math.min(cw / w, ch / h), 0.2, 16);
    this.canvas.style.width = Math.round(w * k) + 'px';
    this.canvas.style.height = Math.round(h * k) + 'px';
  }

  _clearAim(aim) {
    this.tapAim = null;
    if (!aim?.active) return;
    this.gesture++;
    aim.active = false;
    this._invalidate();
  }

  /** 指针位置 → 特效的单位坐标。仅轻点重播的瞄准随本轮结束，移动指针可随时接管。 */
  _pointer(e, tap = false) {
    const inst = this.inst;
    if (!inst || !inst.def.interactive) return;
    const r = this.canvas.getBoundingClientRect();
    if (!r.width || !r.height) return;
    const px = ((e.clientX - r.left) / r.width) * inst.w;
    const py = ((e.clientY - r.top) / r.height) * inst.h;
    const u = inst.surface.unit, aim = inst.aim;
    aim.x = (px - inst.w / 2) / u;
    aim.y = (py - inst.h / 2) / u;
    aim.angle = Math.atan2(aim.y, aim.x);
    aim.active = true;
    this.tapAim = tap ? aim : null;
    this._invalidate();
  }

  _tick(now) {
    this.raf = 0;
    const dt = this.last ? Math.min(0.1, (now - this.last) / 1000) : 0; // 首帧 dt 记为 0
    this.last = now;
    const inst = this.inst;
    if (inst && this.playing && !this.waiting) {
      if (this.hold > 0) {
        // 静置期间也可关闭循环，此时立即停在末帧并通知播放控件。
        this.hold -= dt;
        if (!this.loopPlayback || this.hold <= 0) {
          this.hold = 0;
          this.acc = 0;
          this.playing = this.loopPlayback;
          this.frame = this.playing ? 0 : inst.frames - 1;
          this.dirty = true;
        }
      } else {
        this.acc += dt * inst.fps;
        if (this.acc >= 1) {
          const n = Math.floor(this.acc);
          this.acc -= n;
          let f = this.frame + n;
          if (f >= inst.frames) {
            this._clearAim(this.tapAim);
            if (!this.loopPlayback) {
              f = inst.frames - 1;
              this.acc = 0;
              this.playing = false;
            } else if (inst.hold > 0) {
              // 爆发型特效：停在末帧一拍，再从头重复
              f = inst.frames - 1;
              this.acc = 0;
              this.hold = inst.hold;
            } else {
              f %= inst.frames; // 连续型特效：无缝接上下一轮
            }
          }
          this.frame = f;
          this.dirty = true;
        }
      }
    }
    if (this.dirty && inst) {
      this.dirty = false;
      this._paint(this.frame);
      if (this.localFirst) {
        this.localFirst = false;
        this._openWorker();
      }
    }
    // 播放中只提前准备下一帧；有新输入时最多等一帧计算，不排一整个周期的队。
    if (this.worker && !this.job && !this.dirty && this.playing && this.cacheOn && !inst.aim.active) {
      const next = (this.frame + 1) % inst.frames;
      if (!this.cache[next] && (next || this.loopPlayback)) this._request(next);
    }
    this._schedule();
  }

  _paint(frame) {
    const inst = this.inst;
    const interactive = inst.aim.active;
    let buf = interactive ? null : this.cache[frame];
    if (!buf && this.worker) {
      this.waiting = true;
      if (!this.job) this._request(frame);
      return;
    }
    if (!buf) {
      const fr = inst.renderFrame(frame);
      if (this.cacheOn && !interactive) buf = this.cache[frame] = new Uint8ClampedArray(fr.data);
      else buf = fr.data;
    }
    this._present(frame, buf);
  }

  _present(frame, buf) {
    this.waiting = false;
    const { w, h } = this.inst;
    // 尺寸变化时保留原画面直到新像素就绪，避免拖动中每改一次尺寸就清空画布。
    if (!this.image || this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
      this.image = new ImageData(w, h);
      this.fit();
    }
    this.image.data.set(buf);
    this.ctx.putImageData(this.image, 0, 0);
    this.onFrame(frame, this.inst);
    if (!this.dirty && !this.playing && this.cacheOn) this._prefetch(this.gen);
  }

  async _request(frame) {
    const { inst, gen, gesture } = this;
    const aim = inst.aim.active ? { ...inst.aim } : null;
    const job = this.job = new AbortController();
    const message = { ...renderSettings(inst), gen, frame, aim };
    let result;
    try {
      result = await requestRender(this.worker, message, { signal: job.signal });
    } catch {
      // 关闭或切换时丢弃；其它失败走与无 Worker 相同的同步路径。
    }
    if (this.job !== job) return;
    this.job = null;
    if (!result?.pixels) {
      this._closeWorker();
      this._invalidate();
      return;
    }
    if (gen === this.gen) {
      const pixels = result.pixels;
      if (this.cacheOn && !aim) this.cache[frame] = pixels;
      // 同一次移动中先显示已算好的姿态，再追最新落点。逐坐标拒绝会导致连续移动时一帧也不画。
      const sameGesture = aim ? inst.aim.active && gesture === this.gesture : !inst.aim.active;
      if (this.waiting && this.frame === frame && sameGesture) {
        this._present(frame, pixels);
        if (aim && (aim.x !== inst.aim.x || aim.y !== inst.aim.y)) this._invalidate();
        return;
      }
    }
    // 即使配置、跳帧或指针变化快于渲染，也只追最新的一次请求。
    if (this.waiting && !this.dirty) this._paint(this.frame);
    else if (!this.dirty && !this.playing && this.cacheOn) this._prefetch(this.gen);
  }

  _prefetch(gen) {
    const inst = this.inst;
    if (gen !== this.gen || this.playing || !inst || inst.aim.active || document.hidden || this.prefetchId || this.job) return;
    let next = -1;
    for (let f = 0; f < inst.frames; f++) if (!this.cache[f]) { next = f; break; }
    if (next < 0) return;
    const token = ++this.prefetchToken;
    const run = () => {
      if (token !== this.prefetchToken) return;
      this.prefetchId = 0;
      this.prefetchUsesIdle = false;
      if (gen !== this.gen || this.playing || this.inst !== inst || inst.aim.active || document.hidden || this.job || this.dirty) return;
      next = -1;
      for (let f = 0; f < inst.frames; f++) if (!this.cache[f]) { next = f; break; }
      if (next < 0) return;
      if (this.worker) return this._request(next);
      const fr = inst.renderFrame(next);
      this.cache[next] = new Uint8ClampedArray(fr.data);
      this._prefetch(gen);
    };
    this.prefetchUsesIdle = !!window.requestIdleCallback;
    this.prefetchId = this.prefetchUsesIdle
      ? window.requestIdleCallback(run, { timeout: 700 })
      : setTimeout(run, 80);
  }
}

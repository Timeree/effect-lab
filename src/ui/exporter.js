// 导出：横向逐帧 PNG 图集 / 单帧 PNG / JSON 元数据
// 这里只负责把 core 渲染出的像素数据落成文件，不包含任何特效逻辑。
import { createEffect } from '../core/index.js';

function toCanvas({ w, h, data }) {
  const c = document.createElement('canvas');
  try {
    c.width = w;
    c.height = h;
    c.getContext('2d').putImageData(new ImageData(data, w, h), 0, 0);
    return c;
  } catch (error) {
    c.width = c.height = 0;
    throw error;
  }
}

function download(blob, name) {
  const a = document.createElement('a');
  const url = URL.createObjectURL(blob);
  try {
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  } finally {
    a.remove();
  }
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

function baseName(inst) {
  const s = inst.adv;
  return `${inst.def.id.replace('.', '_')}_${inst.w}x${inst.h}_${inst.total}f_seed${s.seed}${s.scale > 1 ? `_x${s.scale}` : ''}`;
}

const canvasToBlob = (canvas) => new Promise((res) => canvas.toBlob(res, 'image/png'));

const MAX_SIDE = 16384, MAX_PIXELS = 32e6;
function assertSize(w, h) {
  if (w > MAX_SIDE || h > MAX_SIDE) throw new Error(
    `图集过大（${w}×${h}），最长边不能超过 ${MAX_SIDE}px，请减小尺寸、帧数、重复或导出放大`,
  );
  if (w * h > MAX_PIXELS) throw new Error(
    `图集过大（${w}×${h}），RGBA 缓冲超过 ${MAX_PIXELS.toLocaleString('en-US')} 像素（约 128 MB），请减小尺寸、帧数、重复或导出放大`,
  );
}

function abortError() {
  return new DOMException('导出已取消', 'AbortError');
}

function abortReason(signal) {
  return signal?.reason instanceof Error ? signal.reason : abortError();
}

function checkAbort(signal) {
  if (signal?.aborted) throw abortReason(signal);
}

const yieldToBrowser = () => new Promise((resolve) => setTimeout(resolve, 0));

function wait(ms, signal) {
  checkAbort(signal);
  return new Promise((resolve, reject) => {
    let settled = false;
    let timer;
    const cleanup = () => signal?.removeEventListener('abort', onAbort);
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      cleanup();
      fn(value);
    };
    const onAbort = () => finish(reject, abortReason(signal));
    signal?.addEventListener('abort', onAbort, { once: true });
    timer = setTimeout(() => finish(resolve), ms);
    if (signal?.aborted) onAbort();
  });
}

function requireBlob(blob) {
  if (!blob) throw new Error('浏览器无法生成该尺寸的 PNG');
  return blob;
}

/** 分帧绘制图集；复用核心最近邻缩放，确保透明像素与旧导出逐字节一致。 */
export async function renderSheetCanvas(inst, { signal, onProgress } = {}) {
  const k = Math.max(1, Math.round(inst.adv.scale));
  const fw = inst.w * k, fh = inst.h * k, total = inst.total;
  checkAbort(signal);
  assertSize(fw * total, fh);
  let canvas;
  const aim = inst.aim?.active;
  try {
    canvas = document.createElement('canvas');
    canvas.width = fw * total;
    canvas.height = fh;
    const ctx = canvas.getContext('2d', { alpha: true });
    for (let i = 0; i < total; i++) {
      checkAbort(signal);
      if (inst.aim) inst.aim.active = false;
      const frame = inst.renderFrameScaled(i, k);
      ctx.putImageData(new ImageData(frame.data, fw, fh), i * fw, 0);
      onProgress?.(i + 1, total);
      checkAbort(signal);
      if (i + 1 < total) await yieldToBrowser();
    }
    checkAbort(signal);
    return canvas;
  } catch (error) {
    if (canvas) canvas.width = canvas.height = 0;
    throw error;
  } finally {
    if (inst.aim) inst.aim.active = aim;
  }
}

/** 导出整张图集（横向帧序列） */
export async function exportSheet(inst, options = {}) {
  let canvas;
  const name = baseName(inst) + '.png';
  try {
    canvas = await renderSheetCanvas(inst, options);
    const blob = await canvasToBlob(canvas);
    checkAbort(options.signal);
    requireBlob(blob);
    download(blob, name);
    return { name, w: canvas.width, h: canvas.height, bytes: blob.size };
  } finally {
    if (canvas) canvas.width = canvas.height = 0;
  }
}

/** 只导出某一帧 */
export async function exportFrame(inst, frame) {
  const aim = inst.aim.active;
  inst.aim.active = false;
  let canvas;
  try {
    const k = Math.max(1, Math.round(inst.adv.scale));
    const w = inst.w * k, h = inst.h * k;
    assertSize(w, h);
    const name = `${baseName(inst)}_f${String(frame).padStart(2, '0')}.png`;
    const fr = inst.renderFrameScaled(frame, k);
    assertSize(fr.w, fr.h);
    canvas = toCanvas(fr);
    const blob = await canvasToBlob(canvas);
    requireBlob(blob);
    download(blob, name);
    return { name, w: fr.w, h: fr.h, bytes: blob.size };
  } finally {
    if (canvas) canvas.width = canvas.height = 0;
    inst.aim.active = aim;
  }
}

/** 导出元数据（尺寸、帧数、帧率、循环、参数） */
export function exportJSON(inst) {
  const name = baseName(inst) + '.json';
  download(new Blob([JSON.stringify(inst.toJSON(), null, 2)], { type: 'application/json' }), name);
  return { name };
}

/** 批量导出：items = [{ def, params }] */
export async function exportBatch(items, onProgress, { signal } = {}) {
  checkAbort(signal);
  const jobs = Array.from(items, ({ def, params }) => ({
    def,
    params: params == null ? params : { ...params },
  }));
  let n = 0;
  for (const { def, params } of jobs) {
    checkAbort(signal);
    onProgress && onProgress(++n, jobs.length, def.name);
    checkAbort(signal);
    const inst = createEffect(def, params);
    checkAbort(signal);
    await exportSheet(inst, { signal });
    checkAbort(signal);
    if (n < jobs.length) await wait(320, signal); // 浏览器限制连续下载速度
  }
  checkAbort(signal);
}

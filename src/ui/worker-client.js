import { createEffect, getEffect } from '../core/index.js';

// 这四项即使在默认尺寸也需要逐像素多次噪声采样；其它小任务不值得启动线程。
const heavy = new Set(['light.rays', 'exp.114', 'exp.116', 'exp.132']);
export const prefersWorker = inst => Math.max(inst.w, inst.h) >= 112 || heavy.has(inst.def.id);

let script, blob;
export function useWorkerScript(source) {
  script = source;
  blob = null;
}

function unavailable(event) {
  event?.preventDefault();
  script = blob = null;
}

/** 只让同一份注册表的定义进入 Worker，临时自定义特效仍在调用者所在的线程渲染。 */
export function openRenderer(def) {
  if (!script || typeof Worker !== 'function' || getEffect(def.id) !== def) return null;
  let url;
  try {
    // 首次使用时才创建，线上和双击离线版均不再请求脚本，也不会混用更新前后的特效库。
    blob ??= new Blob(['(', script.toString(), ')();'], { type: 'text/javascript' });
    url = URL.createObjectURL(blob);
    const worker = new Worker(url);
    // 有的浏览器异步报告 CSP 拒绝，且错误可能早于预览的首个预取请求。
    worker.onerror = unavailable;
    return worker;
  } catch {
    unavailable();
    return null;
  } finally {
    if (url) URL.revokeObjectURL(url);
  }
}

export function renderSettings(inst) {
  return { id: inst.def.id, params: { ...inst.p, ...inst.adv }, fit: inst.fit };
}

/** Worker 和降级重试都使用请求时的取景，包括调用方显式跳过取景的情况。 */
export function restoreSettings({ id, params, fit }) {
  const inst = createEffect(getEffect(id), params, { fit: false });
  inst.fit = fit;
  if (fit > 1) inst.surface.setZoom(inst.adv.zoom / fit);
  return inst;
}

/** 每个 Worker 同时只接一单。启动失败、通信失败返回 null，调用方用原始快照降级。 */
export function requestRender(worker, job, { signal, onProgress } = {}) {
  if (!script) return Promise.resolve(null);
  return new Promise((resolve, reject) => {
    const finish = (fn, value) => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      worker.onmessage = worker.onmessageerror = null;
      worker.onerror = unavailable;
      fn(value);
    };
    const abort = () => finish(reject, signal.reason instanceof Error ? signal.reason : new DOMException('已取消', 'AbortError'));
    const failed = event => {
      unavailable(event);
      finish(resolve, null);
    };
    // 即便平台没有上报启动失败，也不能让预览永远停在等待状态。
    let timer = setTimeout(failed, 15000);
    if (signal?.aborted) return abort();
    signal?.addEventListener('abort', abort, { once: true });
    worker.onerror = worker.onmessageerror = failed;
    worker.onmessage = ({ data }) => {
      if (data.progress) {
        clearTimeout(timer);
        timer = setTimeout(failed, 15000);
        try { onProgress?.(data.progress, data.total); }
        catch (error) { finish(reject, error); }
      } else if (data.error) {
        finish(reject, new Error(data.error));
      } else {
        finish(resolve, data);
      }
    };
    try { worker.postMessage(job); } catch { failed(); }
  });
}

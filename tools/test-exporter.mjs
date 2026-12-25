import assert from 'node:assert/strict';
import { exportBatch, exportFrame, exportSheet, renderSheetCanvas } from '../src/ui/exporter.js';
import { createEffect, defineEffect, registerEffect } from '../src/core/index.js';
import { useWorkerScript } from '../src/ui/worker-client.js';
import prism from '../src/effects/light/prism.js';

const saved = {
  document: globalThis.document,
  ImageData: globalThis.ImageData,
  createObjectURL: URL.createObjectURL,
  revokeObjectURL: URL.revokeObjectURL,
  Worker: globalThis.Worker,
  OffscreenCanvas: globalThis.OffscreenCanvas,
};
const canvases = [];
const anchors = [];
let blobResult = new Blob(['png'], { type: 'image/png' });
let clickError = null;
let putImageDataHook = null;
let urlCount = 0;
let revoked = [];

class TestImageData {
  constructor(data, width, height) { Object.assign(this, { data, width, height }); }
}

class TestCanvas {
  constructor() {
    this.width = 300;
    this.height = 150;
    this.images = [];
    this.context = {
      putImageData: (image, x, y) => {
        // 与 Canvas 一样在写入时复制像素，后续取帧可以覆盖原缓冲。
        this.images.push({ image: { ...image, data: image.data.slice() }, x, y });
        putImageDataHook?.();
      },
    };
    canvases.push(this);
  }
  getContext() { return this.context; }
  toBlob(callback) { queueMicrotask(() => callback(blobResult)); }
}

globalThis.ImageData = TestImageData;
globalThis.document = {
  createElement(tag) {
    if (tag === 'canvas') return new TestCanvas();
    if (tag === 'a') {
      const anchor = {
        click() { if (clickError) throw clickError; },
        remove() { this.removed = true; },
      };
      anchors.push(anchor);
      return anchor;
    }
    throw new Error(`unexpected element: ${tag}`);
  },
  body: { append() {} },
};
URL.createObjectURL = () => `blob:test-${++urlCount}`;
URL.revokeObjectURL = (url) => revoked.push(url);

const sampleInst = (overrides = {}) => ({
  def: { id: 'test.fx' },
  adv: { seed: 7, scale: 1 },
  w: 2,
  h: 1,
  total: 2,
  aim: { active: true },
  renderFrameScaled(frame, scale) {
    assert.equal(this.aim.active, false, '导出取帧时忽略交互瞄准');
    return { w: 2 * scale, h: scale, data: new Uint8ClampedArray(8 * scale * scale).fill(frame + 1) };
  },
  ...overrides,
});

try {
  const sheetInst = sampleInst();
  const aimProgress = [];
  const drawing = renderSheetCanvas(sheetInst, {
    onProgress() { aimProgress.push(sheetInst.aim.active); },
  });
  assert.equal(sheetInst.aim.active, true, '图集让出执行权前已恢复瞄准');
  sheetInst.aim.active = false;
  const sheet = await drawing;
  assert.deepEqual(aimProgress, [true, false], '每次进度回调都能看到最新指针状态');
  assert.equal(sheetInst.aim.active, false, '图集完成不覆盖帧间指针变化');
  assert.equal(sheet.images.length, 2);
  assert.deepEqual(sheet.images.map(({ x }) => x), [0, 2]);
  assert.equal(sheet.images[1].image.data[0], 2, '逐帧像素原样写入，帧顺序不变');
  sheet.width = sheet.height = 0;

  const renders = [], buffers = new Set();
  const repeated = sampleInst({
    frames: 3, repeat: 3, total: 9, adv: { seed: 7, scale: 2 },
    renderFrameScaled(frame, scale, target = new Uint8ClampedArray(8 * scale * scale)) {
      renders.push(frame);
      buffers.add(target);
      return { w: 2 * scale, h: scale, data: target.fill(frame % this.frames + 1) };
    },
  });
  const writes = [];
  const repeatedSheet = await renderSheetCanvas(repeated, {
    onProgress(done, total) {
      assert.equal(total, 9);
      assert.equal(done, canvases.at(-1).images.length, '进度只计已写入的帧');
      writes.push(done);
    },
  });
  assert.deepEqual(renders, [0, 1, 2], '重复三次只渲染一个周期');
  assert.equal(buffers.size, 1, '不同帧复用同一个缩放缓冲');
  assert.deepEqual(writes, [1, 2, 3, 4, 5, 6, 7, 8, 9], '每个重复位置都有进度');
  assert.deepEqual([repeatedSheet.width, repeatedSheet.height], [36, 2]);
  const ordered = repeatedSheet.images.toSorted((a, b) => a.x - b.x);
  for (const [i, { image, x, y }] of ordered.entries()) {
    assert.deepEqual([x, y, image.width, image.height], [i * 4, 0, 4, 2]);
    assert.deepEqual(image.data, new Uint8ClampedArray(32).fill(i % 3 + 1), `图集第 ${i} 帧像素`);
  }
  repeatedSheet.width = repeatedSheet.height = 0;

  const repeatAbort = new AbortController();
  const repeatClicks = anchors.length;
  const cancelledProgress = [];
  await assert.rejects(exportSheet(repeated, {
    signal: repeatAbort.signal,
    onProgress(done) {
      cancelledProgress.push(done);
      if (done === 4) {
        repeated.aim.active = false;
        setTimeout(() => repeatAbort.abort(), 0);
      }
    },
  }), { name: 'AbortError' });
  const cancelled = canvases.at(-1);
  assert.deepEqual(cancelledProgress, [1, 2, 3, 4], '重复帧间让出执行权并响应取消');
  assert.equal(cancelled.images.length, 4, '取消后不再写入重复帧');
  assert.deepEqual([cancelled.width, cancelled.height], [0, 0], '取消后释放图集画布');
  assert.equal(anchors.length, repeatClicks, '取消后不下载图集');
  assert.equal(repeated.aim.active, false, '取消不覆盖进度回调中的指针变化');

  const live = sampleInst();
  const encoding = exportFrame(live, 1);
  assert.equal(live.aim.active, true, '单帧等待 PNG 编码时已恢复瞄准');
  live.aim.active = false;
  assert.equal((await encoding).name, 'test_fx_2x1_2f_seed7_f01.png');
  assert.equal(live.aim.active, false, '单帧完成不覆盖编码期间的指针变化');

  const throwing = sampleInst({ renderFrameScaled() { throw new Error('render failed'); } });
  await assert.rejects(exportFrame(throwing, 0), /render failed/);
  assert.equal(throwing.aim.active, true, '同步取帧异常也恢复瞄准');

  blobResult = null;
  const frameInst = sampleInst({ renderFrameScaled: () => ({ w: 2, h: 1, data: new Uint8ClampedArray(8) }) });
  await assert.rejects(exportFrame(frameInst, 0), /浏览器无法生成该尺寸的 PNG/);
  assert.equal(frameInst.aim.active, true, 'Blob 为空时仍恢复交互状态');
  assert.deepEqual([canvases.at(-1).width, canvases.at(-1).height], [0, 0], '单帧失败释放画布');

  let rendered = false, allocated = canvases.length;
  const oversized = sampleInst({
    w: 16385,
    adv: { seed: 7, scale: 1 },
    renderFrameScaled() { rendered = true; throw new Error('不应渲染'); },
  });
  await assert.rejects(exportFrame(oversized, 0), /最长边不能超过 16384/);
  assert.equal(rendered, false, '超限先于帧缓冲分配');
  assert.equal(canvases.length, allocated, '超限时不创建 Canvas');
  assert.equal(oversized.aim.active, true, '超限失败也恢复交互状态');

  const pixelLimited = sampleInst({
    w: 1024, h: 1954, frames: 2, repeat: 8, total: 16,
    renderFrameScaled() { rendered = true; throw new Error('不应渲染'); },
  });
  await assert.rejects(renderSheetCanvas(pixelLimited), /32,000,000 像素（约 128 MB）/);
  assert.equal(rendered, false, '像素上限先于图集 Canvas 分配');
  assert.equal(canvases.length, allocated, '像素超限时不创建 Canvas');

  const preAborted = new AbortController();
  preAborted.abort();
  allocated = canvases.length;
  await assert.rejects(renderSheetCanvas(sampleInst(), { signal: preAborted.signal }), { name: 'AbortError' });
  assert.equal(canvases.length, allocated, '已取消的图集不分配 Canvas');

  blobResult = new Blob(['png']);
  const frameClicks = anchors.length;
  await assert.rejects(exportFrame(throwing, 0, { signal: preAborted.signal }), { name: 'AbortError' });
  assert.equal(canvases.length, allocated, '已取消的单帧不取帧、不分配 Canvas');

  const frameAbort = new AbortController();
  const pending = exportFrame(live, 0, { signal: frameAbort.signal });
  live.aim.active = true;
  frameAbort.abort();
  await assert.rejects(pending, { name: 'AbortError' });
  assert.equal(anchors.length, frameClicks, '单帧编码前或编码期间取消均不下载');
  assert.equal(live.aim.active, true, '单帧取消不覆盖新指针状态');
  assert.deepEqual([canvases[allocated].width, canvases[allocated].height], [0, 0], '单帧编码期间取消释放画布');

  clickError = new Error('download blocked');
  const revokedBeforeFailure = revoked.length;
  const failedDownloadCanvas = canvases.length;
  await assert.rejects(exportSheet(sampleInst()), /download blocked/);
  assert.equal(revoked.length, revokedBeforeFailure + 1, '点击下载失败立即释放 object URL');
  assert.equal(anchors.at(-1).removed, true, '下载失败移除临时链接');
  assert.deepEqual([canvases[failedDownloadCanvas].width, canvases[failedDownloadCanvas].height], [0, 0], '下载异常也释放图集画布');
  clickError = null;

  let seenValue;
  const def = defineEffect({
    id: 'test.batch', name: 'batch', category: 'misc', bleed: true, frames: 2,
    params: { value: 5 },
    schema: [{ key: 'value', label: '值', type: 'int', min: 1, max: 9 }],
    init(ctx) { seenValue = ctx.p.value; },
    render() {},
  });
  const params = { value: 5, size: 16, frames: 2 };
  const waitAbort = new AbortController();
  const progress = [];
  const batchClicks = anchors.length;
  const originalCreateObjectURL = URL.createObjectURL;
  URL.createObjectURL = () => {
    setTimeout(() => waitAbort.abort(), 20);
    return originalCreateObjectURL();
  };
  await assert.rejects(exportBatch([{ def, params }, { def, params }], (n, total) => {
    progress.push([n, total]);
    params.value = 9;
  }, { signal: waitAbort.signal }), { name: 'AbortError' });
  URL.createObjectURL = originalCreateObjectURL;
  assert.equal(seenValue, 5, '批量项参数在进度回调前快照');
  assert.deepEqual(progress, [[1, 2]], '间隔取消后不启动下一项');
  assert.equal(anchors.length, batchClicks + 1, '间隔取消不产生第二次下载');

  const renderAbort = new AbortController();
  const renderClicks = anchors.length;
  putImageDataHook = () => renderAbort.abort();
  await assert.rejects(exportBatch([{ def, params: { value: 5 } }], undefined, { signal: renderAbort.signal }), { name: 'AbortError' });
  putImageDataHook = null;
  assert.equal(anchors.length, renderClicks, '传入的 signal 在逐帧导出中生效');

  // 模拟 Worker 收到任务后才异步失败。降级必须使用请求时的快照，不能读取已修改的现场。
  const active = createEffect(registerEffect(prism), { size: 128, frames: 4, seed: 13 });
  const snapshot = active.snapshot(0).data;
  let terminations = 0, created = 0;
  globalThis.OffscreenCanvas = class { convertToBlob() {} };
  globalThis.Worker = class {
    constructor() { created++; }
    postMessage(job) {
      assert.equal(job.params.seed, 13);
      queueMicrotask(() => {
        this.onmessage?.({ data: { progress: 1, total: 4 } });
        this.onerror?.(new Event('error'));
      });
    }
    terminate() { terminations++; }
  };
  useWorkerScript(function testWorker() {});
  const beforeRetry = anchors.length;
  const retryProgress = [];
  const retry = exportSheet(active, { onProgress(n) { retryProgress.push(n); } });
  active.configure({ size: 64, frames: 8, seed: 42 });
  const retried = await retry;
  assert.deepEqual([retried.w, retried.h, created, terminations], [512, 128, 1, 1]);
  assert.deepEqual(canvases.at(-1).images[0].image.data, snapshot, '异步降级仍用旧种子和尺寸');
  assert.deepEqual(retryProgress, [1, 2, 3, 4], '重试不重复进度');
  assert.equal(anchors.length, beforeRetry + 1);
  await exportSheet(createEffect(prism, { size: 128, frames: 4 }));
  assert.equal(created, 1, '不可用的 Worker 不反复重启');
} finally {
  useWorkerScript(null);
  for (const key of ['Worker', 'OffscreenCanvas']) {
    if (saved[key] === undefined) delete globalThis[key];
    else globalThis[key] = saved[key];
  }
  globalThis.document = saved.document;
  globalThis.ImageData = saved.ImageData;
  URL.createObjectURL = saved.createObjectURL;
  URL.revokeObjectURL = saved.revokeObjectURL;
}

console.log('Exporter: 瞄准隔离、周期与缓冲复用、像素顺序、进度与取消、失败清理、超限检查及批量快照通过');

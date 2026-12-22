import assert from 'node:assert/strict';
import { exportBatch, exportFrame, exportSheet, renderSheetCanvas } from '../src/ui/exporter.js';
import { defineEffect } from '../src/core/index.js';

const saved = {
  document: globalThis.document,
  ImageData: globalThis.ImageData,
  createObjectURL: URL.createObjectURL,
  revokeObjectURL: URL.revokeObjectURL,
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
        this.images.push({ image, x, y });
        putImageDataHook?.();
      },
    };
    canvases.push(this);
  }
  getContext() { return this.context; }
  toBlob(callback) { callback(blobResult); }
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
    return { w: 2 * scale, h: scale, data: new Uint8ClampedArray(8 * scale * scale).fill(frame + 1) };
  },
  ...overrides,
});

try {
  const sheet = await renderSheetCanvas(sampleInst());
  assert.equal(sheet.images.length, 2);
  assert.deepEqual(sheet.images.map(({ x }) => x), [0, 2]);
  assert.equal(sheet.images[1].image.data[0], 2, '逐帧像素原样写入，帧顺序不变');
  sheet.width = sheet.height = 0;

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
    w: 1024, h: 1954, total: 16,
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
} finally {
  globalThis.document = saved.document;
  globalThis.ImageData = saved.ImageData;
  URL.createObjectURL = saved.createObjectURL;
  URL.revokeObjectURL = saved.revokeObjectURL;
}

console.log('Exporter: Blob 失败清理、超限前置检查、批量取消与参数快照通过');

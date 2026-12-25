import assert from 'node:assert/strict';
import test from 'node:test';
import { createEffect, defineEffect } from '../src/core/index.js';
import nebula from '../src/effects/experimental/gid116.js';
import { SheetView } from '../src/ui/sheet.js';

globalThis.ResizeObserver = class { observe() {} };
globalThis.ImageData = class {
  constructor(width, height) {
    Object.assign(this, { width, height, data: new Uint8ClampedArray(width * height * 4) });
  }
};

function setup(t) {
  const idle = new Set(), pixels = [], seeks = [], attrs = {}, events = {};
  globalThis.window = {
    requestIdleCallback(fn) { idle.add(fn); return fn; },
    cancelIdleCallback(fn) { idle.delete(fn); },
  };
  let now = 0;
  t.mock.method(performance, 'now', () => now);
  const canvas = {
    style: {},
    setAttribute(k, v) { attrs[k] = v; },
    addEventListener(k, fn) { events[k] = fn; },
    getBoundingClientRect: () => ({ left: 0 }),
    getContext: () => ({ putImageData(image, x) {
      pixels[x / image.width] = image.data.slice();
      now += 10; // 下一帧须让到下一个空闲回调
    } }),
  };
  const view = new SheetView({ clientWidth: 320 }, {}, canvas, { style: {} },
    f => { seeks.push(f); view.setCursor(f); }, info => { canvas.info = info; });
  view.schedule = () => view._idle(); // 跳过防抖等待
  const step = () => { const [fn] = idle; idle.delete(fn); fn(); };
  const finish = () => { while (idle.size) step(); };
  const click = i => events.click({ clientX: (i + 0.5) * view.inst.w * view.k });
  const press = key => events.keydown({ key, preventDefault() {}, stopPropagation() {} });
  return { view, canvas, attrs, pixels, seeks, idle, step, finish, click, press };
}

test('exp.116 只渲染一轮，按帧写入各轮，完成后才可跳转', t => {
  const { view, attrs, pixels, seeks, step, finish, click, press } = setup(t);
  const params = { size: 64, frames: 30, repeat: 8 };
  const render = t.mock.method(nebula, 'render');
  view.set(nebula, params);
  step();
  assert.equal(view.done, 8);
  assert.deepEqual(Object.keys(pixels).map(Number), [0, 30, 60, 90, 120, 150, 180, 210]);
  click(0); press('End');
  assert.deepEqual([seeks, attrs['aria-disabled'], attrs.tabindex], [[], 'true', '-1']);
  finish();
  assert.deepEqual([render.mock.callCount(), view.done], [30, 240]);
  const ref = createEffect(nebula, { ...params, size: 40 }, { fit: false });
  const cycle = Array.from({ length: 30 }, (_, i) => ref.snapshot(i).data);
  for (let i = 0; i < 240; i++) assert.deepEqual(pixels[i], cycle[i % 30], `第 ${i + 1} 帧`);
  click(233);
  assert.equal(view.cursor.style.left, `${233 * view.cellWidth}px`, '点击第八轮不跳回第一轮');
  press('ArrowRight'); press('End'); press('Home');
  assert.equal(view.cursor.style.left, `${210 * view.cellWidth}px`, '按 Home 回本轮第一帧');
  assert.deepEqual(seeks, [23, 24, 29, 0]);
  assert.deepEqual([attrs['aria-disabled'], attrs.tabindex], ['false', '0']);
});

const disc = defineEffect({
  id: 'test.sheet', name: '取景测试', category: 'misc', aspect: [1, 2],
  render(c) { c.s.disc(0, 0, 0.8, '#ffffff'); },
});
const params = { size: 64, frames: 5, repeat: 2, scale: 3, zoom: 0.25 };

test('缩略图沿用详情取景，允许有效缩放低于 0.25，不重跑探针', t => {
  const { view, pixels, finish } = setup(t);
  const detail = createEffect(disc, params);
  assert.ok(detail.fit > 1);
  const render = t.mock.method(disc, 'render');
  view.set(disc, params, detail.fit);
  finish();
  assert.deepEqual([view.inst.h, view.inst.surface.zoom], [40, detail.surface.zoom]);
  assert.equal(render.mock.callCount(), 5);
  assert.deepEqual(pixels[0], createEffect(disc, { ...params, size: 40 }).renderFrame(0).data);
});

test('输出提示显示放大并重复后的 PNG 图集尺寸', t => {
  const { view, canvas, finish } = setup(t);
  view.set(disc, { size: 512, scale: 9, frames: 2 });
  finish();
  assert.match(canvas.info, /2048×2048/); // 与核心钳制后的 256px、8 倍一致
  view.set(disc, params);
  finish();
  assert.match(canvas.info, /960×192/);
});

test('仅调导出倍率时，保留绘制进度、外部取景和已完成的选帧', t => {
  const { view, canvas, pixels, step, finish, idle, attrs } = setup(t);
  const fit = createEffect(disc, params).fit;
  assert.ok(fit > 1);
  const render = t.mock.method(disc, 'render');
  view.set(disc, params, fit);
  step();
  const zoom = view.inst.surface.zoom;
  view.set(disc, { ...params, scale: 2 }, fit);
  assert.equal(view.done, 2);
  assert.equal(view.inst.surface.zoom, zoom);
  assert.match(canvas.info, /640×128/);
  finish();
  for (const frame of pixels) assert.deepEqual(frame, pixels[0]);
  view.setCursor(3);
  view.set(disc, { ...params, scale: 4 }, fit);
  assert.match(canvas.info, /1280×256/);
  assert.deepEqual([render.mock.callCount(), idle.size, attrs['aria-valuenow'], attrs['aria-disabled']], [5, 0, '4', 'false']);
});

test('暂停调参后保留播放器已同步的光标', t => {
  const { view, attrs, finish } = setup(t);
  view.set(disc, params);
  finish();
  view.setCursor(3);
  view.set(disc, { ...params, seed: 2 });
  finish();
  assert.deepEqual([view.frame, attrs['aria-valuenow']], [3, '4']);
  view.set(disc, { ...params, frames: 2 });
  finish();
  assert.equal(attrs['aria-valuenow'], '2');
});

test('切换与清空取消旧任务，迟到的回调不干扰新任务', t => {
  const { view, idle, step } = setup(t);
  for (const painting of [false, true]) {
    view.set(disc, params);
    if (painting) step();
    const [stale] = idle;
    view.set(nebula, params);
    assert.ok(!idle.has(stale));
    if (painting) step();
    const done = view.done;
    stale();
    assert.equal(view.done, done);
    view.clear();
    assert.deepEqual([idle.size, view.inst, view.done], [0, null, 0]);
  }
});

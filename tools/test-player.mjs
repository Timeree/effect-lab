import assert from 'node:assert/strict';
import { defineEffect } from '../src/core/index.js';
import { Player } from '../src/ui/player.js';

const previous = {
  document: globalThis.document,
  window: globalThis.window,
  ResizeObserver: globalThis.ResizeObserver,
  ImageData: globalThis.ImageData,
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
};

let nextId = 0;
const idleTasks = new Map();
const canceledIdle = [];
const listeners = new Map();
globalThis.document = {
  hidden: false,
  addEventListener(type, fn) { listeners.set(type, fn); },
};
globalThis.window = {
  requestIdleCallback(fn) { const id = ++nextId; idleTasks.set(id, fn); return id; },
  cancelIdleCallback(id) { canceledIdle.push(id); idleTasks.delete(id); },
};
globalThis.ResizeObserver = class { observe() {} };
globalThis.ImageData = class {
  constructor(w, h) { this.data = new Uint8ClampedArray(w * h * 4); }
};

const def = defineEffect({
  id: 'test.player', name: '播放器测试', category: 'misc', frames: 4, loop: true, bleed: true,
  params: {}, schema: [], render() {},
});

function makePlayer() {
  const canvas = {
    width: 0, height: 0, style: {},
    getContext: () => ({ putImageData() {} }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 40, height: 40 }),
  };
  const wrap = {
    clientWidth: 60, clientHeight: 60,
    addEventListener() {},
  };
  const player = new Player(canvas, wrap);
  player.setEffect(def, { size: 4, frames: 4 });
  const renders = [];
  player.inst.renderFrame = (frame) => {
    renders.push({ frame, active: player.inst.aim.active });
    const data = new Uint8ClampedArray(4);
    data[0] = frame + (player.inst.aim.active ? 50 : 0);
    data[3] = 255;
    return { data };
  };
  return { player, renders };
}

function runIdle(id) {
  const task = idleTasks.get(id);
  assert.ok(task, `idle task ${id} should be scheduled`);
  idleTasks.delete(id);
  task();
}

try {
  const paused = makePlayer();
  paused.player.playing = false;
  paused.player.dirty = true;
  paused.player._tick(1);
  assert.equal(paused.renders.length, 1, '暂停 dirty 帧只同步绘制当前帧');
  assert.equal(idleTasks.size, 1, '首个缺失帧应排到未来空闲任务');
  const firstIdle = paused.player.prefetchId;
  runIdle(firstIdle);
  assert.equal(paused.renders.length, 2, '一个空闲回调最多预取一帧');
  assert.equal(idleTasks.size, 1, '下一帧另排到后续空闲回调');
  paused.player.stop();
  assert.equal(idleTasks.size, 0, 'stop 取消后续空闲任务');

  const pausedAtEnd = makePlayer();
  pausedAtEnd.player.playing = false;
  pausedAtEnd.player.frame = 3;
  pausedAtEnd.player.dirty = true;
  pausedAtEnd.player._tick(1);
  assert.equal(pausedAtEnd.renders.length, 1, '末帧只同步绘制当前帧');
  assert.equal(pausedAtEnd.player.cache.length, 4, '末帧缓存保留原有按帧索引语义');
  assert.equal(idleTasks.size, 1, '末帧先缓存时仍需安排其它缺失帧');
  const endIdle = pausedAtEnd.player.prefetchId;
  runIdle(endIdle);
  assert.equal(pausedAtEnd.renders.length, 2, '末帧之后的空闲回调补一张缺失帧');
  assert.equal(pausedAtEnd.renders[1].frame, 0, '从最早缺失帧开始预取');
  pausedAtEnd.player.stop();

  const interactive = makePlayer();
  interactive.player.playing = false;
  interactive.player.inst.aim.active = true;
  interactive.player._prefetch(interactive.player.gen);
  assert.equal(interactive.renders.length, 0, '交互瞄准期间不得预取');
  assert.equal(interactive.player.cache.some(Boolean), false, '交互帧不得进入非交互缓存');
  assert.equal(idleTasks.size, 0, '交互瞄准时不应安排预取任务');
  interactive.player.inst.aim.active = false;
  interactive.player._paint(0);
  assert.equal(interactive.player.cache[0][0], 0, '静态帧进入缓存');
  interactive.player.inst.aim.active = true;
  interactive.player._paint(0);
  assert.equal(interactive.player.image.data[0], 50, '瞄准活动时重新渲染交互方向');
  assert.equal(interactive.player.cache[0][0], 0, '交互方向不能覆盖静态帧缓存');
  interactive.player.inst.aim.active = false;
  interactive.player._paint(0);
  assert.equal(interactive.player.image.data[0], 0, '离开瞄准后仍恢复静态帧缓存');
  interactive.player.cache.length = 0;
  interactive.renders.length = 0;
  interactive.player._prefetch(interactive.player.gen);
  const interactiveId = interactive.player.prefetchId;
  interactive.player.inst.aim.active = true;
  runIdle(interactiveId);
  assert.equal(interactive.renders.length, 0, '瞄准状态变化后过期任务不得渲染');
  assert.equal(interactive.player.cache.some(Boolean), false, '过期交互任务不得写缓存');

  const hidden = makePlayer();
  hidden.player.running = true;
  hidden.player.playing = false;
  hidden.player._prefetch(hidden.player.gen);
  const hiddenId = hidden.player.prefetchId;
  hidden.player.last = 123;
  document.hidden = true;
  listeners.get('visibilitychange')();
  assert.equal(hidden.player.last, 0, '页面隐藏时重置播放时钟');
  assert.equal(idleTasks.has(hiddenId), false, '页面隐藏取消空闲任务');
  assert.ok(canceledIdle.includes(hiddenId));
  assert.equal(hidden.player.prefetchId, 0);
  hidden.player.last = 456;
  document.hidden = false;
  listeners.get('visibilitychange')();
  assert.equal(hidden.player.last, 0, '页面恢复时从新时钟起步');
  assert.equal(idleTasks.size, 1, '页面恢复后继续暂停帧预取');
  const configuredId = hidden.player.prefetchId;
  hidden.player.configure({ size: 4 });
  assert.equal(idleTasks.has(configuredId), false, 'configure 取消待处理空闲任务');
  hidden.player._prefetch(hidden.player.gen);
  const stoppedId = hidden.player.prefetchId;
  hidden.player.stop();
  assert.equal(idleTasks.has(stoppedId), false, 'stop 取消待处理预取');
  document.hidden = true;
  listeners.get('visibilitychange')();
  document.hidden = false;
  listeners.get('visibilitychange')();
  assert.equal(idleTasks.size, 0, 'stop 后恢复页面不得重启预取');

  const fallbackTasks = new Map();
  const clearedTimers = [];
  globalThis.window = {};
  globalThis.setTimeout = (fn) => { const id = ++nextId; fallbackTasks.set(id, fn); return id; };
  globalThis.clearTimeout = (id) => { clearedTimers.push(id); fallbackTasks.delete(id); };
  const fallback = makePlayer();
  fallback.player.running = true;
  fallback.player.playing = false;
  fallback.player._prefetch(fallback.player.gen);
  assert.equal(fallback.renders.length, 0, 'fallback 首帧也异步执行');
  const timerId = fallback.player.prefetchId;
  assert.ok(fallbackTasks.has(timerId));
  document.hidden = true;
  listeners.get('visibilitychange')();
  assert.equal(fallbackTasks.has(timerId), false, '隐藏页面取消 fallback 定时器');
  assert.ok(clearedTimers.includes(timerId));
  document.hidden = false;
  listeners.get('visibilitychange')();
  const resumedTimer = fallback.player.prefetchId;
  fallback.player.configure({ size: 4 });
  assert.equal(fallbackTasks.has(resumedTimer), false, 'configure 取消 fallback 定时器');
  assert.ok(clearedTimers.includes(resumedTimer));
  fallback.player._prefetch(fallback.player.gen);
  const stoppedTimer = fallback.player.prefetchId;
  fallback.player.stop();
  assert.equal(fallbackTasks.has(stoppedTimer), false, 'stop 取消 fallback 定时器');
  assert.ok(clearedTimers.includes(stoppedTimer));
} finally {
  for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete globalThis[key];
    else globalThis[key] = value;
  }
}

console.log('播放器：暂停预取分帧、交互缓存隔离与任务取消通过');

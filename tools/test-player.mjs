import assert from 'node:assert/strict';
import { createEffect, defineEffect } from '../src/core/index.js';
import energyFlash from '../src/effects/explosion/energyflash.js';
import ion from '../src/effects/muzzle/ion.js';
import { Player } from '../src/ui/player.js';

const previous = {
  document: globalThis.document,
  window: globalThis.window,
  ResizeObserver: globalThis.ResizeObserver,
  ImageData: globalThis.ImageData,
  requestAnimationFrame: globalThis.requestAnimationFrame,
  cancelAnimationFrame: globalThis.cancelAnimationFrame,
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

function makePlayer(effect = def) {
  const canvas = {
    width: 0, height: 0, style: {},
    getContext: () => ({ putImageData() {} }),
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 40, height: 40 }),
  };
  const events = new Map();
  const wrap = {
    clientWidth: 60, clientHeight: 60,
    addEventListener(type, fn) { events.set(type, fn); },
  };
  const player = new Player(canvas, wrap);
  player.setEffect(effect, { size: 16 });
  const renders = [];
  player.inst.renderFrame = (frame) => {
    renders.push({ frame, active: player.inst.aim.active });
    const data = new Uint8ClampedArray(4);
    data[0] = frame + (player.inst.aim.active ? 50 : 0);
    data[3] = 255;
    return { data };
  };
  return { player, renders, emit: (type, event) => events.get(type)?.(event) };
}

function runIdle(id) {
  const task = idleTasks.get(id);
  assert.ok(task, `idle task ${id} should be scheduled`);
  idleTasks.delete(id);
  task();
}

try {
  const { player: burst, emit } = makePlayer(energyFlash);
  burst.toggle();
  burst.seek(5);
  const touch = { pointerType: 'touch', button: 0, clientX: 20, clientY: 10 };
  emit('pointerdown', touch);
  emit('pointermove', { ...touch, clientY: 35 });
  emit('pointercancel', touch);
  emit('pointerleave', touch);
  assert.deepEqual([burst.playing, burst.frame], [false, 5], '触摸滑屏取消后仍暂停在第 6 帧');
  emit('pointerdown', { button: 2 });
  emit('click', { button: 2 });
  assert.deepEqual([burst.playing, burst.frame], [false, 5], '右键不重播');
  emit('pointerdown', touch);
  assert.equal(burst.playing, false, '触摸按下还不能判定为轻点');
  emit('click', touch);
  assert.deepEqual([burst.playing, burst.frame], [true, 0], '主按钮点击或轻点重播单次特效');

  // 换成真实离子束渲染，预先缓存默认朝上的第 2 帧，再暂停在透明末帧。
  const { player: shot, emit: point } = makePlayer();
  shot.setEffect(ion);
  shot.toggle();
  shot.seek(1);
  shot._tick(1);
  const up = shot.image.data.slice();
  const right = createEffect(ion, { angle: 0 }).snapshot(1).data;
  assert.notDeepEqual(right, up, '离子束第 2 帧能区分向右与默认向上');
  shot.seek(shot.inst.frames - 1);
  shot._tick(100);
  const tap = { ...touch, clientX: 35, clientY: 20 };
  point('pointerdown', tap);
  point('pointermove', { ...tap, clientY: 35 });
  point('pointercancel', tap);
  point('pointerleave', tap);
  assert.deepEqual([shot.playing, shot.frame, shot.inst.aim.active], [false, 15, false], '滑动取消不重播或保留方向');

  point('pointerdown', tap);
  shot._tick(200);
  point('pointerup', tap);
  point('pointerout', tap);
  point('pointerleave', tap);
  point('click', tap);
  shot._tick(250);
  shot._tick(300);
  assert.equal(shot.inst.ctx.angle(), 0, '触摸离开后 click 重播仍瞄准右侧落点');
  assert.deepEqual(shot.image.data, right, '真实离子束第 2 帧向右发射');
  assert.deepEqual(shot.cache[1], up, '触摸重播不覆盖静态帧缓存');
  assert.equal(shot.cache[0], undefined, '临时瞄准也不写入缺失的缓存帧');
  for (let t = 350; t <= 1000; t += 50) shot._tick(t);
  assert.equal(shot.inst.aim.active, false, '本轮结束即释放触摸瞄准');
  shot._tick(1100);
  shot._tick(1200);
  shot._tick(1250);
  assert.equal(shot.frame, 1, '静置后进入下一轮第 2 帧');
  assert.deepEqual(shot.image.data, up, '下一轮恢复默认向上');

  point('click', tap);
  shot.configure({ repeat: 2, scale: 2 });
  assert.equal(shot.inst.ctx.angle(), 0, '导出参数不影响本轮触摸瞄准');
  shot.toggle();
  assert.equal(shot.inst.aim.active, false, '切换播放状态清除临时瞄准');
  point('click', tap);
  point('pointermove', { pointerType: 'mouse', clientX: 20, clientY: 35 });
  shot.restart();
  assert.equal(shot.inst.ctx.angle(), Math.PI / 2, '鼠标接管后，重播保留鼠标方向');
  point('pointerleave', { pointerType: 'mouse' });
  assert.equal(shot.inst.aim.active, false, '鼠标离开仍清空方向');
  point('click', tap);
  shot.configure({ loop: true });
  assert.equal(shot.inst.aim.active, false, '切换到循环特效不延续临时瞄准');
  shot.stop();

  for (const loop of [false, true]) {
    const { player } = makePlayer(energyFlash);
    for (let t = 1000; t <= 1500; t += 50) player._tick(t);
    assert.deepEqual([player.frame, player.hold], [9, 1], '10 帧播完后在末帧静置 1 秒');
    const updates = [];
    player.onFrame = (frame) => updates.push([frame, player.playing]);
    player.loopPlayback = loop;
    player._tick(1550);
    if (loop) {
      for (let t = 1650; t <= 2450; t += 100) player._tick(t);
      assert.deepEqual(updates, [], '保持循环时等待静置结束');
      player._tick(2550);
      assert.deepEqual(updates, [[0, true]], '静置结束后从首帧继续播放');
    } else {
      assert.deepEqual(updates, [[9, false]], '静置时关闭循环，下一 tick 停在末帧并同步按钮');
    }
    assert.deepEqual([player.hold, player.acc], [0, 0], '退出静置时清空剩余时间和累积帧数');
    player.stop();
  }

  let tick;
  globalThis.requestAnimationFrame = (fn) => { tick = fn; return ++nextId; };
  globalThis.cancelAnimationFrame = () => { tick = null; };
  const { player: clock } = makePlayer();
  clock.start();
  tick(100);
  clock.setEffect(energyFlash, { size: 16 });
  tick(300);
  assert.equal(clock.frame, 0, '运行中切换特效，首帧不计入旧时钟的耗时');
  tick(350);
  assert.equal(clock.frame, 1, '新时钟按 20 fps 正常推进');
  clock.restart();
  tick(500);
  assert.equal(clock.frame, 0, '重播时完整显示首帧');
  clock.seek(5);
  tick(700);
  assert.equal(clock.frame, 5, '跳转后先显示指定帧');
  clock.toggle();
  tick(900);
  assert.equal(clock.raf, 0, '暂停画面就绪后不空转 RAF');
  clock.seek(5);
  assert.ok(clock.raf, '暂停中 seek 重新唤醒 RAF');
  tick(950);
  assert.equal(clock.raf, 0, '暂停跳帧绘制后再次休眠');
  clock.toggle();
  tick(1100);
  assert.equal(clock.frame, 5, '恢复播放时不计入暂停期间的耗时');
  tick(1150);
  assert.equal(clock.frame, 6, '恢复后按新时钟推进');
  clock.stop();

  const { player: preview } = makePlayer(energyFlash);
  preview._tick(100);
  preview._tick(175); // 第 2 帧，已累积半帧
  const [first, second] = preview.cache;
  const inst = preview.inst;
  const gen = preview.gen;
  preview.configure({ ...inst.p, ...inst.adv });
  assert.equal(preview.gen, gen, '重复的参数输入不丢弃当前播放缓存');
  preview.configure({ ...inst.p, ...inst.adv, repeat: 3 });
  assert.deepEqual([inst.adv.repeat, inst.total], [3, 30], '整份参数仍更新导出重复次数和总帧数');
  assert.equal(preview.cache[0], first, '仅改重复次数保留已缓存的首帧');
  assert.equal(preview.cache[1], second, '仅改重复次数保留当前帧缓存');
  preview._tick(200);
  assert.equal(preview.frame, 2, '导出参数不打断播放时钟或丢失累积的半帧');
  preview.toggle();
  preview._tick(250);
  const pending = preview.prefetchId;
  preview.configure({ scale: 2 });
  assert.equal(inst.adv.scale, 2, '更新导出倍率');
  assert.equal(preview.cache[1], second, '仅改导出倍率保留缓存');
  runIdle(pending);
  assert.ok(preview.cache[3], '导出参数改变后原预取任务继续补帧');
  for (const [key, value] of Object.entries({ rays: 12, seed: 2, size: 24, frames: 8, speed: 2, loop: true, bloom: 0 })) {
    const stale = preview.prefetchId;
    assert.ok(preview.cache[preview.frame] && idleTasks.has(stale), `修改 ${key} 前已有缓存和预取任务`);
    preview.configure({ ...inst.p, ...inst.adv, repeat: 2, [key]: value });
    assert.equal(preview.cache.length, 0, `修改 ${key} 作废所有缓存帧`);
    assert.ok(!idleTasks.has(stale), `修改 ${key} 取消旧预取任务`);
    preview._tick(300);
  }
  preview.stop();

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

  const interactive = makePlayer({ ...def, interactive: true });
  interactive.player.playing = false;
  interactive.emit('pointerdown', touch);
  assert.equal(interactive.player.inst.aim.active, true, '按下立即瞄准');
  interactive.emit('click', touch);
  assert.equal(interactive.player.playing, false, '点击不重播循环特效');
  interactive.player._prefetch(interactive.player.gen);
  assert.equal(interactive.renders.length, 0, '交互瞄准期间不得预取');
  assert.equal(interactive.player.cache.some(Boolean), false, '交互帧不得进入非交互缓存');
  assert.equal(idleTasks.size, 0, '交互瞄准时不应安排预取任务');
  interactive.emit('pointerleave');
  interactive.player._paint(0);
  assert.equal(interactive.player.cache[0][0], 0, '静态帧进入缓存');
  interactive.emit('pointermove', { ...touch, clientY: 35 });
  interactive.player._tick(1);
  assert.equal(interactive.player.image.data[0], 50, '瞄准活动时重新渲染交互方向');
  assert.equal(interactive.player.cache[0][0], 0, '交互方向不能覆盖静态帧缓存');
  interactive.emit('pointercancel');
  interactive.player._tick(2);
  assert.equal(interactive.player.inst.aim.active, false, '取消触摸即退出瞄准');
  assert.equal(interactive.player.image.data[0], 0, '取消后下一帧恢复静态缓存，不留瞄准残影');
  interactive.renders.length = 0;
  const interactiveId = interactive.player.prefetchId;
  interactive.emit('pointerdown', touch);
  runIdle(interactiveId);
  assert.equal(interactive.renders.length, 0, '瞄准状态变化后过期任务不得渲染');
  assert.equal(interactive.player.cache.length, 1, '过期交互任务不得写入新缓存帧');
  interactive.player.stop();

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
  hidden.player.configure({ size: 24 });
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
  fallback.player.configure({ size: 24 });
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

console.log('播放器：点击重播与瞄准、末帧静置、播放时钟、缓存失效与暂停预取通过');

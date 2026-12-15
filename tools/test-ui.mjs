import assert from 'node:assert/strict';
import { EffectList } from '../src/ui/list.js';

// Expired and future quiet deadlines exercise both real scheduling paths.
const previousDocument = globalThis.document;
const previousWindow = globalThis.window;
globalThis.document = { hidden: false };
globalThis.window = { innerHeight: 100 };
try {
  let posters = 0, pumps = 0, ensures = 0, builds = 0;
  const row = { anim: true, poster: false };
  const list = Object.assign(Object.create(EffectList.prototype), {
    paused: false, scrollUntil: performance.now() + 10000, dirty: false,
    rows: [row], vis: [], motion: true, reduceMotion: false,
    _poster() { posters++; row.poster = true; return true; },
    _build() { builds++; return false; },
    _pump() { pumps++; },
  });
  list._pumpStep();
  assert.equal(posters, 0, '滚动缓冲期不能同步生成海报');
  assert.equal(pumps, 0, '滚动缓冲期不能持续排空闲任务');
  assert.equal(list.dirty, true, '保留停滚后的待办');
  list.scrollUntil = 0;
  list._pumpStep();
  assert.equal(posters, 1, '停滚后恢复海报生成');
  assert.equal(pumps, 1, '停滚后继续后台队列');
  assert.equal(builds, 0, '生成海报的回调不应再叠加精灵表渲染');

  const batchOrder = [];
  const batchRows = [0, 1].map(id => ({ id, poster:true, inst:{}, sheetDone:0, sheetTotal:3 }));
  const batchList = Object.assign(Object.create(EffectList.prototype), {
    paused:false, scrollUntil:0, rows:[], vis:batchRows,
    motion:true, reduceMotion:false, buildCursor:0,
    _build(r) { batchOrder.push(r.id); r.sheetDone++; return true; },
    _pump() {},
  });
  batchList._pumpStep();
  assert.deepEqual(batchOrder, [0], '每个空闲回调只处理一张卡片的建表批次');
  batchList._pumpStep();
  assert.deepEqual(batchOrder, [0, 1], '后续回调轮转到下一张卡片');

  const rendered = [], uploads = [];
  const probeRow = {
    poster: false, posterProbe: null, slow: false, size: 64, cost: 0,
    el: { getBoundingClientRect: () => ({ top: 0, bottom: 50 }) },
    inst: {
      frames: 8, loop: false,
      renderFrame(frame) {
        rendered.push(frame);
        const data = new Uint8ClampedArray(4);
        data[3] = frame * 32;
        return { data };
      },
    },
    image: { data: new Uint8ClampedArray(4) },
    ctx: { putImageData() { uploads.push(1); } },
  };
  const probeList = Object.assign(Object.create(EffectList.prototype), {
    scrollUntil: 0, slowThumb: 32,
    _ensure() { return true; },
    _adapt() {},
  });
  while (!probeRow.poster || probeRow.posterProbe) {
    const before = rendered.length;
    assert.equal(probeList._poster(probeRow), true);
    assert.equal(rendered.length - before, 1, '每个海报候选回调最多渲染一帧');
  }
  assert.equal(rendered.length, 7, '分批扫描所有唯一候选帧');
  assert.equal(probeRow.posterFrame, 6, '分批扫描仍保留覆盖度最高的候选帧');
  assert.ok(uploads.length > 1, '发现更佳候选时更新海报画布');
  const blankRow = {
    poster: false, posterProbe: null, slow: false, size: 32, cost: 0,
    el: { getBoundingClientRect: () => ({ top: 0, bottom: 50 }) },
    inst: { frames:16, loop:false, renderFrame:() => ({ data:new Uint8ClampedArray(4) }) },
    image: { data:new Uint8ClampedArray(4) }, ctx: { putImageData() {} },
  };
  assert.equal(probeList._poster(blankRow), true);
  assert.equal(blankRow.poster, true, '即使首选帧透明，也先落一张海报并继续候选扫描');

  const builtFrames = [];
  let demotions = 0;
  const buildRow = {
    sheetDone: 0, sheetTotal: 3, steps: [0, 1, 2],
    inst: { renderFrame(frame) { builtFrames.push(frame); return { w:1, h:1, data:new Uint8ClampedArray(4) }; } },
    buf: { data: new Uint8ClampedArray(12) }, frameCov: null, needRebuild: false,
  };
  const buildList = Object.assign(Object.create(EffectList.prototype), {
    _beginSheet() { return true; },
    _adapt(r) { r.needRebuild = true; },
    _demote(r) { demotions++; r.needRebuild = false; r.sheetDone = 0; },
  });
  assert.equal(buildList._build(buildRow), true, '降档后应重新进入建表队列');
  assert.equal(builtFrames.length, 1, '检测到重帧后不继续构建高分辨率帧');
  assert.equal(demotions, 1, '重帧后立即降档');
  const resetRow = { posterProbe:{}, frameCov:new Float64Array(3), steps0:[0,1,2] };
  EffectList.prototype._resetInst.call({}, resetRow);
  assert.equal(resetRow.posterProbe, null, '参数修改清除尚未完成的海报候选');
  assert.equal(resetRow.frameCov, null, '参数修改后不复用旧帧数的覆盖度缓存');
  assert.equal(resetRow.steps0, null);

  const duringScroll = {
    scrollUntil: performance.now() + 10000,
    _ensure() { ensures++; throw new Error('滚动时不得分配实例'); },
  };
  assert.equal(EffectList.prototype._poster.call(duringScroll, { poster: false }), false);
  assert.equal(ensures, 0);
  const outside = { visible: false, picked: false, inst: {}, image: {}, buf: {}, sheet: {}, poster: true };
  const inside = { visible: true, picked: false, inst: {}, image: {}, sheet: {} };
  const visibleInst = inside.inst;
  const cache = Object.assign(Object.create(EffectList.prototype), { rows: [outside, inside] });
  cache._trim();
  assert.equal(outside.inst, null, '远离视口释放特效实例');
  assert.equal(outside.image, null);
  assert.equal(outside.buf, null);
  assert.equal(outside.sheet, null);
  assert.equal(outside.poster, true, '保留画布海报');
  assert.equal(inside.inst, visibleInst, '预热区内实例不受影响');
  let rebuilt = 0;
  const returning = Object.assign(Object.create(EffectList.prototype), {
    paused: false, scrollUntil: 0, dirty: true, rows: [outside], vis: [outside],
    motion: true, reduceMotion: false, buildCursor: 0,
    _ensure(r) { r.inst = {}; return true; },
    _build(r) { rebuilt++; r.sheetDone = 1; r.sheetTotal = 1; r.sheet = {}; return false; },
    _pump() {},
  });
  returning._pumpStep();
  assert.equal(rebuilt, 1, '返回视口后从保留海报恢复动画建表');
  const coarseRow = { slow:false, size:32, cost:0, needRebuild:false };
  EffectList.prototype._adapt.call({ slowThumb:32 }, coarseRow, 120);
  assert.equal(coarseRow.slow, false, '已是低分辨率的触屏卡片不应触发同尺寸重建');
  assert.equal(coarseRow.needRebuild, false);
  const coarseHeavy = { slow:false, size:48, cost:0, needRebuild:false };
  EffectList.prototype._adapt.call({ slowThumb:32 }, coarseHeavy, 120);
  assert.equal(coarseHeavy.needRebuild, true, '触屏重特效可降至 32px');
  const desktopRow = { slow:false, size:96, cost:0, needRebuild:false };
  EffectList.prototype._adapt.call({ slowThumb:64 }, desktopRow, 120);
  assert.equal(desktopRow.needRebuild, true, '桌面重特效仍请求降档重建');
} finally {
  if (previousDocument === undefined) delete globalThis.document;
  else globalThis.document = previousDocument;
  if (previousWindow === undefined) delete globalThis.window;
  else globalThis.window = previousWindow;
}
console.log('UI 调度：滚动暂停、逐帧海报切片、视口外缓存释放与返回重建全部通过');

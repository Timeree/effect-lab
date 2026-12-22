import assert from 'node:assert/strict';
import { defineEffect } from '../src/core/index.js';
import { EffectList } from '../src/ui/list.js';

// Expired and future quiet deadlines exercise both real scheduling paths.
const previousDocument = globalThis.document;
const previousWindow = globalThis.window;
const previousImageData = globalThis.ImageData;
globalThis.document = { hidden: false };
globalThis.window = { innerHeight: 100 };
globalThis.ImageData = class ImageData {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.data = new Uint8ClampedArray(width * height * 4);
  }
};
try {
  const ensureList = Object.assign(Object.create(EffectList.prototype), {
    thumb:48, slowThumb:32, getParams:() => ({}),
  });
  const ensureRow = (id) => ({
    def:defineEffect({ id, name:id, category:'misc', params:{}, schema:[], render() {} }),
    slow:false, size:0, canvas:{ width:0, height:0 },
  });
  for (const id of ['exp.116','exp.114','exp.132','light.rays']) {
    const row = ensureRow(id);
    assert.equal(ensureList._ensure(row), true);
    assert.equal(row.size, 32, `${id} 首次建实例应使用低分辨率档`);
  }
  const ordinaryRow = ensureRow('magic.circle');
  assert.equal(ensureList._ensure(ordinaryRow), true);
  assert.equal(ordinaryRow.size, 48, '普通触屏特效首次建实例保留 48px');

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
    scrollUntil: 0, slowThumb: 32, motion: true, reduceMotion: false,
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
  const staticFrames = [];
  const staticPoster = {
    poster:false, posterProbe:null, slow:false, size:32, cost:0,
    el:{ getBoundingClientRect:() => ({ top:0, bottom:50 }) },
    inst:{ frames:8, loop:true, renderFrame(frame) { staticFrames.push(frame); return { data:new Uint8ClampedArray(4) }; } },
    image:{ data:new Uint8ClampedArray(4) }, ctx:{ putImageData() {} },
  };
  const staticList = Object.assign(Object.create(EffectList.prototype), {
    scrollUntil:0, slowThumb:32, motion:false, reduceMotion:false,
    _ensure() { return true; }, _adapt() {},
  });
  assert.equal(staticList._poster(staticPoster), true);
  assert.deepEqual(staticFrames, [7], '静止预览直接取动画最后一帧');
  assert.equal(staticPoster.posterFrame, 7);
  assert.equal(staticPoster.posterProbe, null, '静止预览不扫描其它候选帧');
  const reducedFrames = [];
  const reducedPoster = {
    poster:false, posterProbe:null, slow:false, size:32, cost:0,
    el:{ getBoundingClientRect:() => ({ top:0, bottom:50 }) },
    inst:{ frames:8, loop:true, renderFrame(frame) { reducedFrames.push(frame); return { data:new Uint8ClampedArray(4) }; } },
    image:{ data:new Uint8ClampedArray(4) }, ctx:{ putImageData() {} },
  };
  const reducedList = Object.assign(Object.create(EffectList.prototype), {
    scrollUntil:0, slowThumb:32, motion:true, reduceMotion:true,
    _ensure() { return true; }, _adapt() {},
  });
  assert.equal(reducedList._poster(reducedPoster), true);
  assert.deepEqual(reducedFrames, [7], '系统减少动态也只生成末帧海报');

  const holdRow = {
    frameCov: new Float64Array([10, 100, 80, 2]), sheetTotal: 4,
    inst: { loop:false, hold:0 },
  };
  EffectList.prototype._finishSheet.call({}, holdRow);
  assert.equal(holdRow.playTotal, 3, '自然播放仍裁掉几乎透明的尾部');
  assert.equal(holdRow.holdAt, 3, '单次自然休息必须停在精灵表真正末帧');

  const naturalBlits = [];
  const naturalRow = {
    anim:true, inst:{ fps:10 }, sheet:{}, sheetDone:4, sheetTotal:4,
    frame:2, frameAt:performance.now() - 1000, holdUntil:0,
    playFrom:0, playTotal:3, playRate:10, rest:1, holdAt:3,
  };
  const naturalList = Object.assign(Object.create(EffectList.prototype), {
    motion:true, reduceMotion:false, paused:false, lastTick:0, slowTicks:0,
    maxAnim:30, cursor:0, vis:[naturalRow],
    _blit(r) { naturalBlits.push(r.frame); }, _schedule() {},
  });
  naturalList._tick(performance.now());
  assert.equal(naturalRow.frame, 3, '单次自然播完时实际贴出精灵表真正末帧');
  assert.ok(naturalRow.holdUntil > performance.now(), '末帧按休息时长保持');
  naturalRow.holdUntil = 1;
  naturalList._tick(performance.now());
  assert.equal(naturalRow.frame, 0, '休息结束后从播放起始帧重新开始');
  assert.equal(naturalRow.holdUntil, 0);
  assert.equal(naturalBlits.length, 2);

  const blitted = [];
  const frozenSheet = {
    def:{ loop:true }, sheet:{}, sheetDone:8, sheetTotal:8, frame:3,
    playFrom:1, playTotal:6, lo0:1, holdAt:5, frameAt:100, holdUntil:200,
    rebuilding:false, canvas:{ width:8, height:8 },
  };
  const cleared = [];
  const pendingSheet = {
    poster:true, posterProbe:{}, posterFrame:3, sheet:null,
    ctx:{ clearRect(...args) { cleared.push(args); } }, canvas:{ width:8, height:8 },
  };
  const motionList = Object.assign(Object.create(EffectList.prototype), {
    motion:true, reduceMotion:false, rows:[frozenSheet,pendingSheet],
    _blit(r) { blitted.push(r.frame); }, _kick() {}, _pump() {},
  });
  motionList.setMotion(false);
  assert.equal(frozenSheet.frame, 7, '暂停时已建精灵表定格在最后一帧');
  assert.deepEqual(blitted, [7]);
  assert.equal(frozenSheet.frameAt, 0, '暂停时清除旧播放时钟');
  assert.equal(frozenSheet.holdUntil, 0);
  assert.deepEqual(cleared, [[0,0,8,8]], '无法可靠取得末帧时宁可清空，不展示第一帧');
  assert.equal(pendingSheet.poster, false);
  motionList.setMotion(true);
  assert.equal(frozenSheet.frame, 1, '恢复动效从动画有效起始帧开始');
  assert.deepEqual(blitted, [7,1]);

  const preferenceFrames = [];
  const preferenceRow = {
    sheet:{}, sheetDone:4, sheetTotal:4, frame:2, lo0:1,
    rebuilding:false, frameAt:50, holdUntil:100,
  };
  const preferenceList = Object.assign(Object.create(EffectList.prototype), {
    motion:true, reduceMotion:false, rows:[preferenceRow],
    _blit(r) { preferenceFrames.push(r.frame); }, _kick() {}, _pumpSoon() {},
    _pump() {},
  });
  preferenceList._setReduceMotion(true);
  assert.equal(preferenceRow.frame, 3, '启用系统减少动态时冻结在精灵表末帧');
  preferenceList._setReduceMotion(false);
  assert.equal(preferenceRow.frame, 1, '关闭系统减少动态后从起始帧重新计时');
  assert.deepEqual(preferenceFrames, [3,1]);
  preferenceList.setMotion(false);
  preferenceList._setReduceMotion(true);
  preferenceList._setReduceMotion(false);
  assert.equal(preferenceRow.frame, 3, '用户手动关闭动效时，系统偏好切换不能重启');

  const pausedRow = {
    anim:true, inst:{ fps:10 }, sheet:{}, sheetDone:4, sheetTotal:4,
    frame:2, frameAt:100, holdUntil:200, playFrom:0, playTotal:4, playRate:10,
  };
  const pauseList = Object.assign(Object.create(EffectList.prototype), {
    paused:false, motion:true, reduceMotion:false, lastTick:0, slowTicks:0,
    maxAnim:30, cursor:0, rows:[pausedRow], vis:[pausedRow],
    _kick() {}, _pump() {}, _schedule() {}, _blit() {},
  });
  pauseList.pause();
  assert.equal(pausedRow.frame, 2, '打开 modal 暂停时保留已显示帧');
  assert.equal(pausedRow.frameAt, 0, '暂停清除过期的播放时间锚');
  assert.equal(pausedRow.holdUntil, 0, '暂停清除单次特效的休息计时');
  pauseList.resume();
  pauseList._tick(performance.now() + 60000);
  assert.equal(pausedRow.frame, 2, 'modal 恢复后从原显示帧继续而非追赶暂停时长');
  assert.ok(pausedRow.frameAt > 0, '恢复后为当前帧建立新的时间锚');

  const scrollQuietRow = { picked:true };
  const scrollQuietList = Object.assign(Object.create(EffectList.prototype), {
    paused:false, motion:false, reduceMotion:false, rows:[scrollQuietRow], vis:[scrollQuietRow],
    raf:0, pumpId:0, cancelIdle() {},
  });
  scrollQuietList._kick();
  assert.equal(scrollQuietList.vis.length, 0, '停滚重选也必须尊重手动关闭的动态');
  assert.equal(scrollQuietRow.picked, false);
  assert.equal(scrollQuietList.raf, 0, '停滚后不重新安排动画帧');
  scrollQuietList.dirty = false;
  let quietPumps = 0;
  scrollQuietList._pump = () => { quietPumps++; };
  scrollQuietList._onScrollQuiet();
  assert.equal(scrollQuietList.vis.length, 0, 'scroll quiet 不会重选已手动关闭的动效');
  assert.equal(scrollQuietList.dirty, true, '滚动安静后仍记录静态海报待办');
  assert.equal(quietPumps, 1, '静态海报只通过空闲队列继续处理');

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
  if (previousImageData === undefined) delete globalThis.ImageData;
  else globalThis.ImageData = previousImageData;
}
console.log('UI 调度：滚动暂停、逐帧海报切片、视口外缓存释放与返回重建全部通过');

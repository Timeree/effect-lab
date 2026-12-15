import assert from 'node:assert/strict';
import { EffectList } from '../src/ui/list.js';

// Exercise the scheduling boundary without mocking frame rendering or browser
// timing: expired and future quiet deadlines choose the two real pump paths.
const previousDocument = globalThis.document;
globalThis.document = { hidden: false };
try {
  let posters = 0, pumps = 0, ensures = 0;
  const row = { anim: true, poster: false };
  const list = Object.assign(Object.create(EffectList.prototype), {
    paused: false, scrollUntil: performance.now() + 10000, dirty: false,
    rows: [row], vis: [], motion: true, reduceMotion: false,
    _poster() { posters++; row.poster = true; return true; },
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
  const coarseRow = { slow:false, size:64, cost:0, needRebuild:false };
  EffectList.prototype._adapt.call({}, coarseRow, 120);
  assert.equal(coarseRow.slow, false, '已是低分辨率的触屏卡片不应触发同尺寸重建');
  assert.equal(coarseRow.needRebuild, false);
  const desktopRow = { slow:false, size:96, cost:0, needRebuild:false };
  EffectList.prototype._adapt.call({}, desktopRow, 120);
  assert.equal(desktopRow.needRebuild, true, '桌面重特效仍请求降档重建');
} finally {
  if (previousDocument === undefined) delete globalThis.document;
  else globalThis.document = previousDocument;
}
console.log('UI 调度：滚动暂停/停滚恢复、视口外缓存释放与返回重建全部通过');

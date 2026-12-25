// 像素特效实验室 · 网页入口
// 界面层：列表浏览、大屏预览、调参、收藏、导出；算法全部在 src/effects/**。
import { CATEGORIES, CATEGORY_MAP, listEffects, ADVANCED_SCHEMA, createEffect } from '../core/index.js';
import '../effects/index.js';
import { $, $$, h, icon, toast } from './dom.js';
import { buildControls } from './controls.js';
import { Player } from './player.js';
import { SheetView } from './sheet.js';
import { EffectList } from './list.js';
import { exportSheet, exportFrame, exportJSON, exportBatch } from './exporter.js';

const STORE_KEY = 'pixel-vfx-lab:v2';
const effects = listEffects();
const byId = new Map(effects.map((d) => [d.id, d]));

// ---------- 状态（按特效保存参数与收藏，刷新后仍在） ----------
function loadState() {
  try {
    const value = JSON.parse(localStorage.getItem(STORE_KEY));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  } catch { return {}; }
}
const state = loadState();
const savedParams = state.params && typeof state.params === 'object' && !Array.isArray(state.params) ? state.params : {};
state.params = Object.fromEntries(Object.entries(savedParams)
  .filter(([id, params]) => byId.has(id) && params && typeof params === 'object' && !Array.isArray(params)));
state.favs = Array.isArray(state.favs) ? state.favs.filter((id) => byId.has(id)) : [];
state.category = state.category || 'all';
if (state.category !== 'all' && state.category !== 'fav' && !CATEGORY_MAP.has(state.category)) state.category = 'all';
state.bg = ['grid', 'dark', 'ground', 'light'].includes(state.bg) ? state.bg : 'grid';
state.blend = state.blend === 'add' ? 'add' : 'normal';
state.playbackFilter = ['all', 'loop', 'once'].includes(state.playbackFilter) ? state.playbackFilter : 'all';
state.sort = state.sort === 'name' ? 'name' : 'category';
state.loopPlayback = state.loopPlayback !== false;
state.motion = state.motion !== false;
if (!byId.has(state.effectId)) state.effectId = effects[0] ? effects[0].id : null;

const favSet = new Set(state.favs);
const isFav = (id) => favSet.has(id);

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* 隐私模式忽略 */ }
}

// 高级参数的默认值（与 EffectInstance 内部一致），避免为取默认值而实例化特效
function defaultParams(def) {
  return {
    ...def.params,
    seed: 1, size: 64, zoom: 1, frames: def.frames || 12,
    speed: 1, repeat: 1, loop: def.loop, scale: 1, alphaLevels: 0,
    ...def.post,
  };
}
function paramsOf(id) {
  return { ...defaultParams(byId.get(id)), ...(state.params[id] || {}) };
}

// ---------- 元素 ----------
const el = {
  search: $('#search'), searchClear: $('#search-clear'), catBar: $('#cat-bar'), list: $('#list'),
  motion: $('#btn-motion'),
  modal: $('#modal'), title: $('#fx-title'), desc: $('#fx-desc'), chips: $('#fx-chips'),
  eyebrow: $('#fx-eyebrow'),
  fav: $('#btn-fav'), wrap: $('#canvas-wrap'), canvas: $('#preview'), hint: $('#hint'),
  view: $('#btn-view'), viewMenu: $('#view-menu'),
  play: $('#btn-play'), prev: $('#btn-prev'), next: $('#btn-next'), scrub: $('#scrub'),
  frameLabel: $('#frame-label'), loop: $('#chk-loop'),
  sheetInfo: $('#sheet-info'), quickParams: $('#quick-params'),
  fxParams: $('#fx-params'), fxMore: $('#fx-more'), advParams: $('#adv-params'),
  foldMore: $('#fold-more'), moreCount: $('#more-count'), advSummary: $('#adv-summary'),
};

// 控件和参数状态始终同步；耗时帧尚在计算时，只留下一份最新的连续输入。
let pendingParams = null;
const player = new Player(el.canvas, el.wrap, (frame, inst) => {
  onFrame(frame, inst);
  flushParams();
});
const sheet = new SheetView($('#sheet-scroll'), $('#sheet-inner'), $('#sheet'), $('#sheet-cursor'),
  (f) => { player.playing = false; player.seek(f); },
  (info) => { el.sheetInfo.textContent = info || ''; }, $('#sheet-ruler'));
const list = new EffectList(el.list, {
  getParams: paramsOf,
  onOpen: open,
  isFav,
  onFav: toggleFav,
});
let returnFocus = null;

list.setMotion(state.motion);

function syncMotion() {
  const on = state.motion !== false;
  el.motion.setAttribute('aria-pressed', on ? 'true' : 'false');
  el.motion.querySelector('span').textContent = list.reduceMotion ? '减少动态' : on ? '暂停动效' : '播放动效';
  el.motion.title = list.reduceMotion ? '系统减少动态偏好已启用；列表预览保持静态' : on ? '暂停列表动效（M）' : '恢复列表动效（M）';
  el.motion.querySelector('use').setAttribute('href', on ? '#i-pause' : '#i-play');
}
function toggleMotion() {
  state.motion = state.motion === false;
  save();
  syncMotion();
  list.setMotion(state.motion);
  toast(state.motion ? '列表动效已开启' : '列表动效已关闭 · 只显示静态帧', 1500);
}
el.motion.addEventListener('click', () => toggleMotion());
syncMotion();
if (window.matchMedia) {
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduced.addEventListener) reduced.addEventListener('change', syncMotion);
  else if (reduced.addListener) reduced.addListener(syncMotion);
}

if (location.search.includes('debug')) {
  window.__fxList = list;
  window.__fxSheet = sheet;
  window.__fxPlayer = player;
  window.__fxExportSheet = exportSheet;
}

let fxControls = null, moreControls = null, advControls = null, quickControls = null;

// 尺寸 / 帧数放在导出按钮上方，其余高级参数留在右侧折叠里
const QUICK_ADV_KEYS = ['size', 'frames'];
const quickAdvSchema = ADVANCED_SCHEMA.filter((f) => QUICK_ADV_KEYS.includes(f.key));
const advSchema = ADVANCED_SCHEMA.filter((f) => !QUICK_ADV_KEYS.includes(f.key));

// ---------- 左侧分类 ----------
function renderCats() {
  const focusedCat = document.activeElement?.closest?.('#cat-bar [data-cat]')?.dataset.cat || null;
  const counts = new Map();
  for (const d of effects) counts.set(d.category, (counts.get(d.category) || 0) + 1);

  const item = (id, name, n) => {
    const on = !el.search.value.trim() && state.category === id;
    return h('button', {
      class: 'tab' + (on ? ' on' : ''),
      'data-cat': id,
      'aria-pressed': String(on),
      title: name,
      onclick: () => {
        // 搜索覆盖整个特效库；显式选择分类时退出搜索，回到该组的第一行。
        el.search.value = '';
        syncSearchClear();
        state.category = id;
        save(); renderCats(); renderList();
        window.scrollTo(0, 0);
      },
    },
      icon(id === 'fav' ? 'star' : id),
      h('span', { class: 'tab-name', text: name }),
      h('span', { class: 'tab-count', text: String(n) }));
  };

  const nodes = [
    item('all', '全部特效', effects.length), item('fav', '我的收藏', favSet.size),
    h('span', { class: 'tab-heading', text: '特效分类' }),
  ];
  for (const c of CATEGORIES) {
    const n = counts.get(c.id);
    if (n) nodes.push(item(c.id, c.name, n));
  }
  el.catBar.replaceChildren(...nodes);
  if (focusedCat) {
    const next = $$('[data-cat]', el.catBar).find((button) => button.dataset.cat === focusedCat);
    if (next) next.focus({ preventScroll: true });
  }
  // 横滑分类栏在重建或重新打开页面后，仍能看到当前分类。
  if (matchMedia('(max-width: 960px)').matches) {
    const active = el.catBar.querySelector('.on');
    if (active) {
      const rect = active.getBoundingClientRect();
      if (rect.right > innerWidth || rect.left < 0) el.catBar.scrollLeft += rect.left + (rect.width - innerWidth) / 2;
    }
  }
}

function visibleEffects() {
  const q = el.search.value.trim().toLowerCase();
  let items = effects;
  if (q) {
    items = effects.filter((d) => {
      const cat = CATEGORY_MAP.get(d.category);
      return d.name.toLowerCase().includes(q)
        || d.id.includes(q)
        || (d.desc || '').toLowerCase().includes(q)
        || (cat && cat.name.includes(q));
    });
  } else if (state.category === 'fav') items = effects.filter((d) => favSet.has(d.id));
  else if (state.category !== 'all') {
    items = effects.filter((d) => d.category === state.category);
    if (state.category === 'experimental') items.reverse(); // 新编号优先，不改变全库及已有分享链接的顺序
  }
  if (state.playbackFilter !== 'all') items = items.filter((d) => d.loop === (state.playbackFilter === 'loop'));
  return state.sort === 'name' ? [...items].sort((a, b) => a.name.localeCompare(b.name, 'zh-CN')) : items;
}

let searchTimer = 0;
function renderList() {
  clearTimeout(searchTimer);
  searchTimer = 0;
  const items = visibleEffects();
  list.setItems(items);
  syncBatchButton();
  const category = CATEGORY_MAP.get(state.category);
  $('#library-title').textContent = el.search.value.trim() ? '搜索结果' : state.category === 'fav' ? '我的收藏' : category ? category.name : '全部特效';
  $('#result-info').textContent = `${items.length} 项`;
  if (!items.length) {
    const emptyFav = !el.search.value.trim() && state.category === 'fav' && !favSet.size;
    $('#empty-actions p').textContent = emptyFav
      ? '点击特效卡片上的星标，即可添加到收藏。' : '试试其他关键词，或恢复全部特效。';
    $('#btn-clear-filters').textContent = emptyFav ? '浏览全部特效' : '清除筛选';
  }
  $('#empty-actions').classList.toggle('hidden', items.length > 0);
}

// ---------- 收藏 ----------
function syncFavBtn() {
  const def = byId.get(state.effectId);
  const on = !!def && favSet.has(def.id);
  el.fav.classList.toggle('on', on);
  el.fav.title = on ? '取消收藏（F）' : '收藏（F）';
  el.fav.setAttribute('aria-label', on ? '取消收藏' : '收藏');
  el.fav.setAttribute('aria-pressed', String(on));
}

function toggleFav(id) {
  if (!id) return;
  if (favSet.has(id)) favSet.delete(id); else favSet.add(id);
  state.favs = [...favSet];
  save();
  list.setFav(id, isFav(id));
  renderCats();
  if (state.category === 'fav' && !el.search.value.trim()) renderList();
  if (id === state.effectId) syncFavBtn();
  toast(favSet.has(id) ? '已收藏' : '已取消收藏', 1200);
}

// ---------- 弹窗 ----------
let sheetExportTask = null;
let frameExportTask = null;
let batchExportTask = null;
let openedParams = null;
const exportSheetButton = $('#btn-export');
const exportFrameButton = $('#btn-export-frame');
const exportAllButton = $('#btn-export-all');

function syncBatchButton() {
  const count = list.rows.length;
  $('#batch-count').textContent = `${count} 项`;
  // 导出中即使收藏列表变空，也要保留取消按钮。
  exportAllButton.disabled = !batchExportTask && count === 0;
}

function cancelSheetExport() {
  if (!sheetExportTask) return false;
  const task = sheetExportTask;
  sheetExportTask = null;
  task.abort();
  clearProgress(exportSheetButton);
  exportSheetButton.querySelector('span').textContent = '导出图集';
  return true;
}

function resetFrameExport() {
  frameExportTask = null;
  exportFrameButton.querySelector('span').textContent = '当前帧';
  exportFrameButton.removeAttribute('aria-busy');
  exportFrameButton.removeAttribute('aria-disabled');
}

function cancelBatchExport() {
  if (!batchExportTask) return false;
  const task = batchExportTask;
  batchExportTask = null;
  task.abort();
  exportAllButton.querySelector('span').textContent = '批量导出';
  clearProgress(exportAllButton);
  syncBatchButton();
  return true;
}

function cancelRunningExports() {
  // 切换特效 / 关闭弹窗时静默取消；旧 Promise 的回调仍会经过身份检查。
  cancelSheetExport();
  cancelBatchExport();
  if (frameExportTask) {
    const task = frameExportTask;
    resetFrameExport();
    task.abort();
  }
}

// 比较进入详情前后的值，切换分享链接和随机切换时也要同步上一个特效。
function refreshEditedCard() {
  if (!openedParams) return;
  const now = paramsOf(state.effectId);
  if (Object.keys(now).some(k => !['scale', 'repeat', 'size'].includes(k) && now[k] !== openedParams[k])) {
    list.refresh(state.effectId);
  }
  openedParams = null;
}

function open(id) {
  const def = byId.get(id);
  if (!def) return;
  if (state.effectId !== id) { cancelRunningExports(); refreshEditedCard(); }
  if (el.modal.classList.contains('hidden')) returnFocus = document.activeElement;
  state.effectId = id;
  openedParams ??= paramsOf(id);
  el.modal.classList.remove('hidden');
  document.body.classList.add('modal-open');
  $('.shell').inert = true;
  list.pause(); // 弹窗打开时列表停止动画
  select(def);
  $('#btn-close').focus({ preventScroll: true });
  player.fit();
  if (location.hash.slice(1) !== id) setHash(id);
  save();
}

// 用 hash 记录当前特效（可分享 / 刷新还原）
function setHash(hash) {
  try {
    history.replaceState(null, '', hash ? '#' + hash : location.pathname + location.search);
  } catch {
    location.hash = hash || '';
  }
}

function close() {
  if (el.modal.classList.contains('hidden')) return;
  cancelRunningExports();
  if (pendingParams) { pendingParams = null; save(); }
  el.modal.classList.add('hidden');
  document.body.classList.remove('modal-open');
  $('.shell').inert = false;
  player.stop();
  sheet.clear();
  setViewMenu(false);
  refreshEditedCard();
  list.resume();
  setHash('');
  document.title = '特效实验室 · Effect Lab';
  const card = list.byId?.get(state.effectId)?.el;
  const target = returnFocus && returnFocus.isConnected
    && returnFocus !== document.body && returnFocus !== document.documentElement
    && typeof returnFocus.focus === 'function' ? returnFocus : card || el.search;
  if (target && typeof target.focus === 'function') target.focus({ preventScroll: true });
  returnFocus = null;
}

function currentDef() { return byId.get(state.effectId); }

// 默认只显示颜色 / 样式 / 开关和第一个数值，其余收进「更多参数」
function splitSchema(schema) {
  const primary = [], more = [];
  let hasNumeric = false;
  for (const f of schema) {
    const numeric = f.type === 'range' || f.type === 'int';
    if (!numeric) primary.push(f);
    else if (!hasNumeric) { primary.push(f); hasNumeric = true; }
    else more.push(f);
  }
  return { primary, more };
}

function select(def) {
  pendingParams = null;
  const p = paramsOf(def.id);
  player.setEffect(def, p);
  player.start();
  el.title.textContent = def.name;
  el.desc.textContent = def.desc || '';
  const cat = CATEGORY_MAP.get(def.category);
  el.eyebrow.replaceChildren(
    h('span', { class: 'dot', style: `background:${cat ? cat.color : '#8a94a0'}` }),
    h('b', { text: cat ? cat.name : def.category }),
    h('span', { text: '·' }),
    h('span', { class: 'mono', text: def.id }),
  );
  el.hint.textContent = def.interactive ? def.interactive.hint || '移动鼠标进行交互' : '';
  document.title = `${def.name} · 特效实验室`;

  const { primary, more } = splitSchema(def.schema);
  const defaults = defaultParams(def);
  fxControls = buildControls(el.fxParams, primary, p, onParam, defaults);
  moreControls = buildControls(el.fxMore, more, p, onParam, defaults);
  quickControls = buildControls(el.quickParams, quickAdvSchema, p, onParam, defaults);
  advControls = buildControls(el.advParams, advSchema, p, onParam, defaults);
  el.foldMore.classList.toggle('hidden', more.length === 0);
  el.moreCount.textContent = more.length ? `${more.length} 项` : '';
  updateChips();
  updateAdvSummary(p);
  syncFavBtn();
  sheet.set(def, p, player.inst.fit);
  syncTransport();
}

function updateChips() {
  const def = currentDef(), inst = player.inst;
  if (!def || !inst) return;
  const cat = CATEGORY_MAP.get(def.category);
  const chips = [
    h('span', { class: 'chip mono', text: `${inst.w}×${inst.h}` }),
    h('span', { class: 'chip mono', text: `${inst.frames} 帧 · ${inst.fps.toFixed(1)} fps` }),
    h('span', { class: 'chip', text: inst.loop ? '循环' : '单次' }),
  ];
  if (inst.repeat > 1) chips.push(h('span', { class: 'chip', text: `图集 ×${inst.repeat}` }));
  el.chips.replaceChildren(...chips);
}

function updateAdvSummary(p) {
  const def = currentDef(), inst = player.inst;
  const fps = inst ? inst.fps : def ? def.fps * p.speed * (p.frames / (def.frames || 12)) : 0;
  el.advSummary.textContent = `${p.size}px · ${p.frames}帧 · ${Math.round(fps)}fps · ×${p.repeat} · 种子${p.seed}`;
}

function onParam(key, value, live) {
  const id = state.effectId;
  const p = paramsOf(id);
  if (p[key] === value) return;
  p[key] = value;
  state.params[id] = p;
  if (live && player.waiting) { pendingParams = p; return; }
  applyParams(p);
}

function flushParams() {
  if (pendingParams) applyParams(pendingParams);
}

function applyParams(p) {
  pendingParams = null;
  const prev = player.inst.adv;
  player.configure(p);
  const next = player.inst.adv;
  if (prev.frames !== next.frames) syncTransport();
  if (['size', 'frames', 'speed', 'loop', 'repeat'].some(k => prev[k] !== next[k])) updateChips();
  if (['size', 'frames', 'speed', 'repeat', 'seed'].some(k => prev[k] !== next[k])) updateAdvSummary(p);
  sheet.set(currentDef(), p, player.inst.fit);
  save();
}

// ---------- 播放控制 ----------
function syncTransport() {
  const inst = player.inst;
  if (!inst) return;
  el.scrub.max = String(inst.frames - 1);
  el.loop.checked = state.loopPlayback;
  player.loopPlayback = state.loopPlayback;
  onFrame(player.frame, inst);
}

function setPlayIcon() {
  if (el.play.getAttribute('aria-label') === (player.playing ? '暂停' : '播放')) return;
  const use = el.play.querySelector('use');
  if (use) use.setAttribute('href', player.playing ? '#i-pause' : '#i-play');
  el.play.dataset.state = player.playing ? 'pause' : 'play';
  el.play.setAttribute('aria-label', player.playing ? '暂停' : '播放');
}

function onFrame(frame, inst) {
  el.scrub.value = String(frame);
  el.scrub.style.setProperty('--p', `${frame / Math.max(1, inst.frames - 1) * 100}%`);
  el.scrub.setAttribute('aria-valuetext', `第 ${frame + 1} 帧，共 ${inst.frames} 帧`);
  el.frameLabel.textContent = `帧 ${frame + 1} / ${inst.frames}`;
  setPlayIcon();
  sheet.setCursor(frame);
}

function setBg(bg) {
  state.bg = bg;
  save();
  el.wrap.classList.remove('bg-grid', 'bg-dark', 'bg-ground', 'bg-light');
  el.wrap.classList.add('bg-' + bg);
  for (const b of $$('#bg-switch button')) {
    const selected = b.dataset.bg === bg;
    b.classList.toggle('on', selected);
    b.setAttribute('aria-pressed', String(selected));
  }
}

function setBlend(blend) {
  state.blend = blend;
  save();
  el.wrap.classList.toggle('add', blend === 'add');
  for (const b of $$('#blend-switch button')) {
    const selected = b.dataset.blend === blend;
    b.classList.toggle('on', selected);
    b.setAttribute('aria-pressed', String(selected));
  }
}

// ---------- 随机 / 重置 ----------
function hslHex(hue, s, l) {
  const f = (n) => {
    const k = (n + hue * 12) % 12, a = s * Math.min(l, 1 - l);
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  const v = (x) => Math.round(x * 255).toString(16).padStart(2, '0');
  return '#' + v(f(0)) + v(f(8)) + v(f(4));
}

function randomize() {
  const def = currentDef();
  if (!def) return;
  const p = paramsOf(def.id);
  const base = Math.random();
  for (const f of def.schema) {
    if (f.type === 'color') {
      if (/core|hot|ring/.test(f.key)) p[f.key] = hslHex(base, 0.6 + Math.random() * 0.4, 0.85 + Math.random() * 0.1);
      else if (/smoke|dark|crack|debris|dust/.test(f.key)) p[f.key] = hslHex(base, 0.06 + Math.random() * 0.18, 0.24 + Math.random() * 0.3);
      else p[f.key] = hslHex(base + (Math.random() - 0.5) * 0.12, 1, 0.5 + Math.random() * 0.1);
    } else if (f.type === 'range') {
      const step = f.step || 0.01;
      p[f.key] = Number((Math.round((f.min + Math.random() * (f.max - f.min)) / step) * step).toFixed(4));
    } else if (f.type === 'int') p[f.key] = Math.round(f.min + Math.random() * (f.max - f.min));
    else if (f.type === 'select') p[f.key] = f.options[Math.floor(Math.random() * f.options.length)][0];
    else if (f.type === 'bool') p[f.key] = Math.random() < 0.5;
  }
  p.seed = Math.floor(Math.random() * 1000);
  state.params[def.id] = p;
  applyParams(p); // 一并提交尚未显示的滑杆值（特别是帧数和时间轴上限）
  for (const f of def.schema) { fxControls.set(f.key, p[f.key]); moreControls.set(f.key, p[f.key]); }
  advControls.set('seed', p.seed);
  quickControls.set('size', p.size);
  quickControls.set('frames', p.frames);
}

function reset() {
  const def = currentDef();
  if (!def) return;
  delete state.params[def.id];
  select(def);
  save();
}

function shuffle() {
  if (!effects.length) return;
  open(effects[Math.floor(Math.random() * effects.length)].id);
}

// ---------- 导出 ----------
function sheetLabel(r) {
  return `${r.name} · ${r.w}×${r.h} px · ${(r.bytes / 1024).toFixed(1)} KB`;
}

function showProgress(button, done, total) {
  button.setAttribute('aria-busy', 'true');
  button.style.setProperty('--progress', `${done / total * 100}%`);
}

function clearProgress(button) {
  button.removeAttribute('aria-busy');
  button.style.removeProperty('--progress');
}

async function doExportSheet() {
  if (!player.inst) return;
  if (cancelSheetExport()) { toast('正在取消图集导出…'); return; }
  flushParams();
  // 与批量导出一样按参数独立取景，避免临时瞄准或后续调参影响分帧渲染。
  const source = player.inst;
  const inst = createEffect(source.def, { ...source.p, ...source.adv });
  const task = new AbortController();
  sheetExportTask = task;
  const label = exportSheetButton.querySelector('span');
  showProgress(exportSheetButton, 0, inst.total);
  label.textContent = `取消导出 · 0/${inst.total}`;
  try {
    const result = await exportSheet(inst, {
      signal: task.signal,
      onProgress: (done, total) => {
        if (sheetExportTask !== task) return;
        showProgress(exportSheetButton, done, total);
        label.textContent = `取消导出 · ${done}/${total}`;
      },
    });
    if (sheetExportTask === task) toast(sheetLabel(result));
  } catch (e) {
    if (sheetExportTask === task) {
      if (e.name === 'AbortError') toast('图集导出已取消');
      else { console.error(e); toast('导出失败：' + e.message); }
    }
  } finally {
    if (sheetExportTask === task) {
      sheetExportTask = null;
      clearProgress(exportSheetButton);
      label.textContent = '导出图集';
    }
  }
}

async function doExportFrame() {
  if (!player.inst || frameExportTask) return;
  flushParams();
  const task = new AbortController();
  frameExportTask = task;
  // 原生 disabled 会移走键盘焦点，重复激活由上面的任务检查拦截。
  exportFrameButton.setAttribute('aria-busy', 'true');
  exportFrameButton.setAttribute('aria-disabled', 'true');
  exportFrameButton.querySelector('span').textContent = '导出中…';
  try {
    const result = await exportFrame(player.inst, player.frame, { signal: task.signal });
    if (frameExportTask === task) toast(sheetLabel(result));
  } catch (e) {
    if (frameExportTask === task) { console.error(e); toast('导出失败：' + e.message); }
  } finally {
    if (frameExportTask === task) resetFrameExport();
  }
}

function doExportJSON() {
  if (!player.inst) return;
  flushParams();
  toast(exportJSON(player.inst).name);
}

async function doExportAll() {
  if (cancelBatchExport()) { toast('正在取消批量导出…'); return; }
  if (searchTimer) renderList();
  const items = list.rows.map(row => row.def);
  if (!items.length) return;
  const task = new AbortController();
  batchExportTask = task;
  const label = exportAllButton.querySelector('span');
  label.textContent = `取消批量导出 · 0/${items.length}`;
  showProgress(exportAllButton, 0, items.length);
  try {
    await exportBatch(items.map((def) => ({ def, params: paramsOf(def.id) })),
      (n, total, name) => {
        if (batchExportTask !== task) return;
        showProgress(exportAllButton, n - 1, total);
        label.textContent = `取消批量导出 · ${n}/${total}`;
        toast(`批量导出 ${n} / ${total}：${name}`, 5000);
      }, { signal: task.signal });
    if (batchExportTask === task) {
      toast(`已导出 ${items.length} 个图集（浏览器可能询问是否允许批量下载）`, 3200);
    }
  } catch (e) {
    if (batchExportTask === task) {
      if (e.name === 'AbortError') toast('批量导出已取消');
      else { console.error(e); toast('批量导出中断：' + e.message); }
    }
  } finally {
    if (batchExportTask === task) {
      batchExportTask = null;
      label.textContent = '批量导出';
      clearProgress(exportAllButton);
      syncBatchButton();
    }
  }
}

// ---------- 视图弹层 ----------
function setViewMenu(open) {
  el.viewMenu.classList.toggle('hidden', !open);
  el.view.setAttribute('aria-expanded', String(open));
}
el.view.addEventListener('click', () => setViewMenu(el.viewMenu.classList.contains('hidden')));
document.addEventListener('click', (e) => {
  if (el.viewMenu.classList.contains('hidden')) return;
  if (el.viewMenu.contains(e.target) || el.view.contains(e.target)) return;
  setViewMenu(false);
});

// ---------- 事件 ----------
window.addEventListener('pagehide', () => { if (pendingParams) save(); });
el.modal.addEventListener('click', (e) => { if (e.target === el.modal) close(); });
$('#btn-close').addEventListener('click', close);
el.fav.addEventListener('click', () => toggleFav(state.effectId));
$('#btn-shuffle').addEventListener('click', shuffle);
$('#bg-switch').addEventListener('click', (e) => {
  const v = e.target.dataset.bg;
  if (v) setBg(v);
});
$('#blend-switch').addEventListener('click', (e) => {
  const v = e.target.dataset.blend;
  if (v) setBlend(v);
});
el.play.addEventListener('click', () => player.toggle());
el.prev.addEventListener('click', () => { player.playing = false; player.seek(player.frame - 1); });
el.next.addEventListener('click', () => { player.playing = false; player.seek(player.frame + 1); });
el.scrub.addEventListener('input', () => { player.playing = false; player.seek(Number(el.scrub.value)); });
el.loop.addEventListener('change', () => { state.loopPlayback = el.loop.checked; player.loopPlayback = state.loopPlayback; save(); });
$('#btn-random').addEventListener('click', randomize);
$('#btn-reset').addEventListener('click', reset);
exportSheetButton.addEventListener('click', doExportSheet);
exportFrameButton.addEventListener('click', doExportFrame);
$('#btn-export-json').addEventListener('click', doExportJSON);
exportAllButton.addEventListener('click', doExportAll);

// 搜索输入防抖，避免每敲一个字就重建整张列表
function syncSearchClear() {
  const has = !!el.search.value;
  el.searchClear.classList.toggle('hidden', !has);
  const category = el.catBar.querySelector(`[data-cat="${state.category}"]`);
  const selected = !el.search.value.trim();
  category?.classList.toggle('on', selected);
  category?.setAttribute('aria-pressed', String(selected));
}
el.search.addEventListener('input', () => {
  syncSearchClear();
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => { renderList(); window.scrollTo(0, 0); }, 110);
});
el.searchClear.addEventListener('click', () => {
  el.search.value = '';
  syncSearchClear();
  renderList();
  el.search.focus();
});

$('#filter-playback').value = state.playbackFilter;
$('#sort-effects').value = state.sort;
$('#filter-playback').addEventListener('change', (e) => { state.playbackFilter = e.target.value; save(); renderList(); });
$('#sort-effects').addEventListener('change', (e) => { state.sort = e.target.value; save(); renderList(); });
$('#btn-clear-filters').addEventListener('click', () => {
  el.search.value = '';
  state.category = 'all';
  state.playbackFilter = 'all';
  $('#filter-playback').value = 'all';
  syncSearchClear();
  save(); renderCats(); renderList();
});

function isModalTabbable(node) {
  if (node.matches(':disabled') || node.tabIndex < 0) return false;
  if (node.closest('[hidden], [inert], [aria-hidden="true"], [aria-disabled="true"]')) return false;
  const visibility = getComputedStyle(node).visibility;
  if (visibility === 'hidden' || visibility === 'collapse') return false;
  if (!node.getClientRects().length) return false;
  // Chromium 的 closed details 后代仍可能有 rect；须逐层检查可见的 summary。
  for (let ancestor = node; ancestor && el.modal.contains(ancestor); ancestor = ancestor.parentElement) {
    if (getComputedStyle(ancestor).contentVisibility === 'hidden') return false;
    if (ancestor === node || ancestor.tagName !== 'DETAILS' || ancestor.open) continue;
    const summary = [...ancestor.children].find((child) => child.tagName === 'SUMMARY');
    if (!summary?.contains(node)) return false;
  }
  return true;
}

window.addEventListener('keydown', (e) => {
  if (e.defaultPrevented || e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return;
  if (e.shiftKey && e.key !== 'Tab') return;
  const modalOpen = !el.modal.classList.contains('hidden');
  const target = e.target instanceof Element ? e.target : null;
  const typing = target?.isContentEditable || target?.closest('input, select, textarea');

  if (!modalOpen) {
    if (typing) {
      if (target === el.search && e.key === 'Escape' && el.search.value) {
        e.preventDefault();
        el.search.value = '';
        syncSearchClear();
        renderList();
        el.search.blur();
      }
      return;
    }
    if (e.key === '/') { e.preventDefault(); el.search.focus(); }
    else if (e.key === 'r' || e.key === 'R') { e.preventDefault(); shuffle(); }
    else if (e.key === 'm' || e.key === 'M') { e.preventDefault(); toggleMotion(); }
    return;
  }

  if (e.key === 'Escape') {
    e.preventDefault();
    if (el.viewMenu.classList.contains('hidden')) close();
    else {
      setViewMenu(false);
      el.view.focus({ preventScroll: true });
    }
    return;
  }
  if (e.key === 'Tab') {
    const focusable = $$('#modal button, #modal input, #modal select, #modal textarea, #modal summary, #modal a[href], #modal [contenteditable="true"], #modal [tabindex]')
      .filter(isModalTabbable);
    if (!focusable.length) { e.preventDefault(); el.modal.focus(); return; }
    const first = focusable[0], last = focusable[focusable.length - 1];
    if (e.shiftKey && (document.activeElement === first || !el.modal.contains(document.activeElement))) {
      e.preventDefault(); last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !el.modal.contains(document.activeElement))) {
      e.preventDefault(); first.focus();
    }
    return;
  }
  if (typing) return;
  if (e.code === 'Space') {
    if (target?.closest('button, summary, a[href], [role="button"]')) return;
    e.preventDefault();
    player.toggle();
  } else if (e.code === 'ArrowLeft') { e.preventDefault(); player.playing = false; player.seek(player.frame - 1); }
  else if (e.code === 'ArrowRight') { e.preventDefault(); player.playing = false; player.seek(player.frame + 1); }
  else if (e.key === 'f' || e.key === 'F') { e.preventDefault(); toggleFav(state.effectId); }
  else if (e.key === 'b' || e.key === 'B') {
    e.preventDefault();
    const list = ['grid', 'dark', 'ground', 'light'];
    setBg(list[(list.indexOf(state.bg) + 1) % list.length]);
  }
});

function hashEffectId() {
  try { return decodeURIComponent(location.hash.slice(1)); } catch { return ''; }
}
window.addEventListener('hashchange', () => {
  const id = hashEffectId();
  if (byId.has(id) && (el.modal.classList.contains('hidden') || id !== state.effectId)) open(id);
  else if (!id) {
    if (!el.modal.classList.contains('hidden')) close();
    else if (location.hash) setHash('');
  }
  else {
    // 无效 hash 不代表任何界面状态；回到列表并移除过期/手输的 hash。
    if (!el.modal.classList.contains('hidden')) close();
    else setHash('');
  }
});

// ---------- 启动 ----------
renderCats();
setBg(state.bg);
setBlend(state.blend);
renderList();
syncFavBtn();
const hashId = hashEffectId();
if (byId.has(hashId)) open(hashId);
else if (location.hash) setHash('');

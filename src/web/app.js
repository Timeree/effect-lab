// 像素特效实验室 · 网页入口
// 这里只做界面：列表浏览、弹窗大屏预览、调参、导出；所有特效算法都在 src/effects/** 里。
import { CATEGORIES, CATEGORY_MAP, listEffects, createEffect, ADVANCED_SCHEMA } from '../core/index.js';
import '../effects/index.js';
import { $, $$, h, toast } from './dom.js';
import { buildControls } from './controls.js';
import { Player } from './player.js';
import { SheetView } from './sheet.js';
import { EffectList } from './list.js';
import { exportSheet, exportFrame, exportJSON, exportBatch } from './exporter.js';

const STORE_KEY = 'pixel-vfx-lab:v1';
const effects = listEffects();
const byId = new Map(effects.map((d) => [d.id, d]));

// ---------- 状态（按特效保存参数，刷新后仍在） ----------
function loadState() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
}
const state = loadState();
state.params = state.params || {};
state.category = state.category || 'all';
if (state.category !== 'all' && !CATEGORY_MAP.has(state.category)) state.category = 'all'; // 分类被移除后的兜底
state.bg = state.bg || 'grid';
state.blend = state.blend || 'normal';
state.loopPlayback = state.loopPlayback !== false;
if (!byId.has(state.effectId)) state.effectId = effects[0] ? effects[0].id : null;

function save() {
  try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* 隐私模式下忽略 */ }
}

function defaultParams(def) {
  const inst = createEffect(def);
  return { ...inst.p, ...inst.adv };
}

function paramsOf(id) {
  return { ...defaultParams(byId.get(id)), ...(state.params[id] || {}) };
}

// ---------- 元素 ----------
const el = {
  search: $('#search'), count: $('#count'), catBar: $('#cat-bar'), list: $('#list'),
  modal: $('#modal'), title: $('#fx-title'), desc: $('#fx-desc'), chips: $('#fx-chips'),
  wrap: $('#canvas-wrap'), canvas: $('#preview'), hint: $('#hint'),
  play: $('#btn-play'), prev: $('#btn-prev'), next: $('#btn-next'), scrub: $('#scrub'), frameLabel: $('#frame-label'), loop: $('#chk-loop'),
  sheetInfo: $('#sheet-info'), quickParams: $('#quick-params'),
  fxParams: $('#fx-params'), fxMore: $('#fx-more'), advParams: $('#adv-params'),
  foldMore: $('#fold-more'), moreCount: $('#more-count'), advSummary: $('#adv-summary'),
};

const player = new Player(el.canvas, el.wrap, onFrame);
const sheet = new SheetView($('#sheet-scroll'), $('#sheet-inner'), $('#sheet'), $('#sheet-cursor'),
  (f) => { player.playing = false; player.seek(f); },
  (info) => { el.sheetInfo.textContent = info || ''; });
const list = new EffectList(el.list, paramsOf, open);

let fxControls = null, moreControls = null, advControls = null, quickControls = null;

// 尺寸 / 帧数提到导出按钮上方,其余高级参数留在右侧折叠里
const QUICK_ADV_KEYS = ['size', 'frames'];
const quickAdvSchema = ADVANCED_SCHEMA.filter((f) => QUICK_ADV_KEYS.includes(f.key));
const advSchema = ADVANCED_SCHEMA.filter((f) => !QUICK_ADV_KEYS.includes(f.key));

// ---------- 列表页 ----------
function renderCats() {
  const counts = new Map();
  for (const d of effects) counts.set(d.category, (counts.get(d.category) || 0) + 1);
  const chip = (id, name, color, n) =>
    h('button', { class: 'cat-chip' + (state.category === id ? ' on' : ''), onclick: () => { state.category = id; save(); renderCats(); renderList(); } },
      color ? h('span', { class: 'cat-dot', style: `background:${color}` }) : null,
      name,
      h('b', { text: String(n) }));
  el.catBar.replaceChildren(
    chip('all', '全部', null, effects.length),
    ...CATEGORIES.filter((c) => counts.get(c.id)).map((c) => chip(c.id, c.name, c.color, counts.get(c.id)))
  );
}

function visibleEffects() {
  const q = el.search.value.trim().toLowerCase();
  if (q) return effects.filter((d) => d.name.toLowerCase().includes(q) || d.id.includes(q) || (d.desc || '').toLowerCase().includes(q));
  return effects.filter((d) => state.category === 'all' || d.category === state.category);
}

function renderList() {
  const items = visibleEffects();
  list.setItems(items);
  el.count.textContent = `${items.length} / ${effects.length}`;
}

// ---------- 弹窗 ----------
function open(id) {
  const def = byId.get(id);
  if (!def) return;
  state.effectId = id;
  el.modal.classList.remove('hidden');
  document.body.classList.add('modal-open');
  list.pause(); // 弹窗打开时列表停止动画
  select(def);
  player.start();
  player.fit();
  if (location.hash.slice(1) !== id) setHash(id);
  save();
}

// 用 hash 记录当前特效（可分享 / 刷新还原）；file:// 下部分浏览器禁止 replaceState，退化为直接改 hash
function setHash(hash) {
  try {
    history.replaceState(null, '', hash ? '#' + hash : location.pathname + location.search);
  } catch {
    location.hash = hash || '';
  }
}

function close() {
  if (el.modal.classList.contains('hidden')) return;
  el.modal.classList.add('hidden');
  document.body.classList.remove('modal-open');
  player.stop();
  list.resume();
  list.refresh(state.effectId);
  setHash('');
}

function currentDef() { return byId.get(state.effectId); }

// 默认只显示颜色 / 样式 / 开关和第一个数值，其余收进"更多参数"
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
  const p = paramsOf(def.id);
  player.setEffect(def, p);
  el.title.textContent = def.name;
  el.desc.textContent = def.desc || '';
  el.hint.textContent = def.interactive ? def.interactive.hint || '移动鼠标进行交互' : '';
  const { primary, more } = splitSchema(def.schema);
  fxControls = buildControls(el.fxParams, primary, p, onParam);
  moreControls = buildControls(el.fxMore, more, p, onParam);
  quickControls = buildControls(el.quickParams, quickAdvSchema, p, onParam);
  advControls = buildControls(el.advParams, advSchema, p, onParam);
  el.foldMore.classList.toggle('hidden', more.length === 0);
  el.moreCount.textContent = more.length ? `${more.length} 项` : '';
  updateChips();
  updateAdvSummary(p);
  sheet.set(def, p);
  syncTransport();
}

function updateChips() {
  const def = currentDef(), inst = player.inst;
  if (!def || !inst) return;
  const cat = CATEGORY_MAP.get(def.category);
  const chips = [
    h('span', { class: 'chip cat', style: `background:${cat ? cat.color : '#888'}`, text: cat ? cat.name : def.category }),
    h('span', { class: 'chip mono', text: def.id }),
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

function onParam(key, value) {
  const id = state.effectId;
  const p = paramsOf(id);
  p[key] = value;
  state.params[id] = p;
  applyParams(p);
}

function applyParams(p) {
  player.configure(p);
  updateChips();
  updateAdvSummary(p);
  sheet.set(currentDef(), p);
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

function onFrame(frame, inst) {
  el.scrub.value = String(frame);
  el.frameLabel.textContent = `帧 ${frame + 1} / ${inst.frames}`;
  el.play.dataset.state = player.playing ? 'pause' : 'play';
  sheet.setCursor(frame);
}

function setBg(bg) {
  state.bg = bg;
  save();
  el.wrap.classList.remove('bg-grid', 'bg-dark', 'bg-ground', 'bg-light');
  el.wrap.classList.add('bg-' + bg);
  for (const b of $$('#bg-switch button')) b.classList.toggle('on', b.dataset.bg === bg);
}

function setBlend(blend) {
  state.blend = blend;
  save();
  el.wrap.classList.toggle('add', blend === 'add');
  for (const b of $$('#blend-switch button')) b.classList.toggle('on', b.dataset.blend === blend);
}

// ---------- 随机 / 重置 ----------
function hslHex(h, s, l) {
  const f = (n) => {
    const k = (n + h * 12) % 12, a = s * Math.min(l, 1 - l);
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
      p[f.key] = Math.round((f.min + Math.random() * (f.max - f.min)) / step) * step;
      p[f.key] = Number(p[f.key].toFixed(4));
    } else if (f.type === 'int') p[f.key] = Math.round(f.min + Math.random() * (f.max - f.min));
    else if (f.type === 'select') p[f.key] = f.options[Math.floor(Math.random() * f.options.length)][0];
    else if (f.type === 'bool') p[f.key] = Math.random() < 0.5;
  }
  p.seed = Math.floor(Math.random() * 1000);
  state.params[def.id] = p;
  player.configure(p);
  for (const f of def.schema) { fxControls.set(f.key, p[f.key]); moreControls.set(f.key, p[f.key]); }
  advControls.set('seed', p.seed);
  quickControls.set('size', p.size);
  quickControls.set('frames', p.frames);
  updateChips();
  updateAdvSummary(p);
  sheet.set(def, p);
  save();
}

function reset() {
  const def = currentDef();
  if (!def) return;
  delete state.params[def.id];
  select(def);
}

// ---------- 导出 ----------
function sheetLabel(r) {
  return `${r.name} · ${r.w}×${r.h} px · ${(r.bytes / 1024).toFixed(1)} KB`;
}

async function doExportSheet() {
  if (!player.inst) return;
  try { toast(sheetLabel(await exportSheet(player.inst))); }
  catch (e) { console.error(e); toast('导出失败：' + e.message); }
}

async function doExportFrame() {
  if (!player.inst) return;
  try { toast(sheetLabel(await exportFrame(player.inst, player.frame))); }
  catch (e) { console.error(e); toast('导出失败：' + e.message); }
}

function doExportJSON() {
  if (!player.inst) return;
  toast(exportJSON(player.inst).name);
}

async function doExportAll() {
  const items = visibleEffects();
  const btn = $('#btn-export-all');
  btn.disabled = true;
  try {
    await exportBatch(items.map((def) => ({ def, params: paramsOf(def.id) })), (n, total, name) => toast(`批量导出 ${n} / ${total}：${name}`, 5000));
    toast(`已导出 ${items.length} 个图集（浏览器可能询问是否允许批量下载）`, 3200);
  } catch (e) {
    console.error(e);
    toast('批量导出中断：' + e.message);
  } finally {
    btn.disabled = false;
  }
}

// ---------- 事件 ----------
el.modal.addEventListener('click', (e) => { if (e.target === el.modal) close(); });
$('#btn-close').addEventListener('click', close);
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
el.search.addEventListener('input', renderList);
$('#btn-random').addEventListener('click', randomize);
$('#btn-reset').addEventListener('click', reset);
$('#btn-export').addEventListener('click', doExportSheet);
$('#btn-export-frame').addEventListener('click', doExportFrame);
$('#btn-export-json').addEventListener('click', doExportJSON);
$('#btn-export-all').addEventListener('click', doExportAll);

window.addEventListener('keydown', (e) => {
  if (el.modal.classList.contains('hidden')) return;
  const tag = (e.target.tagName || '').toLowerCase();
  if (e.key === 'Escape') { close(); return; }
  if (tag === 'input' || tag === 'select' || tag === 'textarea') return;
  if (e.code === 'Space') { e.preventDefault(); player.toggle(); }
  else if (e.code === 'ArrowLeft') { e.preventDefault(); player.playing = false; player.seek(player.frame - 1); }
  else if (e.code === 'ArrowRight') { e.preventDefault(); player.playing = false; player.seek(player.frame + 1); }
});
window.addEventListener('hashchange', () => {
  const id = decodeURIComponent(location.hash.slice(1));
  if (byId.has(id) && (el.modal.classList.contains('hidden') || id !== state.effectId)) open(id);
});

// ---------- 启动 ----------
renderCats();
setBg(state.bg);
setBlend(state.blend);
renderList();
const hashId = decodeURIComponent(location.hash.slice(1));
if (byId.has(hashId)) open(hashId);

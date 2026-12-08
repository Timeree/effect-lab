// 回归校验：逐个特效检查定义合法性、可渲染性、确定性、循环无缝性与参数鲁棒性
//   node tools/check.mjs            # 全部特效
//   node tools/check.mjs light      # 只检查某个分类
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { listEffects, createEffect, ADVANCED_KEYS } = await import(pathToFileURL(path.join(root, 'src/core/index.js')).href);
await import(pathToFileURL(path.join(root, 'src/effects/index.js')).href);

const onlyCat = process.argv[2];
const effects = listEffects(onlyCat);
let failed = 0;
const rows = [];

function frameStats(fr) {
  let count = 0, sum = 0, bad = 0;
  const d = fr.data;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3];
    if (a > 0) { count++; sum += a; }
  }
  return { count, sum };
}

function diff(a, b) {
  let s = 0;
  for (let i = 0; i < a.length; i++) s += Math.abs(a[i] - b[i]);
  return s / (a.length / 4);
}

function renderAll(inst, checkFloat = true) {
  const frames = [];
  for (let f = 0; f < inst.frames; f++) {
    const fr = inst.renderFrame(f);
    if (checkFloat) {
      const d = inst.surface.data;
      for (let i = 0; i < d.length; i++) if (!Number.isFinite(d[i])) throw new Error(`第 ${f} 帧浮点缓冲出现 NaN/Infinity`);
    }
    frames.push({ data: fr.data.slice(), ...frameStats(fr) });
  }
  return frames;
}

for (const def of effects) {
  const problems = [];
  let info = '';
  try {
    // --- 定义合法性 ---
    for (const f of def.schema) {
      const v = def.params[f.key];
      if (ADVANCED_KEYS.includes(f.key)) problems.push(`参数名 ${f.key} 使用了保留字`);
      if ((f.type === 'range' || f.type === 'int') && (v < f.min || v > f.max)) problems.push(`参数 ${f.key} 默认值 ${v} 超出 [${f.min}, ${f.max}]`);
      if (f.type === 'select' && !f.options.some(([val]) => val === v)) problems.push(`参数 ${f.key} 默认值不在选项中`);
      if (f.type === 'color' && !/^#[0-9a-f]{6}$/i.test(v)) problems.push(`参数 ${f.key} 默认颜色非法`);
      if (!f.label) problems.push(`参数 ${f.key} 缺少 label`);
    }

    // --- 默认参数：可渲染、非空、动画在变化 ---
    const inst = createEffect(def);
    const frames = renderAll(inst);
    const empty = frames.filter((f) => f.count === 0).length;
    if (empty === frames.length) problems.push('所有帧都是空的');
    const maxStep = Math.max(...frames.slice(1).map((f, i) => diff(f.data, frames[i].data)));
    if (maxStep < 0.01) problems.push('各帧几乎相同（没有动画）');
    if (empty > 0 && empty < frames.length) info += ` 空帧 ${empty}/${frames.length}`;

    // --- 循环特效：末帧 → 首帧的跳变不应明显大于相邻帧 ---
    if (def.loop) {
      const wrap = diff(frames[frames.length - 1].data, frames[0].data);
      if (wrap > Math.max(1.5 * maxStep, 0.5)) problems.push(`循环不无缝：首尾帧差 ${wrap.toFixed(2)}，相邻帧最大差 ${maxStep.toFixed(2)}`);
    }

    // --- 确定性：同种子两次渲染完全一致；换种子应不同 ---
    const again = renderAll(createEffect(def), false);
    if (again.some((f, i) => f.data.some((v, k) => v !== frames[i].data[k]))) problems.push('同种子两次渲染结果不一致');
    const other = renderAll(createEffect(def, { seed: 777 }), false);
    const seedDiff = diff(frames[0].data, other[0].data) + diff(frames[Math.floor(frames.length / 2)].data, other[Math.floor(frames.length / 2)].data);
    if (seedDiff === 0) info += ' 种子无影响';

    // --- 参数鲁棒性：尺寸 / 帧数 / 缩放 / 重复 / 放大 ---
    for (const p of [{ size: 24, frames: 3 }, { size: 96, frames: 24, zoom: 1.5 }, { size: 48, repeat: 3, scale: 2 }]) {
      const alt = createEffect(def, p);
      const fr = renderAll(alt, p.size <= 48);
      if (fr.every((f) => f.count === 0)) problems.push(`参数 ${JSON.stringify(p)} 下渲染为空`);
    }
    const si = createEffect(def, { size: 32, frames: 4, repeat: 2, scale: 3 });
    const sheet = si.renderSheet();
    if (sheet.w !== si.w * 3 * 8 || sheet.h !== si.h * 3) problems.push(`图集尺寸不对：${sheet.w}x${sheet.h}`);

    // --- 每个 select 样式都要能渲染 ---
    for (const f of def.schema) {
      if (f.type !== 'select') continue;
      for (const [val] of f.options) {
        const alt = createEffect(def, { [f.key]: val });
        const fr = renderAll(alt, false);
        if (fr.every((x) => x.count === 0)) problems.push(`样式 ${f.key}=${val} 渲染为空`);
      }
    }

    info = `${String(inst.w).padStart(3)}×${String(inst.h).padEnd(3)} ${String(inst.frames).padStart(2)}帧 ${def.loop ? '循环' : '单次'}${info}`;
  } catch (e) {
    problems.push('异常：' + (e && e.message));
  }
  if (problems.length) failed++;
  rows.push({ id: def.id, info, problems });
}

const pad = (s, n) => s + ' '.repeat(Math.max(0, n - s.length));
console.log(`${pad('特效', 24)}${pad('状态', 6)}说明`);
for (const r of rows) {
  console.log(`${pad(r.id, 24)}${pad(r.problems.length ? '✗' : '✓', 6)}${r.info}`);
  for (const p of r.problems) console.log(`    - ${p}`);
}
console.log(`\n共 ${rows.length} 个特效，${failed} 个有问题`);
process.exit(failed ? 1 : 0);

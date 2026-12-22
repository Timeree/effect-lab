// 回归校验：逐个特效检查定义合法性、可渲染性、确定性、循环无缝性与参数鲁棒性
//   node tools/check.mjs            # 全部特效
//   node tools/check.mjs light      # 只检查某个分类
//   node tools/check.mjs --deep     # 逐参数检查边界有限值及可见画面变化
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const { listEffects, createEffect, ADVANCED_KEYS, ADVANCED_SCHEMA } = await import(pathToFileURL(path.join(root, 'src/core/index.js')).href);
await import(pathToFileURL(path.join(root, 'src/effects/index.js')).href);

function numericStep(f) {
  if (f.step !== undefined) return f.step;
  return f.type === 'int' ? 1 : 0.01;
}

/** 原生滑杆会吸附到 min + n * step，默认值需与数值框及渲染参数一致。 */
export function assertNumericDefaults(def) {
  const problems = [];
  const check = (f, v, key = f.key) => {
    if (f.type !== 'range' && f.type !== 'int') return;
    const step = numericStep(f);
    if (!Number.isFinite(step) || step <= 0 || (f.type === 'int' && !Number.isInteger(step))) {
      problems.push(`参数 ${key} 的 step ${step} 无效`);
    } else if (!Number.isFinite(v) || v < f.min || v > f.max) {
      problems.push(`参数 ${key} 默认值 ${v} 超出 [${f.min}, ${f.max}]`);
    } else {
      const ticks = (v - f.min) / step;
      if (!Number.isFinite(ticks) || Math.abs(ticks - Math.round(ticks)) > 1e-9) {
        problems.push(`参数 ${key} 默认值 ${v} 未对齐步进（min=${f.min}, step=${step}）`);
      }
    }
  };
  for (const f of def.schema) check(f, def.params[f.key]);
  for (const f of ADVANCED_SCHEMA) {
    if (def.post && Object.hasOwn(def.post, f.key)) check(f, def.post[f.key], `post.${f.key}`);
  }
  return problems;
}

/** Return configuration mismatches so the CLI can report them as effect failures. */
export function assertConfiguration(def, params, instance) {
  const problems = [];
  const expectedFrames = params.frames ?? (def.frames || 12);
  const expectedRepeat = params.repeat ?? 1;
  const expectedScale = params.scale ?? 1;
  const [aspectW, aspectH] = def.aspect || [1, 1];
  const aspectMax = Math.max(aspectW, aspectH);
  const expectedW = Math.max(4, Math.round(((params.size ?? 64) * aspectW) / aspectMax));
  const expectedH = Math.max(4, Math.round(((params.size ?? 64) * aspectH) / aspectMax));
  const label = `参数 ${JSON.stringify(params)} 下`;

  const check = (name, actual, expected) => {
    if (actual !== expected) problems.push(`${label} ${name}未生效：期望 ${expected}，实际 ${actual}`);
  };

  check('帧数 ', instance.frames, expectedFrames);
  check('重复次数 ', instance.repeat, expectedRepeat);
  check('总帧数 ', instance.total, expectedFrames * expectedRepeat);
  check('缩放 ', instance.adv?.scale, expectedScale);
  check('画布宽度 ', instance.w, expectedW);
  check('画布高度 ', instance.h, expectedH);
  return problems;
}

function frameStats(fr) {
  let count = 0, sum = 0;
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
      const heat = inst.surface.heat;
      if (heat) for (let i = 0; i < heat.length; i++) if (!Number.isFinite(heat[i])) throw new Error(`第 ${f} 帧热度场出现 NaN/Infinity`);
    }
    frames.push({ data: fr.data.slice(), ...frameStats(fr) });
  }
  return frames;
}

function visibleChange(before, after) {
  return before.some(({ data: a }, frame) => {
    const b = after[frame].data;
    for (let i = 0; i < a.length; i += 4) {
      if (a[i + 3] !== b[i + 3]) return true;
      // 量化后全透明的像素仍可能保留不同的 RGB。
      if (a[i + 3] && (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2])) return true;
    }
    return false;
  });
}

function boundaryValues(field) {
  if (field.type === 'range' || field.type === 'int') return [field.min, field.max];
  if (field.type === 'bool') return [false, true];
  if (field.type === 'color') return ['#000000', '#ffffff'];
  if (field.type === 'select') return field.options.map(([value]) => value);
  return [];
}

function extraValues(field, initial, bounds) {
  const values = new Set([initial]);
  if (field.type === 'range' || field.type === 'int') {
    // 周期或对称图形的两端、正中间可能完全重合，另取偏离中点的合法档位。
    const step = numericStep(field);
    const tick = Math.round(0.37 * (field.max - field.min) / step);
    values.add(Number((field.min + tick * step).toFixed(12)));
  } else if (field.type === 'color') values.add('#ff0080');
  return [...values].filter((v) => !bounds.includes(v));
}

/** 每次只改变一个专属参数；允许关闭某一层后画面全空。 */
export function checkParameterEffects(def) {
  const errors = [], inactive = [], sameEnds = [];
  let boundaryCases = 0;
  for (const field of def.schema) {
    const { key } = field;
    const bounds = boundaryValues(field);
    if (!bounds.length) { errors.push(`参数 ${key} 没有可检查的边界`); continue; }
    const render = (value, config) => renderAll(createEffect(def, { ...config, [key]: value }, { fit: false }));
    const quick = (value) => render(value, { size: 24, frames: 5 });
    const samples = [];
    // 先逐帧检查所有边界和选项的浮点缓冲、热度场，即使已经观察到变化也不跳过。
    for (const value of bounds) {
      boundaryCases++;
      try { samples.push(quick(value)); }
      catch (e) { errors.push(`参数边界 ${key}=${value}：${e.message}`); }
    }
    if (samples.length !== bounds.length) continue;
    if (samples.slice(1).some((frames) => visibleChange(samples[0], frames))) continue;

    // 仅对同图字段用另一种子、默认帧数复核，避免漏掉短暂或很小的细节。不同配置间不比较。
    try {
      const retry = (value) => render(value, { size: 48, seed: 777 });
      const reference = retry(bounds[0]);
      if (bounds.slice(1).some((value) => visibleChange(reference, retry(value)))) continue;
      const extras = extraValues(field, def.params[key], bounds);
      if (extras.some((value) => visibleChange(samples[0], quick(value)) || visibleChange(reference, retry(value)))) {
        sameEnds.push(`${key}(${bounds.join('/')})`);
      } else inactive.push(key);
    } catch (e) { errors.push(`参数复核 ${key}：${e.message}`); }
  }
  return { boundaryCases, errors, inactive, sameEnds };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
const onlyCat = process.argv.slice(2).find((arg) => !arg.startsWith('--'));
const deep = process.argv.includes('--deep');
const effects = listEffects(onlyCat);
if (!effects.length) { console.error(`没有匹配的特效分类：${onlyCat || '(全部)'}`); process.exit(1); }
let failed = 0;
const rows = [];
let boundaryCases = 0, checkedFields = 0, inactiveFields = 0;

for (const def of effects) {
  const problems = [];
  let info = '';
  try {
    // --- 定义合法性 ---
    problems.push(...assertNumericDefaults(def));
    for (const f of def.schema) {
      const v = def.params[f.key];
      if (ADVANCED_KEYS.includes(f.key)) problems.push(`参数名 ${f.key} 使用了保留字`);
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
    // 复用同一个实例反向求帧：发现 render 意外保留跨帧状态的情况。
    for (const f of [inst.frames - 1, Math.floor(inst.frames / 2), 0]) {
      if (inst.renderFrame(f).data.some((v, k) => v !== frames[f].data[k])) problems.push(`乱序渲染第 ${f} 帧不一致`);
    }
    const other = renderAll(createEffect(def, { seed: 777 }), false);
    const seedDiff = diff(frames[0].data, other[0].data) + diff(frames[Math.floor(frames.length / 2)].data, other[Math.floor(frames.length / 2)].data);
    if (seedDiff === 0) info += ' 种子无影响';

    // --- 参数鲁棒性：尺寸 / 帧数 / 缩放 / 重复 / 放大 ---
    for (const p of [{ size: 24, frames: 3 }, { size: 96, frames: 24, zoom: 1.5 }, { size: 48, repeat: 3, scale: 2 }]) {
      const alt = createEffect(def, p);
      problems.push(...assertConfiguration(def, p, alt));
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

    if (deep) {
      if (def.loop) {
        const renderAt = (t) => {
          const c = inst.ctx;
          c.t = t; c.frame = 0; c.frames = inst.frames; c.time = (t * inst.frames) / inst.fps;
          c.rng.s = c.rng.seed;
          inst.surface.clear();
          def.render(c);
          if (inst.adv.bloom > 0) inst.surface.bloom(Math.max(1, Math.min(inst.w, inst.h) / 20), inst.adv.bloom);
          return inst.surface.data.slice();
        };
        const start = renderAt(0), end = renderAt(1);
        const endpointDiff = diff(start, end);
        if (endpointDiff > 0.5) problems.push(`连续循环端点不闭合：t=0 与 t=1 差 ${endpointDiff.toFixed(2)}`);
      }
      const result = checkParameterEffects(def);
      boundaryCases += result.boundaryCases;
      checkedFields += def.schema.length;
      inactiveFields += result.inactive.length;
      problems.push(...result.errors);
      for (const key of result.inactive) problems.push(`参数 ${key} 未生效：24px 和 48px 下所测取值的可见 RGBA8 均逐帧相同`);
      if (result.sameEnds.length) info += ` 端点同图、补测有效：${result.sameEnds.join('、')}`;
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
if (deep) {
  console.log(`逐参数边界：${boundaryCases} 组（24px / 5 帧，逐帧检查 RGBA 与热度场有限值）`);
  console.log(`专属参数生效检查：${checkedFields} 个字段，${inactiveFields} 个未生效（可见 RGBA8）`);
}
process.exit(failed ? 1 : 0);
}

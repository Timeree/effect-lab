// 独立的连续时间循环回归：不加载分类索引，也不依赖 check.mjs 的浮点平均差阈值。
//   node tools/test-effect-loops.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createEffect } from '../src/core/index.js';
import { toRGBA8 } from '../src/core/surface.js';
import { encodePNG } from './png.mjs';
import portal from '../src/effects/magic/portal.js';
import windblade from '../src/effects/misc/windblade.js';
import dataRain from '../src/effects/experimental/gid139.js';
import clockwork from '../src/effects/misc/clockwork.js';
import frost from '../src/effects/experimental/gid141.js';
import phoenix from '../src/effects/experimental/gid142.js';
import eye from '../src/effects/experimental/gid143.js';
import fish from '../src/effects/experimental/gid144.js';
import butterfly from '../src/effects/experimental/gid147.js';
import cage from '../src/effects/experimental/gid149.js';

function renderAt(inst, t) {
  const c = inst.ctx;
  // 固定 frame 和随机流，只比较连续运动；逐帧故障/明灭本来就允许跳变。
  c.t = t; c.frame = 0; c.frames = inst.frames;
  c.time = (t * inst.frames) / inst.fps;
  c.rng.s = c.rng.seed;
  inst.surface.clear();
  inst.def.render(c);
  for (const buffer of [inst.surface.data, inst.surface.heat]) {
    if (buffer) assert.ok(buffer.every(Number.isFinite), `${inst.def.id} t=${t} 浮点缓冲必须有限`);
  }
  if (inst.adv.bloom > 0) {
    inst.surface.bloom(Math.max(1, Math.min(inst.w, inst.h) / 20), inst.adv.bloom);
  }
  const floats = inst.surface.data.slice();
  const pixels = toRGBA8(inst.surface, inst.adv, new Uint8ClampedArray(inst.w * inst.h * 4));
  return { floats, pixels };
}

function difference(a, b) {
  let changed = 0, sum = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) changed++;
    sum += Math.abs(a[i] - b[i]);
  }
  return { changed, mean: sum / (a.length / 4) };
}

let checked = 0;
const failures = [];
function check(label, run) {
  checked++;
  try { run(); } catch (error) { failures.push(`${label}: ${error.message}`); }
}

function checkClosure(def, params = {}, fit = false) {
  const label = `${def.id} ${JSON.stringify(params)} fit=${fit}`;
  check(label, () => {
    const inst = createEffect(def, params, { fit });
    const start = renderAt(inst, 0), end = renderAt(inst, 1);
    const endpoint = difference(start.pixels, end.pixels);
    assert.equal(endpoint.changed, 0,
      `t=0/1 后处理 RGBA8 不闭合：${endpoint.changed} 字节，平均差 ${endpoint.mean.toFixed(6)}`);
    // 除了精确端点，接缝两侧的极近采样也必须趋于同一帧。
    const nearStart = renderAt(inst, 1e-7), nearEnd = renderAt(inst, 1 - 1e-7);
    const seam = difference(nearStart.floats, nearEnd.floats);
    // At 1e-7 from the seam, tiny subpixel shifts can change raster coverage;
    // bound their aggregate without treating float threshold noise as a loop break.
    assert.ok(seam.mean < 0.025, `接缝邻域有明显跳变：浮点平均差 ${seam.mean}`);
    renderAt(inst, 0.625);
    assert.equal(difference(start.pixels, renderAt(inst, 0).pixels).changed, 0, '乱序渲染不得改变初始化状态');
  });
}

const contactPath = process.argv.find((arg) => arg.startsWith('--contact='))?.slice('--contact='.length);
if (contactPath) {
  const defs = [portal, windblade, dataRain, clockwork], size = 64, gap = 2;
  const cols = Math.max(...defs.map((def) => def.frames));
  const width = gap + cols * (size + gap), height = gap + defs.length * (size + gap);
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    pixels[i * 4] = 16; pixels[i * 4 + 1] = 18; pixels[i * 4 + 2] = 22; pixels[i * 4 + 3] = 255;
  }
  defs.forEach((def, row) => {
    const inst = createEffect(def, { size, seed: 777 }, { fit: false });
    for (let frame = 0; frame < inst.frames; frame++) {
      const src = inst.snapshot(frame).data, ox = gap + frame * (size + gap), oy = gap + row * (size + gap);
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
        const si = (y * size + x) * 4, di = ((oy + y) * width + ox + x) * 4, a = src[si + 3] / 255;
        pixels[di] = src[si] * a + pixels[di] * (1 - a);
        pixels[di + 1] = src[si + 1] * a + pixels[di + 1] * (1 - a);
        pixels[di + 2] = src[si + 2] * a + pixels[di + 2] * (1 - a);
      }
    }
  });
  fs.writeFileSync(contactPath, encodePNG(width, height, pixels));
  console.log(`联系表：${contactPath}`);
}

for (const def of [portal, windblade, dataRain, clockwork, frost, phoenix, eye, fish, butterfly, cage]) {
  checkClosure(def, {}, true);
  for (const seed of [1, 777]) {
    for (const params of [
      { seed, size: 24, frames: 3 },
      { seed, size: 64, frames: 16 },
      { seed, size: 96, frames: 30, levels: 32, alphaLevels: 16, dither: 1, bloom: 1 },
    ]) checkClosure(def, params);
  }
  for (const field of def.schema) {
    const values = field.type === 'color' ? ['#000000', '#ffffff'] : field.type === 'bool' ? [true, false] : [field.min, field.max];
    for (const value of values) checkClosure(def, { size: 32, [field.key]: value });
  }
  for (const bound of ['min', 'max']) {
    const params = Object.fromEntries(def.schema.filter((f) => f.type !== 'color').map((f) => [f.key, f.type === 'bool' ? bound === 'max' : f[bound]]));
    checkClosure(def, { ...params, size: 96, seed: 777 }, true);
  }
  check(`${def.id} 确定性与动画`, () => {
    const a = createEffect(def, { size: 48 }), b = createEffect(def, { size: 48 });
    const frames = Array.from({ length: a.frames }, (_, frame) => a.snapshot(frame).data);
    assert.ok(frames.some((pixels) => pixels.some((v, i) => i % 4 === 3 && v > 0)), '不能修成全空');
    assert.ok(frames.slice(1).some((pixels) => difference(frames[0], pixels).changed > 0), '必须保留动画');
    for (const frame of [a.frames - 1, 0, Math.floor(a.frames / 2)]) {
      assert.deepEqual(a.snapshot(frame).data, frames[frame], '乱序求帧必须复现');
      assert.deepEqual(b.snapshot(frame).data, frames[frame], '相同种子必须复现');
    }
  });
}

for (let arms = 1; arms <= 8; arms++) {
  checkClosure(portal, { arms, swirl: arms % 2 ? 0 : 3, radius: arms % 2 ? 0.4 : 0.88, sparks: 28 });
}
for (const curve of [-0.6, 0, 0.6]) for (const length of [0.7, 1.2, 1.8]) {
  checkClosure(windblade, { curve, length, blades: 8 });
}
for (const tempo of [1, 2, 3]) checkClosure(clockwork, { tempo, seed: 102 });

// 覆盖流速滑杆的每一个合法步进；不能只在默认值或整数流速上闭合。
for (let step = 30; step <= 150; step++) {
  const flow = step / 100;
  for (const seed of [1, 777]) {
    checkClosure(dataRain, { flow, seed, size: 32, columns: step % 2 ? 4 : 26, glitch: step % 3 ? 0.5 : 1 });
  }
}

// 流速不能退化成少数整数档位；相邻的 0.01 步进也要保留可见变化。
let previous;
for (let step = 30; step <= 150; step++) {
  const flow = step / 100;
  check(`${dataRain.id} flow=${flow} 连续参数`, () => {
    const inst = createEffect(dataRain, { flow, size: 64, columns: 26, glitch: 0 }, { fit: false });
    const samples = [0.25, 0.5, 0.75].map((t) => renderAt(inst, t).pixels);
    if (previous) assert.ok(samples.some((pixels, i) => difference(pixels, previous[i]).changed > 0), '相邻流速不应落入同一档');
    previous = samples;
  });
}

if (failures.length) {
  failures.slice(0, 12).forEach((failure) => console.error(`✗ ${failure}`));
  console.error(`循环回归：${checked} 组，${failures.length} 组失败${failures.length > 12 ? '（仅列前 12 组）' : ''}`);
  process.exitCode = 1;
} else {
  console.log(`循环回归通过：${checked} 组（RGBA8 严格端点、接缝邻域、参数边界、流速全步进、确定性与动画）`);
}

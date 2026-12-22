import assert from 'node:assert/strict';
import { createEffect, defineEffect, Surface } from '../src/core/index.js';
import { fbm2, noise3, pfbm2, ridged2, worley2 } from '../src/core/noise.js';
import { RNG } from '../src/core/rng.js';
import { hash2, mod, sdSegment, smoothstep } from '../src/core/util.js';
import { eachParticle, spawn, step } from '../src/core/particles.js';
import { energyRamp, hex, hueShift, ramp, toHex } from '../src/core/color.js';
import { nebulaHeat } from '../src/effects/_tools/cosmos.js';
import meteorTrail from '../src/effects/misc/meteortrail.js';
import exp116 from '../src/effects/experimental/gid116.js';
import exp132 from '../src/effects/experimental/gid132.js';

const layers = new Surface(16, 16);
layers.clearHeat();
assert.equal(layers.heat, null, '空热度层无需分配内存');
layers.heatPx(4, 4, 1);
layers.emit(ramp([[0, '#000000', 0], [1, '#ff0000', 1]]));
const painted = layers.data.slice(), heatBuffer = layers.heat;
layers.clearHeat();
assert.deepEqual(layers.data, painted, '清空热度不能擦除已上色图层');
assert.equal(layers.heat, heatBuffer, '复用热度缓冲');
assert.ok(layers.heat.every((v) => v === 0));
layers.heatPx(12, 12, 1);
layers.emit(ramp([[0, '#000000', 0], [1, '#0000ff', 1]]), true);
assert.deepEqual(Array.from(layers.data.slice((4 * 16 + 4) * 4, (4 * 16 + 4) * 4 + 4)), [1, 0, 0, 1], '第二次上色不得污染红色层');
assert.deepEqual(Array.from(layers.data.slice((12 * 16 + 12) * 4, (12 * 16 + 12) * 4 + 4)), [0, 0, 1, 1]);
layers.clear();
nebulaHeat(layers, { pfbm2: () => 0.8 }, 0, { radius: 0.95 });
assert.equal(layers.heat[0], 0, '有限星云的角落应透明');
assert.ok(layers.heat[8 * 16 + 8] > 0, '有限星云保留中心');

const meteor = createEffect(meteorTrail);
for (let frame = 0; frame < meteor.frames; frame++) {
  const pixels = meteor.snapshot(frame).data;
  assert.ok(pixels.some((value, index) => index % 4 === 3 && value > 0), `流星雨第 ${frame} 帧不应全空`);
}
const meteorAt = (t) => {
  const c = meteor.ctx;
  c.t = t; c.frame = 0; c.rng.s = c.rng.seed; meteor.surface.clear(); meteorTrail.render(c);
  return meteor.surface.data.slice();
};
assert.deepEqual(meteorAt(0), meteorAt(1), '流星雨连续时间循环端点应一致');
for (const meteors of [2, 5, 8]) for (const angle of [-1.4, -0.72, 0, 0.72, 1.4]) for (const length of [0.2, 0.8]) {
  const edge = createEffect(meteorTrail, { meteors, angle, length });
  for (let frame = 0; frame < edge.frames; frame++) {
    const pixels = edge.snapshot(frame).data;
    assert.ok(pixels.some((value, index) => index % 4 === 3 && value > 0), `流星雨边界 ${meteors}/${angle}/${length} 第 ${frame} 帧不应全空`);
  }
}

const def = defineEffect({
  id: 'test.core', name: '核心测试', category: 'misc', loop: true, bleed: true,
  params: { count: 3, color: '#aabbcc', style: 'a' },
  schema: [
    { key: 'count', label: '数量', type: 'int', min: 1, max: 8 },
    { key: 'color', label: '颜色', type: 'color' },
    { key: 'style', label: '样式', type: 'select', options: [['a', '甲'], ['b', '乙']] },
  ],
  init(c) { c.rng.next(); },
  render(c) { c.s.disc(c.rng.range(-0.3, 0.3), c.t - 0.5, 0.2, c.color('color')); },
});
const inst = createEffect(def, { size: 48, frames: 8, seed: 42, repeat: 2, scale: 3 });
inst.configure({ count: 4.6 });
assert.equal(inst.p.count, 5);
assert.equal(inst.w, 48);
assert.equal(inst.frames, 8);
assert.equal(inst.seed, 42);
assert.equal(inst.repeat, 2);
assert.equal(inst.adv.scale, 3);
inst.configure({ count: Infinity, color: 'bad', style: 'missing', size: NaN });
assert.equal(inst.p.count, 3);
assert.equal(inst.p.color, '#aabbcc');
assert.equal(inst.p.style, 'a');
assert.equal(inst.w, 48);
const saved = inst.snapshot(3);
inst.renderFrame(7);
assert.deepEqual(inst.renderFrame(3).data, saved.data, '乱序渲染必须复现');
assert.notEqual(inst.out.data, saved.data, '快照必须独立持有像素');
assert.equal(inst.progress(-1), inst.progress(7));

function referenceScale(fr, scale) {
  const w = fr.w * scale, h = fr.h * scale, data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const si = (((y / scale) | 0) * fr.w + ((x / scale) | 0)) * 4, di = (y * w + x) * 4;
    data[di] = fr.data[si]; data[di + 1] = fr.data[si + 1]; data[di + 2] = fr.data[si + 2]; data[di + 3] = fr.data[si + 3];
  }
  return { w, h, data };
}
function referenceSheet(instance, scale) {
  const fw = instance.w * scale, fh = instance.h * scale, n = instance.total;
  const data = new Uint8ClampedArray(fw * n * fh * 4);
  for (let f = 0; f < n; f++) {
    const fr = instance.snapshot(f);
    const scaled = referenceScale(fr, scale);
    for (let y = 0; y < fh; y++) data.set(scaled.data.subarray(y * fw * 4, (y + 1) * fw * 4), (y * fw * n + f * fw) * 4);
  }
  return { w: fw * n, h: fh, data };
}
for (const scale of [1, 2, 3]) {
  const scaled = inst.renderFrameScaled(3, scale);
  assert.deepEqual(scaled, referenceScale(inst.snapshot(3), scale), `单帧 ${scale}x 最近邻放大必须逐像素一致`);
  assert.deepEqual(inst.renderSheet(scale), referenceSheet(inst, scale), `图集 ${scale}x 最近邻放大必须逐像素一致`);
}

const renderedFrames = [];
const repeated = createEffect(defineEffect({
  id: 'test.repeat', name: '重复图集回归', category: 'misc', bleed: true, aspect: [3, 2],
  render(c) { renderedFrames.push(c.frame); c.s.disc(c.t - 0.5, 0, 0.3, '#9abcef', 0.7); },
}), { size: 24, frames: 5, repeat: 3, scale: 2 });
const repeatedSheet = repeated.renderSheet();
assert.deepEqual(renderedFrames, [0, 1, 2, 3, 4], '重复图集只应按顺序渲染一个周期');
assert.deepEqual(repeatedSheet, referenceSheet(repeated, 2), '非方形图集的所有重复周期应逐像素一致');

const frameBytes = repeated.w * repeated.h * 4;
for (let scale = 1; scale <= 8; scale++) {
  const target = new Uint8ClampedArray(frameBytes * scale * scale);
  for (const frame of [0, 4]) {
    const scaled = repeated.renderFrameScaled(frame, scale, target);
    assert.ok(scaled.data === target, '单帧缩放必须复用传入的目标缓冲');
    assert.deepEqual(scaled, referenceScale(repeated.snapshot(frame), scale), `复用 ${scale}x 缓冲时必须完整覆盖上一帧`);
  }
}
const owned = repeated.renderFrameScaled(0);
repeated.renderFrameScaled(4);
assert.deepEqual(owned, referenceScale(repeated.snapshot(0), 2), '未传 target 时缩放帧应独立持有像素');
for (const [scale, k] of [[-1, 1], [1.49, 1], [1.5, 2]]) {
  assert.deepEqual(inst.renderFrameScaled(3, scale), referenceScale(saved, k), '保留四舍五入且至少放大 1 倍的规则');
}
const beforeInvalidTarget = renderedFrames.length;
assert.throws(() => repeated.renderFrameScaled(0, 1, new Uint8Array(frameBytes)), { name: 'TypeError', message: /Uint8ClampedArray/ });
for (const length of [frameBytes - 1, frameBytes + 1]) {
  assert.throws(() => repeated.renderFrameScaled(0, 1, new Uint8ClampedArray(length)),
    { name: 'RangeError', message: new RegExp(`target.*${frameBytes}`) });
}
assert.throws(() => repeated.renderFrameScaled(0, 1, repeated.out.data.subarray()), /target.*内部/, '不得别名复用内部输出缓冲');
assert.equal(renderedFrames.length, beforeInvalidTarget, '目标缓冲不合法时不得渲染');

const mixed = createEffect(def, {
  color: '#ed7231', count: 6, style: 'b', seed: 75, size: 32, zoom: 1.25, frames: 5, speed: 1.375,
  repeat: 3, loop: false, scale: 2, levels: 6, alphaLevels: 4, dither: 0.38, bloom: 0.18,
});
const metadata = mixed.toJSON();
assert.notEqual(metadata.params, mixed.p);
assert.notEqual(metadata.advanced, mixed.adv);
const json = JSON.parse(JSON.stringify(metadata));
assert.deepEqual(json.params, mixed.p);
assert.deepEqual(json.advanced, mixed.adv, '元数据应完整保存高级参数快照');
assert.equal(json.frames, mixed.total);
assert.equal(json.cycleFrames, mixed.frames);
const restored = createEffect(def, { ...json.params, ...json.advanced });
assert.equal(restored.fps, mixed.fps, '应从高级参数重建精确帧率');
assert.equal(restored.total, mixed.total);
for (let i = 0; i < mixed.total; i++) {
  assert.deepEqual(restored.snapshot(i), mixed.snapshot(i), `元数据重建的第 ${i} 帧尺寸及像素必须一致`);
  assert.equal(restored.ctx.time, mixed.ctx.time, `元数据重建的第 ${i} 帧时间必须一致`);
}

const bloomInput = (surface) => {
  for (let y = 0; y < surface.h; y++) for (let x = 0; x < surface.w; x++) {
    surface.addPx(x, y, (x + 1) / surface.w, (y + 1) / surface.h, 0.25, 1);
  }
};
const hugeRadiusBloom = new Surface(4, 3), maxRadiusBloom = new Surface(4, 3);
bloomInput(hugeRadiusBloom); bloomInput(maxRadiusBloom);
hugeRadiusBloom.bloom(1_000, 0.5);
maxRadiusBloom.bloom(4, 0.5);
assert.deepEqual(hugeRadiusBloom.data, maxRadiusBloom.data, '泛光半径应限制在画布长边，避免无用的超大模糊窗口');
assert.throws(() => new Surface(4, 3).bloom(Infinity, 1), RangeError, '泛光必须拒绝无限半径');
assert.throws(() => new Surface(4, 3).bloom(NaN, 1), RangeError, '泛光必须拒绝 NaN 半径');
assert.throws(() => new Surface(4, 3).bloom(1, Infinity), RangeError, '泛光必须拒绝无限强度');

let fitRenderCalls = 0;
const fitDef = defineEffect({
  id: 'test.fit', name: '自动取景回归', category: 'misc',
  params: { radius: 0.4 },
  schema: [{ key: 'radius', label: '半径', type: 'range', min: 0.1, max: 1.5 }],
  render(c) { fitRenderCalls++; c.s.disc(0, 0, c.p.radius, '#ffffff', 1, 0); },
});
const reconfiguredFit = createEffect(fitDef, { size: 64, radius: 0.4 });
reconfiguredFit.configure({ radius: 1.4 });
const freshFit = createEffect(fitDef, { size: 64, radius: 1.4 });
assert.ok(freshFit.fit > 1, '大半径配置应触发自动取景');
assert.equal(reconfiguredFit.fit, freshFit.fit, 'configure 后的自动取景必须与相同新配置的实例一致');
assert.deepEqual(reconfiguredFit.snapshot(0).data, freshFit.snapshot(0).data, 'configure 后渲染应与新建实例逐像素一致');
const beforeUnrelatedFitConfig = fitRenderCalls;
reconfiguredFit.configure({ zoom: 0.5, speed: 2, repeat: 2, scale: 2, levels: 16, alphaLevels: 8, dither: 0.25 });
assert.equal(fitRenderCalls, beforeUnrelatedFitConfig, '速度、导出与量化参数不应重新运行自动取景探针');
const beforeSizeFitConfig = fitRenderCalls;
createEffect(fitDef, { size: 96, radius: 1.4 });
assert.ok(fitRenderCalls > beforeSizeFitConfig, '尺寸变化应重新量测自动取景');
const beforeLoopFitConfig = fitRenderCalls;
reconfiguredFit.configure({ loop: true });
assert.ok(fitRenderCalls > beforeLoopFitConfig, '循环进度采样变化应重新量测自动取景');
const noAutoFit = createEffect(fitDef, { size: 64, radius: 0.4 }, { fit: false });
noAutoFit.configure({ radius: 1.4, size: 96 });
assert.equal(noAutoFit.fit, 1, 'fit:false 在 configure 后仍应禁止自动取景探针');

let failProbe = false;
const aimDef = defineEffect({
  id: 'test.fit-aim', name: '交互取景回归', category: 'misc',
  render(c) {
    if (failProbe) {
      assert.equal(c.inst.aim.active, false);
      c.aim.x = 99;
      throw new Error('探针中断');
    }
    c.s.disc(...c.point(), 1.2, '#ffffff', 1, 0);
  },
});
const aiming = createEffect(aimDef);
const staticFit = aiming.fit, aim = aiming.aim;
assert.ok(staticFit > 1 && staticFit < 2);
const pointer = { active: true, x: 0.8, y: 0.1, angle: 0.2 };
Object.assign(aim, pointer);
aiming.configure({ seed: 2 }); // 圆盘与种子无关，换种子让互动中的实例先填充新缓存项
const staticInstance = createEffect(aimDef, { seed: 2 });
assert.equal(staticInstance.fit, staticFit, '交互中的 configure 不得污染全局静态取景缓存');
assert.equal(aiming.fit, staticFit, '取景应忽略鼠标位置');
assert.equal(aiming.aim, aim);
assert.equal(aiming.ctx.aim, aim);
assert.deepEqual(aim, pointer);
assert.notDeepEqual(aiming.snapshot(0).data, staticInstance.snapshot(0).data, '实际渲染仍应响应鼠标');
failProbe = true;
assert.throws(() => aiming.configure({ seed: 3 }), /探针中断/);
assert.equal(aiming.aim, aim);
assert.equal(aiming.ctx.aim, aim);
assert.deepEqual(aim, pointer, '探针异常也不得污染交互状态');
failProbe = false;
aiming.configure({ seed: 3 });
assert.equal(aiming.fit, staticFit, '探针异常后应可重新量测');

let oversizedSheetRenderCalls = 0;
const oversizedSheetDef = defineEffect({
  id: 'test.sheet-budget', name: '图集内存预算回归', category: 'misc', loop: true, bleed: true,
  params: {}, schema: [], render() { oversizedSheetRenderCalls++; throw new Error('超限时不应开始渲染'); },
});
const oversizedSheet = createEffect(oversizedSheetDef, { size: 256, frames: 30, repeat: 8, scale: 8 }, { fit: false });
assert.throws(
  () => oversizedSheet.renderSheet(),
    (error) => error instanceof RangeError
    && error.message.includes('491520×2048')
    && error.message.includes('4026531840 bytes')
    && error.message.includes('134217728 bytes'),
  '最大合法图集应在分配之前以尺寸和字节数超出 128 MiB 预算的错误失败',
);
assert.equal(oversizedSheetRenderCalls, 0, '超预算图集必须在渲染任何帧之前失败');
for (const scale of [NaN, Infinity, -Infinity, Number.MAX_SAFE_INTEGER]) {
  assert.throws(() => oversizedSheet.renderFrameScaled(0, scale), RangeError, `单帧必须预先拒绝 ${scale} 倍放大`);
  assert.throws(() => oversizedSheet.renderSheet(scale), RangeError, `图集必须预先拒绝 ${scale} 倍放大`);
}
for (const target of [undefined, new Uint8ClampedArray(0)]) {
  assert.throws(() => oversizedSheet.renderFrameScaled(0, 23, target),
    { name: 'RangeError', message: /5888×5888.*138674176 bytes.*134217728 bytes/ },
    '显式放大的单帧必须在分配或检查目标缓冲前校验 128 MiB 预算');
}
assert.equal(oversizedSheetRenderCalls, 0, '非法或超限缩放必须在渲染前失败');

assert.equal(fbm2(0.3, 0.7, 0), 0.5);
assert.equal(pfbm2(0.3, 0.7, 3, 0), 0.5);
assert.equal(ridged2(0.3, 0.7, 0), 0.5);
assert.ok(Number.isFinite(fbm2(0.3, 0.7, Infinity)), '非有限 octave 输入不得产生 NaN');

function legacyNoise3(x, y, z = 0, seed = 0, px = 0, py = 0, pz = 0) {
  const fade = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const wrap = (v, period) => period > 0 ? ((v % period) + period) % period : v;
  const lattice = (ix, iy, iz) => hash2(wrap(ix, px) + wrap(iz, pz) * 57, wrap(iy, py) + wrap(iz, pz) * 131, seed);
  const x0 = Math.floor(x), y0 = Math.floor(y), z0 = Math.floor(z);
  const fx = fade(x - x0), fy = fade(y - y0), fz = fade(z - z0);
  const a = lattice(x0, y0, z0), b = lattice(x0 + 1, y0, z0);
  const c = lattice(x0, y0 + 1, z0), d = lattice(x0 + 1, y0 + 1, z0);
  const e = lattice(x0, y0, z0 + 1), f = lattice(x0 + 1, y0, z0 + 1);
  const g = lattice(x0, y0 + 1, z0 + 1), h = lattice(x0 + 1, y0 + 1, z0 + 1);
  const ab = a + (b - a) * fx, cd = c + (d - c) * fx, ef = e + (f - e) * fx, gh = g + (h - g) * fx;
  const abcd = ab + (cd - ab) * fy, efgh = ef + (gh - ef) * fy;
  return abcd + (efgh - abcd) * fz;
}
for (let i = 0; i < 300; i++) {
  const x = i * 0.173 - 20, y = i * -0.317 + 11, z = (i % 9) - 4, seed = i % 31, px = i % 5, py = i % 7, pz = i % 3;
  assert.equal(noise3(x, y, z, seed, px, py, pz), legacyNoise3(x, y, z, seed, px, py, pz), `整数 z 噪声快路径必须与旧实现一致：${i}`);
}
function legacyPfbm2(x, y, period, octaves = 3, seed = 0, gain = 0.5) {
  let amp = 0.5, sum = 0, norm = 0, frequency = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * legacyNoise3(x * frequency, y * frequency, 0, seed + i * 101, period * frequency, period * frequency, 0);
    norm += amp;
    frequency *= 2;
    amp *= gain;
  }
  return sum / norm;
}
for (const effectDef of [exp116, exp132]) for (const size of [64, 96]) {
  const optimized = createEffect(effectDef, { size }, { fit: false });
  const reference = createEffect(effectDef, { size }, { fit: false });
  const seed = reference.ctx.noise.seed;
  reference.ctx.noise.pfbm2 = (x, y, period, octaves = 3) => legacyPfbm2(x, y, period, octaves, seed);
  for (let frame = 0; frame < optimized.frames; frame++) {
    assert.deepEqual(optimized.snapshot(frame).data, reference.snapshot(frame).data,
      `${effectDef.id} ${size}px 第 ${frame} 帧必须与旧噪声实现逐像素一致`);
  }
}

function referenceWorley(x, y, seed, period = 0, radius = 6) {
  const wrapCell = (v) => period > 0 ? ((v % period) + period) % period : v;
  const xi = Math.floor(x), yi = Math.floor(y), ds = [];
  for (let j = -radius; j <= radius; j++) for (let i = -radius; i <= radius; i++) {
    const cx = xi + i, cy = yi + j;
    const px = cx + hash2(wrapCell(cx), wrapCell(cy), seed);
    const py = cy + hash2(wrapCell(cx), wrapCell(cy), seed + 57);
    ds.push(Math.hypot(px - x, py - y));
  }
  ds.sort((a, b) => a - b);
  return ds.slice(0, 2);
}
for (let i = 0; i < 240; i++) {
  const x = ((i * 7919) % 10007) / 1000 - 5, y = ((i * 313 + 127) % 10009) / 1000 - 5, seed = i % 19;
  assert.deepEqual(worley2(x, y, seed), referenceWorley(x, y, seed), `Worley F1/F2 精确性：${x},${y},${seed}`);
}
assert.deepEqual(worley2(0.91, 0, 3), referenceWorley(0.91, 0, 3));
for (const point of [[0.91, 0], [-1.23, 3.45], [4.87, -2.19]]) {
  const [x, y] = point, base = worley2(x, y, 71, 5), xWrap = worley2(x + 5, y, 71, 5), yWrap = worley2(x, y + 5, 71, 5);
  for (let k = 0; k < 2; k++) {
    assert.ok(Math.abs(base[k] - xWrap[k]) < 1e-12, 'Worley 横向周期接缝');
    assert.ok(Math.abs(base[k] - yWrap[k]) < 1e-12, 'Worley 纵向周期接缝');
  }
}

const rngA = new RNG('core-regression'), rngB = new RNG('core-regression');
assert.deepEqual(Array.from({ length: 12 }, () => rngA.next()), Array.from({ length: 12 }, () => rngB.next()));
const parent = new RNG(17), childA = parent.fork('particles'), childB = new RNG(17).fork('particles');
parent.next();
assert.deepEqual(Array.from({ length: 8 }, () => childA.next()), Array.from({ length: 8 }, () => childB.next()), 'fork 流需独立于父流消耗');
const bounded = new RNG(23), ints = Array.from({ length: 500 }, () => bounded.int(3, 7));
assert.ok(ints.every((v) => Number.isInteger(v) && v >= 3 && v <= 7));
assert.equal(new Set(ints).size, 5, '随机整数应覆盖区间两端');
assert.ok(Array.from({ length: 500 }, () => bounded.gauss()).every(Number.isFinite));

assert.deepEqual(hex('#abc'), [0xaa / 255, 0xbb / 255, 0xcc / 255]);
assert.deepEqual(hex(' #AABBCC '), [0xaa / 255, 0xbb / 255, 0xcc / 255]);
assert.equal(toHex([-1, 0.5, 2]), '#0080ff');
assert.throws(() => hex('#nothex'), TypeError);
assert.throws(() => hex([0, NaN, 1]), TypeError);
assert.throws(() => toHex([NaN, 0, 0]), TypeError);
assert.throws(() => ramp([]), RangeError);
assert.throws(() => ramp([[0, '#000000', NaN]]), TypeError);
assert.deepEqual(hueShift([0.5, 0.5, 0.5], 120), [0.5, 0.5, 0.5]);
const colorRamp = ramp([[1, '#ffffff', 1], [0, '#000000', 0]]), rampOut = [9, 9, 9, 9];
assert.equal(colorRamp(-1, rampOut), rampOut);
assert.deepEqual(rampOut, [0, 0, 0, 0]);
assert.deepEqual(colorRamp(2), [1, 1, 1, 1]);
assert.deepEqual(colorRamp(0.5), [0.5, 0.5, 0.5, 0.5]);
assert.ok(energyRamp('#4a8cff')(.5).every(Number.isFinite));

assert.equal(mod(-1, 5), 4);
assert.equal(smoothstep(0, 1, 0.5), 0.5);
const segment = sdSegment(2, 1, 0, 0, 0, 0);
assert.deepEqual(segment, [Math.sqrt(5), 0]);
assert.equal(step({ delay: 0, life: 1, x: 0, y: 0, vx: 1, vy: 0, size: 1, drag: 0 }, 0.5).x, 0.5);
const weakDrag = step({ delay: 0, life: 1, x: 0, y: 0, vx: 1, vy: 0, size: 1, drag: 1e-18 }, 0.5);
assert.equal(weakDrag.x, 0.5, '极弱阻力应接近匀速，不能因浮点抵消停住');
assert.equal(step({ delay: 0.5, life: 0.5, x: 0, y: 0, vx: 1, vy: 0, size: 1 }, 1), null, '寿命右端点已消亡');
const spawned = spawn(new RNG(3), 4, (r, i) => ({ delay: 0, life: 1, x: i, y: 0, vx: r.next(), vy: 0, size: 1 }));
let alive = 0;
eachParticle(spawned, 0.5, () => alive++);
assert.equal(alive, 4);
assert.deepEqual(step(spawned[0], 0.2), step(spawned[0], 0.2), '粒子时间采样可重复');

const a = new Surface(32, 32), b = new Surface(32, 32);
a.disc(0, 0, 0.6, '#ff8080', 0.7, 0.3);
b.ellipse(0, 0, 0.6, 0.6, '#ff8080', 0.7, 0.3);
for (let i = 0; i < a.data.length; i++) assert.ok(Math.abs(a.data[i] - b.data[i]) < 1e-6);
b.clear();
b.ellipse(0, 0, 0.7, 0.2, '#ffffff', 1, 0, false, Math.PI / 2);
assert.ok(b.data[(6 * 32 + 16) * 4 + 3] > 0, '旋转椭圆应沿纵轴延伸');
assert.equal(b.data[(16 * 32 + 6) * 4 + 3], 0);
b.clear();
b.polyline([[-0.5, -0.5], [0.5, -0.5], [0.5, 0.5]], 0.1, '#ffffff', 1, false, true);
assert.ok(b.data[(16 * 32 + 16) * 4 + 3] > 0, '闭合折线应连接首尾');
const before = b.data.slice();
b.polyline([], 0.1, '#ffffff');
b.ellipse(0, 0, 0, 0.5, '#ffffff');
assert.deepEqual(b.data, before);
console.log('核心 API：颜色、RNG、粒子、数学边界、fBm/Worley、确定性渲染、缩放图集及 Surface 图元回归全部通过');

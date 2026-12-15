import assert from 'node:assert/strict';
import { createEffect, defineEffect, Surface } from '../src/core/index.js';
import { fbm2, pfbm2, ridged2, worley2 } from '../src/core/noise.js';
import { RNG } from '../src/core/rng.js';
import { hash2, mod, sdSegment, smoothstep } from '../src/core/util.js';
import { eachParticle, spawn, step } from '../src/core/particles.js';
import { energyRamp, hex, hueShift, ramp, toHex } from '../src/core/color.js';
import { nebulaHeat } from '../src/effects/_tools/cosmos.js';
import meteorTrail from '../src/effects/misc/meteortrail.js';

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

assert.equal(fbm2(0.3, 0.7, 0), 0.5);
assert.equal(pfbm2(0.3, 0.7, 3, 0), 0.5);
assert.equal(ridged2(0.3, 0.7, 0), 0.5);
assert.ok(Number.isFinite(fbm2(0.3, 0.7, Infinity)), '非有限 octave 输入不得产生 NaN');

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

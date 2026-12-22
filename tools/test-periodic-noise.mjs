import assert from 'node:assert/strict';
import { createEffect } from '../src/core/index.js';
import { makeNoise, pfbm2 } from '../src/core/noise.js';
import rays from '../src/effects/light/rays.js';

// 独立导出的 pfbm2 走通用路径；直接比较双精度结果，不能只看量化后的像素。
function check(noise, x, y, period, octaves) {
  const actual = noise.pfbm2(x, y, period, octaves);
  assert.equal(actual, pfbm2(x, y, period, octaves, noise.seed),
    `seed=${noise.seed}, x=${x}, y=${y}, period=${period}, octaves=${octaves}`);
  return actual;
}

// 交错使用实例、周期和层数：周期 2 的第二层与周期 4 的第一层大小相同、种子不同。
const sources = [0, -17, 777, 0xffffffff, Number.MAX_SAFE_INTEGER].map(makeNoise);
for (let i = 0; i < 128; i++) {
  const x = i * 0.173 - 11, y = 9 - i * 0.317;
  for (const [period, octaves] of [[2, 2], [4, 3], [3, 2], [2], [4, 2], [3, 3], [2, 3]]) {
    for (const noise of sources) check(noise, x, y, period, octaves);
  }
}

const noise = sources[1];
for (const period of [2, 3, 4]) for (const octaves of [2, 3]) {
  // 二进制可精确表示的坐标平移整周期后，应逐位一致，包括跨越负坐标接缝。
  for (const [x, y] of [[-period, 0], [-0.125, -0.25], [period - 0.0625, 0.875]]) {
    const base = check(noise, x, y, period, octaves);
    assert.equal(check(noise, x + period, y, period, octaves), base);
    assert.equal(check(noise, x, y - period, period, octaves), base);
  }
  for (const v of [-0, -Number.MIN_VALUE, 1 - Number.EPSILON, 1 + Number.EPSILON,
    2 ** 29 - 0.125, 2 ** 29, 2 ** 32 + 0.375, Number.MAX_SAFE_INTEGER, 2 ** 53, Number.MAX_VALUE, Infinity, NaN]) {
    check(noise, v, -3.25, period, octaves);
    check(noise, 0.75, -v, period, octaves);
  }
}

for (const period of [undefined, -2, 0, 1, 2.5, 3, 5, 8, 1e12, NaN, Infinity, '2']) {
  for (const octaves of [-1, 0, 1, 2, 2.75, 3, 4, 16, 17, NaN, Infinity, '2']) {
    check(noise, -3.125, 2.718, period, octaves);
  }
}
for (const seed of [undefined, '42', 0.5, NaN, Infinity]) check(makeNoise(seed), 0.123, -1.5, 2, 3);

const actual = createEffect(rays, { size: 32 }, { fit: false });
const reference = createEffect(rays, { size: 32 }, { fit: false });
reference.ctx.noise.pfbm2 = (x, y, period, octaves) => pfbm2(x, y, period, octaves, reference.ctx.noise.seed);
for (let frame = 0; frame < actual.frames; frame++) {
  assert.deepEqual(actual.renderFrame(frame).data, reference.renderFrame(frame).data, `light.rays 第 ${frame} 帧像素`);
  assert.deepEqual(actual.surface.data, reference.surface.data, `light.rays 第 ${frame} 帧浮点缓冲`);
}
console.log('周期噪声：种子、混合参数、平铺接缝、边界及 light.rays 逐帧等值回归通过');

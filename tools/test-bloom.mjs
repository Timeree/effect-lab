import assert from 'node:assert/strict';
import { Surface } from '../src/core/surface.js';

// 逐线、逐通道的参考实现。保留滑窗的运算顺序；每像素重新求和的舍入结果可能不同。
function box(src, w, h, r, vertical) {
  const dst = new Float32Array(src.length);
  const lines = vertical ? w : h, length = vertical ? h : w;
  const step = vertical ? w * 4 : 4, k = 1 / (2 * r + 1);
  for (let line = 0; line < lines; line++) {
    for (let c = 0; c < 4; c++) {
      const base = (vertical ? line : line * w) * 4 + c;
      const sample = (i) => src[base + Math.min(length - 1, Math.max(0, i)) * step];
      let sum = 0;
      for (let i = -r; i <= r; i++) sum += sample(i);
      for (let i = 0; i < length; i++) {
        dst[base + i * step] = sum * k;
        sum += sample(i + r + 1) - sample(i - r);
      }
    }
  }
  return dst;
}

function check(surface, radius, strength) {
  const { w, h, data } = surface;
  const r = Math.min(Math.max(1, Math.round(radius)), Math.max(w, h));
  let blurred = data;
  for (let pass = 0; pass < 2; pass++) {
    blurred = box(blurred, w, h, r, false);
    blurred = box(blurred, w, h, r, true);
  }
  const expected = data.map((v, i) => v + blurred[i] * strength);
  surface.bloom(radius, strength);
  assert.deepEqual(new Uint32Array(surface.data.buffer), new Uint32Array(expected.buffer),
    `${w}×${h} 泛光 radius=${radius}, strength=${strength} 的 Float32 位模式必须一致`);
}

for (const [w, h] of [[1, 1], [1, 7], [8, 1], [2, 3], [5, 2], [9, 17], [19, 7], [256, 256]]) {
  const s = new Surface(w, h);
  for (let i = 0; i < s.data.length; i++) s.data[i] = ((i * 29) % 101 - 50) / 37;
  // 同一画布连续调用，覆盖窗口跨越两边、半径取整、负强度及累加器复用。
  check(s, -3, 0.5);
  check(s, 2.49, -0.25);
  check(s, 2.5, 1);
  check(s, 1e6, 0.7);
  check(s, 12.8, 0.35);
}

// 在 2^60 附近，先算 96 - 2^60 再加回 2^60 得 128，换成先加后减则得 0。
for (const [w, h] of [[1, 6], [6, 1]]) {
  const s = new Surface(w, h);
  s.data[0] = 2 ** 60;
  s.data[3 * 4] = 96;
  check(s, 1, 1);
}

console.log('泛光：两轮横纵模糊、边缘采样及 Float32 逐位一致性通过');

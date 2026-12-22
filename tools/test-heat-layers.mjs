// 回归：不同 heat 图层必须在 emit 之间清场，且清场不得擦除已绘制的像素。
import assert from 'node:assert/strict';
import test from 'node:test';
import { createEffect, Surface } from '../src/core/index.js';
import { nebulaHeat, spiralHeat } from '../src/effects/_tools/cosmos.js';
import gid114 from '../src/effects/experimental/gid114.js';
import gid115 from '../src/effects/experimental/gid115.js';
import gid121 from '../src/effects/experimental/gid121.js';
import gid126 from '../src/effects/experimental/gid126.js';

function heatStats(heat) {
  let active = 0, sum = 0, max = 0;
  if (heat) for (const value of heat) {
    if (value > 0.004) active++;
    sum += value;
    if (value > max) max = value;
  }
  return { active, sum, max, values: heat ? heat.slice() : null };
}

function assertSeparatedHeatLayers(def) {
  const inst = createEffect(def, { size: 64, seed: 777 }, { fit: false });
  const surface = inst.surface;
  const events = [];
  const emit = surface.emit.bind(surface);
  const clearHeat = surface.clearHeat.bind(surface);

  surface.emit = function (...args) {
    const result = emit(...args);
    events.push({ type: 'emit', ...heatStats(this.heat) });
    return result;
  };
  surface.clearHeat = function () {
    const before = this.data.slice();
    clearHeat();
    const preserved = before.every((value, index) => value === this.data[index]);
    events.push({ type: 'clearHeat', empty: !this.heat || this.heat.every((value) => value === 0), preserved });
  };

  let checked = false;
  for (let frame = 0; frame < inst.frames && !checked; frame++) {
    events.length = 0;
    const rendered = inst.renderFrame(frame);
    const emissionIndices = events.flatMap((event, index) => event.type === 'emit' ? [index] : []);
    if (emissionIndices.length < 2) continue;
    const [firstIndex, secondIndex] = emissionIndices;
    const first = events[firstIndex], second = events[secondIndex];
    if (first.active === 0 || second.active === 0) continue;

    const clear = events.slice(firstIndex + 1, secondIndex).find((event) => event.type === 'clearHeat');
    assert.ok(clear, `${def.id} 第 ${frame} 帧的第二个 emit 应使用独立热度层`);
    assert.ok(clear.empty, `${def.id} 第 ${frame} 帧 clearHeat 后热度场应为空`);
    assert.ok(clear.preserved, `${def.id} 第 ${frame} 帧 clearHeat 不得擦除已绘制图层`);
    assert.notDeepEqual(first.values, second.values, `${def.id} 的池面与飞散热度应为不同图层`);
    assert.ok(rendered.data.some((value, index) => index % 4 === 3 && value > 0), `${def.id} 第 ${frame} 帧不得为空`);
    checked = true;
  }

  assert.ok(checked, `${def.id} 应至少有一帧含两个非空 heat emit 图层`);
  console.log(`${def.id}: heat 图层分离与已绘像素保留通过`);
}

assertSeparatedHeatLayers(gid121);
assertSeparatedHeatLayers(gid126);

function alphaSum(data) {
  let sum = 0;
  for (let i = 3; i < data.length; i += 4) sum += data[i];
  return sum;
}

for (const def of [gid114, gid115]) {
  for (const [size, seed] of [[48, 1], [80, 777]]) {
    test(`${def.id} size=${size} seed=${seed} 关闭雾层后保留主体，逐帧可复现`, () => {
      // 固定取景，避免雾层改变构图后干扰透明度比较。
      const [off, on] = [0, 1].map((haze) => {
        const inst = createEffect(def, { size, seed, haze }, { fit: false });
        const frames = Array.from({ length: inst.frames }, (_, i) => inst.snapshot(i).data);
        for (let i = inst.frames - 1; i >= 0; i--) {
          assert.deepEqual(inst.renderFrame(i).data, frames[i], `haze=${haze} 第 ${i} 帧倒序重播不一致`);
        }
        return frames;
      });
      const identical = off.filter((data, i) => data.every((v, j) => v === on[i][j])).length;
      assert.equal(identical, 0, `haze=0 与 1 有 ${identical}/${off.length} 帧 RGBA 完全相同`);
      for (const [i, data] of off.entries()) {
        const alpha = alphaSum(data);
        assert.ok(alpha > 0, `第 ${i} 帧关闭雾层后主体不得消失`);
        assert.ok(alpha < alphaSum(on[i]), `第 ${i} 帧关闭雾层后总不透明度应降低`);
      }
    });
  }
}

for (const draw of [nebulaHeat, spiralHeat]) {
  test(`${draw.name} 零增益跳过采样并保留已有图层，默认增益为 1`, () => {
    const s = new Surface(16, 16);
    s.addPx(2, 3, 1, 0.5, 0.25, 0.8);
    s.heatPx(5, 6, 0.75);
    const pixels = s.data.slice(), heat = s.heat.slice();
    let samples = 0;
    const noise = { pfbm2() { samples++; return 0.75; } };
    draw(s, noise, 0.25, { gain: 0 });
    assert.equal(samples, 0, '关闭图层时不应采样噪声');
    assert.deepEqual(s.data, pixels, '不得改变已绘像素');
    assert.deepEqual(s.heat, heat, '不得改变已有热度');

    s.clear();
    draw(s, noise, 0.25);
    const defaults = s.heat.slice();
    assert.ok(defaults.some((v) => v > 0), '未传增益时应产生热度');
    s.clear();
    draw(s, noise, 0.25, { gain: 1 });
    assert.deepEqual(s.heat, defaults);
  });
}

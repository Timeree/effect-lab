// 回归：不同 heat 图层必须在 emit 之间清场，且清场不得擦除已绘制的像素。
import assert from 'node:assert/strict';
import { createEffect } from '../src/core/index.js';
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

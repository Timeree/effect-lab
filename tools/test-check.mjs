import assert from 'node:assert/strict';
import { assertConfiguration } from './check.mjs';

const def = { aspect: [2, 1], frames: 12 };
const configurations = [
  {
    params: { size: 24, frames: 3 },
    instance: { frames: 3, repeat: 1, total: 3, adv: { scale: 1 }, w: 24, h: 12 },
  },
  {
    params: { size: 96, frames: 24, zoom: 1.5 },
    instance: { frames: 24, repeat: 1, total: 24, adv: { scale: 1 }, w: 96, h: 48 },
  },
  {
    params: { size: 48, repeat: 3, scale: 2 },
    instance: { frames: 12, repeat: 3, total: 36, adv: { scale: 2 }, w: 48, h: 24 },
  },
];

for (const { params, instance } of configurations) {
  assert.deepEqual(assertConfiguration(def, params, instance), [], `valid configuration ${JSON.stringify(params)}`);
}

// Simulate an implementation that renders, but ignores every configuration override.
const ignoredInstance = { frames: 12, repeat: 1, total: 12, adv: { scale: 1 }, w: 64, h: 32 };
const failures = configurations.flatMap(({ params }) => assertConfiguration(def, params, ignoredInstance));
const failureText = failures.join('\n');
assert.match(failureText, /帧数 .*未生效/);
assert.match(failureText, /重复次数 .*未生效/);
assert.match(failureText, /总帧数 .*未生效/);
assert.match(failureText, /缩放 .*未生效/);
assert.match(failureText, /画布宽度 .*未生效/);
assert.match(failureText, /画布高度 .*未生效/);

console.log('参数配置断言回归通过');

import assert from 'node:assert/strict';
import { defineEffect, listEffects } from '../src/core/index.js';
import { assertConfiguration, assertNumericDefaults, checkParameterEffects } from './check.mjs';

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

const checkField = (field, value) => assertNumericDefaults({ schema: [field], params: { [field.key]: value } });
const radius = { key: 'radius', type: 'range', min: 0.05, max: 1 };
const count = { key: 'count', type: 'int', min: 1, max: 9 };
assert.deepEqual(checkField(radius, 0.37), [], 'range 可省略 step');
assert.deepEqual(checkField(count, 3), [], 'int 可省略 step');
assert.match(checkField(radius, 0.375).join('\n'), /radius.*未对齐/, 'range 缺省步进为 0.01');
assert.deepEqual(checkField({ ...radius, step: 0.1 }, 0.35), [], '相对 min 对齐，允许浮点误差');
assert.match(checkField({ ...radius, step: 0.1 }, 0.3).join('\n'), /radius.*未对齐/);
assert.match(checkField({ ...count, step: 2 }, 4).join('\n'), /count.*未对齐/);
for (const step of [0, -1, Infinity, NaN, null, '0.01']) {
  assert.match(checkField({ ...radius, step }, 0.35).join('\n'), /radius.*step.*无效/);
}
assert.match(checkField({ ...count, step: 0.5 }, 3).join('\n'), /count.*step.*无效/);
const postFailures = assertNumericDefaults({ schema: [], post: { dither: 0.385, bloom: 0.285 } }).join('\n');
assert.match(postFailures, /post\.dither.*未对齐/);
assert.match(postFailures, /post\.bloom.*未对齐/);

const libraryFailures = listEffects().flatMap((effect) => assertNumericDefaults(effect).map((msg) => `${effect.id}: ${msg}`));
assert.equal(libraryFailures.length, 0, `全库数值默认值必须落在滑杆步进上：\n${libraryFailures.join('\n')}`);

const synthetic = defineEffect({
  id: 'test.parameters', name: '参数探针', category: 'misc', frames: 12,
  params: { unused: 0.6, angle: 180, tint: '#ff0000', late: false, style: 'a' },
  schema: [
    { key: 'unused', label: '未读取', type: 'range', min: 0, max: 1, step: 0.01 },
    { key: 'angle', label: '周期方向', type: 'range', min: -180, max: 180, step: 1 },
    { key: 'tint', label: '透明像素颜色', type: 'color' },
    { key: 'late', label: '后段亮点', type: 'bool' },
    { key: 'style', label: '样式', type: 'select', options: [['a', '甲'], ['b', '乙'], ['c', '丙']] },
  ],
  post: { dither: 0 },
  render(c) {
    // -180、180、默认值和正中间的 0 都同图，必须再试非对称角度。
    c.s.overPx(8 + Math.round(Math.sin(c.angle()) * 5), c.frame, 1, 1, 1);
    c.s.putPx(0, 0, c.p.tint, 0.01, false); // 量化后 alpha 为零，RGB 变化不可见。
    if (c.p.late && c.frame === 7) c.s.overPx(1, 0, 1, 1, 1);
    c.s.overPx(2, 0, c.p.style === 'c' ? 1 : 0, 1, 0);
  },
});
const probe = checkParameterEffects(synthetic);
assert.equal(probe.boundaryCases, 11, '所有边界和选项均需检查，补测不计入边界');
assert.deepEqual(probe.inactive, ['unused', 'tint'], '只在可见像素不变时报告参数未生效');
assert.deepEqual(probe.sameEnds, ['angle(-180/180)'], '周期角度可由中间档确认有效');
assert.deepEqual(probe.errors, []);

const brokenOption = checkParameterEffects({
  ...synthetic,
  render(c) {
    synthetic.render(c);
    if (c.p.style === 'b') c.s.overPx(1, 1, 1, 1, 1);
    if (c.p.style === 'c' && c.frame === 4) c.s.heatPx(0, 0, NaN);
  },
});
assert.match(brokenOption.errors.join('\n'), /style=c.*第 4 帧热度场/, '前两项已有差异仍要检查后续选项的每一帧');

console.log('参数配置断言回归通过');

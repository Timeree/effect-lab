// node tools/test-effect-motion.mjs
import assert from 'node:assert/strict';
import test from 'node:test';
import { createEffect } from '../src/core/index.js';
import meteorTrail from '../src/effects/misc/meteortrail.js';
import energyShell from '../src/effects/projectile/energyshell.js';
import experimental from '../src/effects/experimental/index.js';

test('GID-141～150 注册、种子变体、单次收尾与交互取消', () => {
  for (let n = 141; n <= 150; n++) {
    const def = experimental.find(d => d.id === `exp.${n}`);
    assert.ok(def?.name.startsWith(`GID-${n} `));
    assert.equal(def.category, 'experimental');
    const inst = createEffect(def), changed = createEffect(def, { seed: 777 });
    const frame = Math.floor(inst.frames * 0.44), original = inst.snapshot(frame).data;
    assert.notDeepEqual(original, changed.snapshot(frame).data, `${def.id} 更换种子必须改变像素`);
    if (def.interactive) {
      Object.assign(inst.aim, { active: true, x: -0.75, y: 0.52, angle: 2.53 });
      assert.notDeepEqual(original, inst.renderFrame(frame).data, `${def.id} 必须响应瞄准`);
      inst.aim.active = false;
      assert.deepEqual(original, inst.renderFrame(frame).data, `${def.id} 取消瞄准后回到原画面`);
    }
    if (!def.loop) assert.ok(inst.renderFrame(inst.frames - 1).data.every(v => !v), `${def.id} 末帧完全透明`);
    else for (let f = 0; f < inst.frames; f++) {
      assert.ok(inst.renderFrame(f).data.some((v,i) => i % 4 === 3 && v > 0), `${def.id} 循环中不能有空帧`);
    }
  }
});

for (const key of ['angle', 'length']) {
  test(`流星雨 ${key} 从默认值微调一格可见变化`, () => {
    const { step } = meteorTrail.schema.find((f) => f.key === key);
    assert.equal(step, 0.01);
    const inst = createEffect(meteorTrail, { size: 128 });
    const before = inst.snapshot(0).data;
    inst.configure({ [key]: inst.p[key] + step });
    assert.notDeepEqual(inst.snapshot(0).data, before);
  });
}

test('流星雨的尾迹和亮芯都沿实际运动方向向后渐隐', () => {
  for (const angle of [-1.4, meteorTrail.params.angle, 0, 1.4]) {
    const inst = createEffect(meteorTrail, { angle, meteors: 2, size: 256, color: '#ff0000', core: '#00ff00', bloom: 0 });
    const s = inst.surface, heads = [];
    // 只记录星核位置，去掉圆形光晕，让红、绿通道分别测出两条线自身的亮度。
    s.glow = (x, y) => heads.push({ x, y });
    inst.renderFrame(inst.frames / 2 - 1);
    const prev = heads[0];
    heads.length = 0;
    inst.renderFrame(inst.frames / 2);
    const { x, y } = heads[0];
    const vx = (x - prev.x) * inst.frames, vy = (y - prev.y) * inst.frames;
    const speed = Math.hypot(vx, vy);
    assert.ok(Math.hypot(vx + Math.cos(angle) * 2.6, vy + Math.sin(angle) * 2.1) < 1e-9, `下落方向改变：${angle}`);

    for (const [channel, name] of ['尾迹', '亮芯'].entries()) {
      // 两条轨道相距约一个单位；只取第一颗星周围的预乘像素，沿速度反向投影。
      let light = 0, along = 0, across = 0, length = 0;
      s.eachIn(x, y, 0.6, (u, v, px, py) => {
        const value = s.data[(py * s.w + px) * 4 + channel];
        if (!value) return;
        const d = ((x - u) * vx + (y - v) * vy) / speed;
        length = Math.max(length, d);
        light += value;
        along += value * d;
        across += value * ((x - u) * vy - (y - v) * vx) / speed;
      });
      const label = `${name} angle=${angle}`;
      assert.ok(along / light > 0, `${label} 亮度重心应在星核后方`);
      // 与均匀亮度线段的中点留出余量，排除两端像素取整造成的假渐隐。
      assert.ok(along / light < length * 0.45, `${label} 近核端应比远端亮`);
      assert.ok(Math.abs(across / light) * s.unit < 1, `${label} 亮度重心应贴合运动轨迹`);
    }
  }
});

test('能量炮弹关闭闪烁后仍有运动，固定进度时帧号不影响像素', () => {
  const inst = createEffect(energyShell, { flair: 0 });
  const start = inst.snapshot(0).data;
  assert.notDeepEqual(inst.snapshot(1).data, start, '动画本体应继续');
  inst.progress = () => 0;
  for (let frame = 1; frame < inst.frames; frame++) {
    assert.ok(inst.renderFrame(frame).data.every((v, i) => v === start[i]), `关闭闪烁后第 ${frame} 帧仍在抖亮`);
  }
});

test('能量炮弹闪烁强度控制逐帧亮度变化，乱序渲染可复现', () => {
  function flicker(flair) {
    const inst = createEffect(energyShell, { flair }, { fit: false });
    inst.progress = () => 0.25; // 保留实际逐帧随机流和后处理，只冻结运动。
    const first = inst.snapshot(0).data;
    let diff = 0, total = 0;
    for (let frame = 1; frame < inst.frames; frame++) {
      const pixels = inst.renderFrame(frame).data;
      for (let i = 3; i < pixels.length; i += 4) {
        diff += Math.abs(pixels[i] - first[i]);
        total += first[i];
      }
    }
    assert.deepEqual(inst.snapshot(0).data, first, `flair=${flair} 重播不一致`);
    return diff / total;
  }
  const normal = flicker(energyShell.params.flair), strong = flicker(1);
  assert.ok(normal > 0 && strong > normal && strong > 0.05, `相对透明度变化：默认 ${normal}，最大 ${strong}`);
});

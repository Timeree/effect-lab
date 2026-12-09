// 高级特效工具：主题色带（热度场 → 颜色映射）
// 全部基于 core 的 ramp()：输入热度 0..1，输出 [r,g,b,a]。
import { ramp } from '../../core/index.js';

/** 火：暗红 → 橙 → 金黄 → 白芯 */
export const fireRamp = (core = '#fff3c4') => ramp([
  [0, '#3c0d02', 0], [0.18, '#8c2a08', 0.75], [0.42, '#e8641c', 0.95], [0.68, '#ffb23a', 1], [1, core, 1],
]);

/** 冰：深海蓝 → 冰蓝 → 青白 */
export const iceRamp = (core = '#f2ffff') => ramp([
  [0, '#07203d', 0], [0.22, '#155e9e', 0.75], [0.48, '#3fa8e8', 0.95], [0.74, '#9fe6ff', 1], [1, core, 1],
]);

/** 毒：墨绿 → 腐绿 → 黄绿 */
export const poisonRamp = (core = '#eaffb0') => ramp([
  [0, '#0c2606', 0], [0.22, '#2f6b10', 0.75], [0.48, '#63b514', 0.95], [0.74, '#a8e85c', 1], [1, core, 1],
]);

/** 等离子：深紫 → 品红 → 粉白 */
export const plasmaRamp = (core = '#ffffff') => ramp([
  [0, '#23062e', 0], [0.22, '#6e158f', 0.75], [0.48, '#c43bd8', 0.95], [0.74, '#ff7ae0', 1], [1, core, 1],
]);

/** 虚空：暗夜紫 → 靛蓝 → 幽紫 */
export const voidRamp = (core = '#e6dcff') => ramp([
  [0, '#0b0716', 0], [0.25, '#2c1a5e', 0.8], [0.5, '#5b3aa8', 0.95], [0.76, '#9d7fe0', 1], [1, core, 1],
]);

/** 圣金：暗金 → 亮金 → 米白 */
export const goldRamp = (core = '#fffbe8') => ramp([
  [0, '#2e1c02', 0], [0.22, '#8a5c10', 0.75], [0.48, '#e0a52a', 0.95], [0.74, '#ffd975', 1], [1, core, 1],
]);

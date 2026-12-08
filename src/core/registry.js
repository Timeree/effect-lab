// 特效注册表：新增特效只需在 src/effects/index.js 里 import 并 register 一次
import { CATEGORIES, CATEGORY_MAP } from './categories.js';

const effects = new Map();

export function registerEffect(def) {
  if (effects.has(def.id)) throw new Error(`特效 id 重复：${def.id}`);
  effects.set(def.id, def);
  return def;
}

export function registerEffects(list) {
  for (const def of list) registerEffect(def);
  return list;
}

export const getEffect = (id) => effects.get(id);

/** 按分类顺序 → 分类内按注册顺序返回 */
export function listEffects(category) {
  const all = [...effects.values()];
  if (category) return all.filter((e) => e.category === category);
  const order = new Map(CATEGORIES.map((c, i) => [c.id, i]));
  return all.sort((a, b) => (order.get(a.category) ?? 99) - (order.get(b.category) ?? 99));
}

export function listCategories() {
  return CATEGORIES.map((c) => ({ ...c, count: listEffects(c.id).length })).filter((c) => c.count > 0);
}

export { CATEGORIES, CATEGORY_MAP };

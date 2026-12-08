// 特效分类（网页侧边栏与画廊按此顺序展示）

export const CATEGORIES = [
  { id: 'light', name: '光效', en: 'Light', color: '#ffd866' },
  { id: 'flash', name: '闪光', en: 'Flash', color: '#fff3c4' },
  { id: 'muzzle', name: '炮火', en: 'Muzzle', color: '#ff9d4d' },
  { id: 'explosion', name: '爆炸', en: 'Explosion', color: '#ff6b4a' },
  { id: 'shockwave', name: '冲击波', en: 'Shockwave', color: '#7fd4ff' },
  { id: 'shield', name: '护盾', en: 'Shield', color: '#5cf2c8' },
  { id: 'magic', name: '魔法', en: 'Magic', color: '#c58bff' },
  { id: 'projectile', name: '弹道', en: 'Projectile', color: '#6fb6ff' },
  { id: 'misc', name: '通用', en: 'Misc', color: '#b8c4d6' },
  { id: 'experimental', name: '实验性', en: 'Experimental', color: '#ff5ca8' },
];

export const CATEGORY_MAP = new Map(CATEGORIES.map((c) => [c.id, c]));

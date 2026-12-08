// 特效清单：每个分类一个目录，目录下的 index.js 列出该分类的全部特效。
// 新增特效 = 在对应分类目录新建文件 + 在该分类的 index.js 里加一行。
import { registerEffect } from '../core/index.js';

import light from './light/index.js';
import flash from './flash/index.js';
import muzzle from './muzzle/index.js';
import explosion from './explosion/index.js';
import shockwave from './shockwave/index.js';
import shield from './shield/index.js';
import magic from './magic/index.js';
import projectile from './projectile/index.js';
import misc from './misc/index.js';
import experimental from './experimental/index.js';

export const EFFECTS = [light, flash, muzzle, explosion, shockwave, shield, magic, projectile, misc, experimental]
  .flat()
  .map(registerEffect);

export default EFFECTS;

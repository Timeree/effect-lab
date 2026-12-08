// 实验性分类特效清单(GID 编号 + 主题分段)
// GID 约定:id = exp.<三位编号>,name 以 GID-<编号> 开头,文件名 gid<编号>.js
// 新增 = 新建 gid###.js + 在下面 import 并加进数组(编号不要与现有重复)

// —— 101–106 炫酷炮弹 ——
import gid101 from './gid101.js'; // GID-101 能量炮弹
import gid102 from './gid102.js'; // GID-102 等离子炮弹
import gid103 from './gid103.js'; // GID-103 电弧炮弹
import gid104 from './gid104.js'; // GID-104 奇点炮弹
import gid105 from './gid105.js'; // GID-105 霜冻炮弹
import gid106 from './gid106.js'; // GID-106 追踪炮弹

// —— 107–108 等离子电弧 ——
import gid107 from './gid107.js'; // GID-107 等离子电弧
import gid108 from './gid108.js'; // GID-108 链式电弧

// —— 109–110 爆炸光效 ——
import gid109 from './gid109.js'; // GID-109 能量爆闪
import gid110 from './gid110.js'; // GID-110 环形光爆

export default [
  gid101, gid102, gid103, gid104, gid105, gid106,
  gid107, gid108,
  gid109, gid110,
];

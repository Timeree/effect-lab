// 实验性分类特效清单(GID 编号 + 主题分段)
// GID 约定:id = exp.<三位编号>,name 以 GID-<编号> 开头,文件名 gid<编号>.js
// 主题分段:041-044 复合爆炸 | 045-052 环境/氛围 | 053-060 元素/自然
//          061-068 状态/反馈 | 069-076 过渡/轨迹 | 077-084 AOE/屏幕
// 新增 = 新建 gid###.js + 在下面 import 并加进数组(编号不要与现有重复)

// —— 41–44 复合爆炸 ——
import gid041 from './gid041.js'; // GID-041 复合爆裂
import gid042 from './gid042.js'; // GID-042 殉爆连锁
import gid043 from './gid043.js'; // GID-043 岩浆迸发
import gid044 from './gid044.js'; // GID-044 湮灭奇点

// —— 45–52 环境 / 氛围 ——
import gid045 from './gid045.js'; // GID-045 斜雨
import gid046 from './gid046.js'; // GID-046 飘雪
import gid047 from './gid047.js'; // GID-047 流动雾团
import gid048 from './gid048.js'; // GID-048 横向沙尘暴
import gid049 from './gid049.js'; // GID-049 极光
import gid050 from './gid050.js'; // GID-050 水面波光
import gid051 from './gid051.js'; // GID-051 星云
import gid052 from './gid052.js'; // GID-052 浮游萤火

// —— 53–60 元素 / 自然 ——
import gid053 from './gid053.js'; // GID-053 水柱喷涌
import gid054 from './gid054.js'; // GID-054 冰晶凝结
import gid055 from './gid055.js'; // GID-055 落石岩崩
import gid056 from './gid056.js'; // GID-056 龙卷风
import gid057 from './gid057.js'; // GID-057 风刃疾风
import gid058 from './gid058.js'; // GID-058 毒雾扩散
import gid059 from './gid059.js'; // GID-059 荆棘藤蔓
import gid060 from './gid060.js'; // GID-060 熔岩涌动

// —— 61–68 状态 / 反馈 ——
import gid061 from './gid061.js'; // GID-061 中毒
import gid062 from './gid062.js'; // GID-062 燃烧
import gid063 from './gid063.js'; // GID-063 冻结
import gid064 from './gid064.js'; // GID-064 隐身
import gid065 from './gid065.js'; // GID-065 眩晕
import gid066 from './gid066.js'; // GID-066 选中高亮
import gid067 from './gid067.js'; // GID-067 落点预警
import gid068 from './gid068.js'; // GID-068 升级光柱

// —— 69–76 过渡 / 轨迹 ——
import gid069 from './gid069.js'; // GID-069 像素溶解
import gid070 from './gid070.js'; // GID-070 现身汇聚
import gid071 from './gid071.js'; // GID-071 空间扭曲门
import gid072 from './gid072.js'; // GID-072 冲刺残影
import gid073 from './gid073.js'; // GID-073 剑光拖尾
import gid074 from './gid074.js'; // GID-074 子弹时间拉丝
import gid075 from './gid075.js'; // GID-075 闪烁重组
import gid076 from './gid076.js'; // GID-076 空间裂缝

// —— 77–84 AOE / 屏幕 ——
import gid077 from './gid077.js'; // GID-077 AOE 预警
import gid078 from './gid078.js'; // GID-078 环幕弹雨
import gid079 from './gid079.js'; // GID-079 全屏故障
import gid080 from './gid080.js'; // GID-080 色差冲击
import gid081 from './gid081.js'; // GID-081 扫描脉冲
import gid082 from './gid082.js'; // GID-082 暗角聚焦
import gid083 from './gid083.js'; // GID-083 震屏闪白
import gid084 from './gid084.js'; // GID-084 能量新星

export default [
  gid041, gid042, gid043, gid044,
  gid045, gid046, gid047, gid048, gid049, gid050, gid051, gid052,
  gid053, gid054, gid055, gid056, gid057, gid058, gid059, gid060,
  gid061, gid062, gid063, gid064, gid065, gid066, gid067, gid068,
  gid069, gid070, gid071, gid072, gid073, gid074, gid075, gid076,
  gid077, gid078, gid079, gid080, gid081, gid082, gid083, gid084,
];

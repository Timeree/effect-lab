---
name: 制作特效
description: 在 Effect Lab 中新增或修改像素特效。涵盖 defineEffect 结构、render 上下文、Surface 绘图 API、确定性/无缝循环规则、参数 schema 与校验要求。当用户要求新建特效、改特效、加参数或排查特效不显示/不动画时使用。
---

# 制作特效

在 `src/effects/<分类>/` 下用 `defineEffect()` 写一个纯数据 + 两个函数的模块。
**核心约束:render 必须是无状态纯函数** —— 只依赖 `(种子, 参数, t)`,不保存任何跨帧状态。
这样任意一帧都能单独渲染,预览拖动、逐帧导出、改变帧数都天然成立。

## 坐标系(先记住这个)

- 原点 `(0,0)` 在**画面中心**,x 向右,**y 向下**(和屏幕一致,顺时针为正角)
- 画面长边对应 `[-1, 1]`;方形画面即 `x, y ∈ [-1,1]`,**1.0 = 半边长**
- 半径、线宽同样以"半边长"为单位 → 特效与分辨率、缩放无关
- 超出 `±1` 会画出画面,框架的自动取景会拉远视野(最多 2 倍);故意满屏/横贯的特效声明 `bleed: true` 跳过取景

## 特效模板

```js
import { defineEffect, TAU } from '../../core/index.js';

export default defineEffect({
  id: 'magic.myfx',          // 全库唯一,用 <分类>.<名字>
  name: '我的特效',           // 中文显示名
  category: 'magic',         // 必须是已注册分类
  desc: '一句话描述',
  loop: true,                // 循环特效:首尾无缝,progress 不取到 1
  fps: 14,                   // 基准帧率(实际 fps 随高级参数"速度/帧数"缩放)
  // frames: 12,             // 可选,默认循环帧数(不写则为 12)
  // aspect: [1, 2],         // 可选,非方形画面(宽,高)
  // bleed: true,            // 可选,跳过自动取景
  // interactive: { hint: '移动鼠标改变方向' },  // 可选,启用鼠标瞄准
  params: { color: '#ff8a2a', count: 6 },     // 每个参数必须有默认值
  schema: [                  // 参数面板,顺序即 UI 顺序
    { key: 'color', label: '主色', type: 'color' },
    { key: 'count', label: '数量', type: 'int', min: 1, max: 12, step: 1 },
  ],
  post: { levels: 9, dither: 0.6, bloom: 0.3 },   // 后处理(可选)
  init(c) { /* 可选:用 c.rng 预生成粒子等只与种子有关的数据 */ },
  render(c) { /* 必需:把 t ∈ [0,1) 这一帧画到 c.s */ },
});
```

写完在 `src/effects/<分类>/index.js` 里 `import` 并加进导出数组,然后 `npm run check`。

## render(c) 上下文

| 访问 | 说明 |
|---|---|
| `c.s` | `Surface` 画布,所有绘制都画到它 |
| `c.t` | 本帧归一化进度 `0..1`(循环特效取不到 1,保证首尾无缝) |
| `c.p` | 当前参数(专属参数 + 高级参数) |
| `c.noise` | 绑定种子的噪声集(见下) |
| `c.rng` | 本帧随机流(mulberry32,种子确定) |
| `c.rngAt(k)` | 第 k 段的独立随机流(闪电/闪烁"隔几帧重新随机"用) |
| `c.fork(label)` | 派生一条独立随机流(init 里预生成粒子用) |
| `c.color(key)` | 读颜色参数,返回 `[r,g,b]` 0..1(有缓存,别自己 hex()) |
| `c.angle(key)` / `c.point(x,y)` | 交互方向/落点(未激活时回落到参数) |
| `c.frames` / `c.time` | 循环帧数 / 以秒计的时间 |

**禁止 `Math.random()`** —— 会破坏确定性(同种子两次渲染必须逐像素一致)。

## Surface 绘图 API(`c.s.*`)

坐标一律用单位坐标;`col` 接受 `[r,g,b]` 或 `'#rrggbb'`。

**加色 vs 覆盖**:发光体(火、光、电)用 `add*` / `additive: true`;实体(烟、石、护盾面)用默认覆盖。加色叠加不会发黑,适合光。

| 方法 | 用途 |
|---|---|
| `glow(x,y,radius,col,intensity,power)` | 加色径向光晕,`(1-d/r)^power` 衰减,**最常用** |
| `disc(x,y,radius,col,alpha,soft,additive)` | 实心圆,soft 为边缘柔化比例 |
| `ring(x,y,radius,width,col,alpha,soft,additive)` | 圆环,width 为环宽 |
| `arc(x,y,radius,width,a0,a1,col,...)` | 圆弧(弧度) |
| `line(x0,y0,x1,y1,width,col,alpha,additive,tail,soft)` | 胶囊线段,tail>0 沿方向渐隐(拖尾) |
| `rect(x,y,w,h,col,alpha,additive)` | 轴对齐矩形 |
| `glint(x,y,size,col,alpha,rot,thin)` | 十字星芒(闪光/星光) |
| `puff(x,y,radius,col,alpha,rough,seed,soft)` | 边缘被噪声打毛的圆团(烟/尘/爆炸) |
| `add(x,y,col,a)` / `over(x,y,col,a)` | 单像素 |
| `mulPx(px,py,k)` | 压暗已有内容(画裂纹/焦痕) |

**标量场(热度)**:先 `heatPx` / `heatGlow` 累加一个标量场,再一次 `emit(rampFn)` 按色带映射成颜色。
适合火焰、能量流这类"强度→颜色"的连续场,比逐像素调色更干净:

```js
s.heatGlow(0, 0, 0.5, 1.5, 2);
s.emit(energyRamp(col, core));   // energyRamp 来自 core/index.js
```

**逐像素遍历**(需要自定义场时):

```js
s.each((x, y, px, py) => {        // eachIn(x,y,r,fn) 可只遍历包围盒
  const d = Math.hypot(x, y);
  if (d > 1) return;
  s.addPx(px, py, col[0], col[1], col[2], 1 - d);   // 加色
});
```

**后期**:`s.bloom(radius, strength)` 泛光(通常交给 `post.bloom`,不要手动调)。

## 粒子与闪电(`core/index.js` 导出)

**无状态粒子**:位置由 `(粒子参数, t)` 解析求出,不做逐帧积分 —— 改帧数、跳帧都不影响结果。

```js
init(c) {
  // spawn(随机流, 数量, make) → 粒子描述数组,存到 c 上
  c.puffs = spawn(c.fork('puffs'), 16, (r, i) => ({
    delay: r.range(0, 0.25), life: r.range(0.5, 0.9),
    x: 0, y: 0, vx: r.range(-1, 1), vy: r.range(-1, 1),
    drag: 2, g: 0.5, size: 0.1, size2: 0.2,
  }));
},
render(c) {
  eachParticle(c.puffs, c.t, (q, st) => {
    // st = { age, x, y, size, rot },age 0..1 可用于淡入淡出
    s.puff(st.x, st.y, st.size, smoke, (1 - st.age) ** 2, ...);
  });
}
```

**闪电**:`boltPath(rng, x0,y0,x1,y1, sway, depth)` 中点位移生成折线,`drawBolt(s, pts, width, col, core, alpha)` 三层描边(辉光+主体+亮芯)。

## 噪声(`c.noise.*`)

| 方法 | 用途 |
|---|---|
| `n2(x,y)` / `n3(x,y,z)` | 值噪声 [0,1] |
| `fbm2(x,y,oct)` / `fbm3` | 分形布朗运动(叠加细节) |
| `pfbm2(x,y,period,oct)` | **可平铺 fBm**,循环特效用它保证无缝 |
| `ridged(x,y,oct)` | 脊状噪声(亮线/裂纹) |
| `worley(x,y,period)` | 细胞噪声,返回 [F1,F2] |

## 无缝循环(最重要的规则)

`loop: true` 的特效,首帧和末帧必须衔接。做法:

1. **旋转/周期运动**:角度用 `t * TAU * k`(k 为整数),一个循环恰好转 k 圈
2. **噪声流动**:用 `pfbm2(x, y - t * P, P)`,位移量取周期 P 的整数倍
3. **对称旋转**(光芒/花瓣):旋转速度用 `TAU / n`(n 为瓣数),一个循环转过一个对称周期
4. **禁止**在 render 里用帧号做自增状态(如 `frame++`),那会破坏"任意帧可单独渲染"

单次特效(`loop: false`)不要求无缝,末帧通常是消散完的空帧。

## 参数 schema

```js
{ key, label, type, ... }
```

| type | 额外字段 | 说明 |
|---|---|---|
| `color` | — | 颜色选择器 |
| `range` | `min, max, step` | 滑杆 + 数值框 |
| `int` | `min, max, step` | 整数滑杆 |
| `select` | `options: [['值','显示名'],...]` | 下拉 |
| `bool` | — | 开关 |

**规则**:
- `params` 里每个键都必须在 `schema` 中且有默认值;`schema` 里的键也必须在 `params` 中
- 默认值必须在 `[min, max]` 内;`select` 默认值必须在 options 里;`color` 默认值必须是 `#rrggbb`
- 每个参数必须有 `label`(中文)
- 参数名避开保留字:`seed/size/zoom/frames/speed/repeat/loop/scale/levels/alphaLevels/dither/bloom`
- **范围要合理**:上限太宽会产生难看的极端值或被自动取景抵消(拉到头画面不变);下限要考虑"能否关掉"(烟量/电弧数等允许 0)
- 框架会按 schema 自动钳制用户输入,但**渲染函数内部不要假设参数一定在范围内**(做防御性 clamp)

## 后处理(`post`)

| 字段 | 说明 |
|---|---|
| `levels` | 颜色量化级数,越少越"像素画"(默认 8) |
| `dither` | 0..1 有序抖动强度,柔和色带 |
| `bloom` | 0..1 泛光强度 |

## 校验(`npm run check`)

提交前必须通过(失败会退出码 1)。逐个特效检查:
- **定义合法性**:每个参数有默认值、默认值在 `[min,max]` 内、`select` 默认值在 options 里、`color` 默认值是 `#rrggbb`、每个参数有 `label`
- **可渲染**:全部帧无 NaN/Infinity;至少一帧非空(全空报错)
- **有动画**:各帧不能几乎相同(单次特效)
- **循环无缝**:首尾帧差不应明显大于相邻帧差
- **确定性**:同种子两次渲染逐像素一致;种子不同结果应不同
- **参数鲁棒性**:`{size:24,frames:3}`、`{size:96,frames:24,zoom:1.5}`、`{size:48,repeat:3,scale:2}` 三组极端参数下不能全空
- **图集尺寸**:`renderSheet()` 输出尺寸 = 帧宽×scale×repeat
- **每个 select 样式**:下拉的每个选项都要能渲染出内容

## 常见坑

1. **特效不显示**:99% 是模块 404 或语法错 —— 看 `npm run check` 和浏览器控制台
2. **全空**:render 里除零/NaN,或 `each` 里提前 `return` 条件写反
3. **不动画**:`t` 没用上,或把 `t` 当帧号用
4. **循环有跳变**:用了非整数周期的噪声/旋转,或末帧没回到起点
5. **两次渲染不一样**:用了 `Math.random()` 或 `Date.now()`
6. **画面被裁切**:内容超出 `±1` 且没声明 `bleed`,自动取景最多拉远 2 倍
7. **过曝成白块**:加色叠加太猛,降低 `intensity`/`alpha` 或用覆盖混合
8. **拖尾发黑**:加色淡出时颜色和 alpha 同步缩放(`glow` 已处理);覆盖混合淡出会发黑

## 参考实现(按模式)

| 模式 | 参考文件 |
|---|---|
| 加色光晕 + 逐像素场 | `src/effects/light/pulse.js`、`light/rays.js` |
| 无缝旋转 + 噪声 | `src/effects/light/halo.js`、`magic/circle.js` |
| 无状态粒子 + 烟 | `src/effects/muzzle/rocket.js`、`explosion/smoke.js` |
| 闪电 | `src/effects/magic/lightning.js`、`shockwave/emp.js` |
| 热度场 + 色带 | `src/effects/misc/fire.js`、`explosion/fire.js` |
| 护盾网格 | `src/effects/shield/hex.js` |
| 单次爆发(非循环) | `src/effects/explosion/fire.js`、`flash/hit.js` |

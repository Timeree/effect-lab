# 特效实验室 · Effect Lab

代码生成的 2D 俯视像素特效库，带网页预览与图集导出，可打包为单文件静态页。

**在线使用:** <https://timeree.github.io/effect-lab/>

全部特效由代码实时生成（无贴图），参数可调、逐帧可复现，适合独立游戏 / 像素游戏的项目符号、爆炸、法术等视觉素材。

## 特性

- **167 个特效，10 大分类**：光效、闪光、炮火、爆炸、冲击波、护盾、魔法、炮弹、通用、实验性（40 项）
- **实时预览**:逐帧播放 / 拖动 / 循环,网格 / 纯黑 / 地面 / 浅色四种背景,正常 / 加色两种混合
- **参数可调**：颜色、数量、尺寸、强度等参数实时生效并在本地记忆。修改后点击冰蓝色参数名可单独恢复默认值，折叠栏的小方块表示其中有改动。
- **后台渲染**：大尺寸和高开销预览、暂停补帧及较大的 PNG 导出使用 Web Worker。浏览器不支持时自动回到主线程路径，保留相同尺寸、帧数和取景。
- **确定性**:同一种子逐帧完全可复现,换种子即可得到不同变体
- **收藏与随机**:一键收藏常用特效,或随机打开一个特效找灵感
- **石墨色工作台**：桌面常驻分类栏，窄屏横滑切换。卡片显示完整 ID、帧数、前三种参数色样和交互标记。支持循环/单次筛选、按名称/分类排序、键盘导航、触屏操作与减少动态偏好。
- **键盘操作**:`/` 搜索、`M` 开关列表动效、`Space` 播放、`←/→` 逐帧；聚焦图集可用方向键、`Home/End` 选帧，另有 `F` 收藏、`B` 切背景、`Esc` 关闭
- **一键导出**:横向逐帧 PNG 图集 / 当前帧 PNG / JSON 元数据,支持批量导出整个分类
- **像素后处理**:色阶量化、有序抖动、泛光,导出即得像素画风格
- **单文件分发**:`npm run build` 同时产出线上双文件包与 `effect-lab.html`,双击即可离线打开

## 新增实验性特效 · GID-141～150

在「实验性」分类按默认顺序浏览时，新编号排在最前面。也可以在搜索框输入名称、`exp.143` 或 `GID-143`。预览画布上的四角标记指示画布范围，不会进入 PNG。点击胶片或下方帧号即可暂停选帧；点击重复图集中的某一轮，会在该轮内逐帧查看。

| 循环 | 单次 |
| --- | --- |
| [141 霜棱星冕](https://timeree.github.io/effect-lab/#exp.141) · 冰晶棱面逆向交错 | [145 磁轨裂炮](https://timeree.github.io/effect-lab/#exp.145) · 指针瞄准、双轨充能 |
| [142 烬羽天翔](https://timeree.github.io/effect-lab/#exp.142) · 飞羽振翅、三束尾焰 | [146 天罚落剑](https://timeree.github.io/effect-lab/#exp.146) · 剑翼展开、触地冲击 |
| [143 虚界魔瞳](https://timeree.github.io/effect-lab/#exp.143) · 竖瞳追踪指针、眨眼 | [148 赤月断空](https://timeree.github.io/effect-lab/#exp.148) · 双刃斩裂月轮 |
| [144 潮生双鲤](https://timeree.github.io/effect-lab/#exp.144) · 双鲤摆尾追逐 | [150 星陨连爆](https://timeree.github.io/effect-lab/#exp.150) · 落点预警、流星连击 |
| [147 冥蝶幻舞](https://timeree.github.io/effect-lab/#exp.147) · 收展双翼、尾突飘动 | |
| [149 雷狱囚笼](https://timeree.github.io/effect-lab/#exp.149) · 八极旋转、电弧放电 | |

## 快速开始

```bash
npm install
npm run dev      # 构建一次并启动 http://localhost:5173
```

零运行时依赖，开发与构建需要 Node.js 22+（唯一开发依赖 esbuild）。

## 脚本

| 命令 | 说明 |
|---|---|
| `npm run dev` | 构建一次，再启动本地预览服务器（端口默认 5173，可用 `node server.mjs 端口` 改） |
| `npm start` | 只启动本地服务器（不重新构建） |
| `npm test` | 运行以下三组单测，以及单文件构建和静态服务器回归 |
| `npm run test:core` | 渲染与内存边界、参数复现、周期噪声和泛光像素对照 |
| `npm run test:ui` | 缩略图调度、播放器、胶片预览和导出 |
| `npm run test:effects` | 参数配置与步进、热度分层、循环接缝、运动方向和闪烁控制 |
| `npm run test:browser` | Chromium 回归：键盘、点击、触屏、弹窗焦点、列表末帧及预览与实际 PNG 的像素对照；需先构建并启动 `node server.mjs 5199` |
| `npm run check` | 回归校验:逐个特效检查定义合法性、可渲染性、确定性、循环无缝、参数鲁棒性 |
| `npm run check:deep` | 独立测试全部特效参数边界、专属参数是否产生可见像素变化以及连续循环端点 |
| `npm run sheets` | 批量渲染图集到 `/tmp/pvfx-sheets`(可选 `--out --size --frames --scale --cols --bg --params`) |
| `node tools/browser-stress.mjs` | Chromium 390×844 触屏视口 + 4 倍 CPU 节流（默认滚动 120 秒，检查导出响应、取消和落盘 PNG 像素；加 `--duration 15000 --all-playback` 可滚动 15 秒并审计全库播放；需先启动 `node server.mjs 5199`） |
| `node tools/browser-stress.mjs --interactions` | 单独测量大尺寸播放、连续调参、暂停预取和指针移动的主线程长任务与刷新间隔；加 `--cpu 1` 关闭 CPU 节流 |
| `npm run build` | 生成 `dist/`(线上双文件包)与单文件 `effect-lab.html` |

## 项目结构

```
effect-lab/
├── index.html               网页入口（引用 dist/）
├── dist/                    线上产物：app.js + lab.css（npm run build 生成）
├── server.mjs               零依赖静态服务器(npm start)
├── effect-lab.html          单文件打包产物(npm run build 生成，已提交)
├── src/
│   ├── core/                框架(特效作者只需 import 这一个目录)
│   │   ├── registry.js      特效注册表
│   │   ├── effect.js        特效定义 / 实例 / 渲染上下文 / 自动取景
│   │   ├── surface.js       像素画布 Surface(绘制图元 + 后处理)
│   │   ├── particles.js     粒子发射器
│   │   ├── noise.js         噪声
│   │   ├── rng.js           可复现随机数
│   │   ├── color.js         颜色工具
│   │   ├── categories.js    分类定义
│   │   └── util.js          通用工具
│   ├── effects/             特效,按分类一个目录,每类一个 index.js 清单
│   │   ├── _tools/          高级特效工具库(噪声域 / 粒子 / 电弧 / 色带 / 星云…)
│   │   ├── light/ flash/ muzzle/ explosion/
│   │   ├── shockwave/ shield/ magic/ projectile/ misc/
│   │   └── experimental/    实验性特效(GID 编号)
│   └── ui/                  网页界面
│       ├── theme.css        石墨色工作台(唯一样式源)
│       ├── entry.js         单一脚本入口（页面 / Worker）
│       ├── app.js           页面状态、列表、弹窗、事件
│       ├── worker-client.js 后台任务、进度、取消与降级
│       ├── render-worker.js 后台预览帧和 PNG 编码
│       ├── list.js          特效网格(懒渲染 / 限帧 / 时间预算)
│       ├── player.js        预览播放器
│       ├── controls.js      参数控件(滑杆 / 颜色 / 下拉 / 开关)
│       ├── sheet.js         图集预览(空闲时渲染)
│       ├── exporter.js      PNG / JSON 导出
│       └── dom.js           DOM 工具
└── tools/
    ├── test-core.mjs         核心 API 回归测试
    ├── test-raster.mjs       三角形共边与线段、圆环、圆弧裁剪对照
    ├── test-bloom.mjs        泛光滑窗 Float32 一致性
    ├── test-periodic-noise.mjs 周期噪声缓存精度与确定性
    ├── test-check.mjs        特效配置与边界断言
    ├── test-build.mjs        单文件资源完整性扫描回归
    ├── test-ui.mjs           UI 调度与海报缓存回归
    ├── test-player.mjs       播放器缓存与预取回归
    ├── test-sheet.mjs        胶片取景、重复、选帧与取消
    ├── test-exporter.mjs     导出边界、清理与取消回归
    ├── test-heat-layers.mjs  多热度层隔离回归
    ├── test-effect-loops.mjs 连续时间循环接缝回归
    ├── test-effect-motion.mjs 运动方向与闪烁参数回归
    ├── test-server.mjs      静态服务器绑定与路径回归
    ├── test-ui-interactions.mjs Chromium UI 交互回归
    ├── browser-ux.mjs        Chromium 多视口与 UX 检查
    ├── browser-stress.mjs    触屏滚动、实时播放和大图集压力检查
    ├── measure-interactions.mjs 连续输入与实际画布更新测量
    ├── worker-regression.mjs 离线版线程切换、像素、取消和降级检查
    ├── check.mjs             全库回归校验
    ├── render-sheets.mjs    批量渲染图集
    ├── build.mjs            线上双文件包 + 单文件打包
    └── png.mjs              极简 PNG 编码器
```

## 新增一个特效

1. 在 `src/effects/<分类>/` 新建文件,例如 `src/effects/magic/myfx.js`:

```js
import { defineEffect, TAU } from '../../core/index.js';

export default defineEffect({
  id: 'magic.myfx',            // 全库唯一
  name: '我的特效',
  category: 'magic',
  desc: '一句话描述',
  loop: true,                  // 循环特效首尾无缝
  fps: 14,
  params: { color: '#ff8a2a', count: 6 },   // 每个参数必须有默认值
  schema: [                    // 参数面板(顺序即 UI 顺序)
    { key: 'color', label: '主色', type: 'color' },
    { key: 'count', label: '数量', type: 'int', min: 1, max: 12, step: 1 },
  ],
  render(c) {
    const { s, t, p } = c;     // s=画布, t=进度 0..1, p=参数
    // 用 s.each / s.glow / s.line / s.ring ... 画到画布上
  },
});
```

2. 在该分类的 `index.js` 里 `import` 并加进数组。
3. `npm run check` 校验通过即可。

> 规则:`id` 全库唯一;`params` 里的每个键都必须出现在 `schema` 中且有默认值;
> 参数名不要用保留字(`seed/size/zoom/frames/speed/repeat/loop/scale/levels/alphaLevels/dither/bloom`)。

## 核心绘制 API

- `Surface.ellipse(x, y, rx, ry, color, alpha, soft, additive, rotation)` 绘制可旋转椭圆。
- `Surface.polyline(points, width, color, alpha, additive, closed, soft)` 绘制开放或闭合折线。
- `Surface.triangle(a, b, c, color, alpha, additive)` 绘制实心三角形，顶点使用 `[x, y]`，支持不同绕序和画布裁剪。共享边按像素中心左闭右开归属，拼接加色时不会重复点亮。
- `src/effects/_tools/facets.js` 提供 `facet()`（明暗分面，可偏折脊线）和 `ribbon()`（沿 `[x, y, 半宽]` 路径绘制变宽曲带），适合冰晶、羽片、鱼身、弧刃和拖尾。
- `Surface.clearHeat()` 清空标量热度场并保留 RGBA 图层；多次 `emit()` 使用不同色带时，可用它隔离各层热度。
- `EffectInstance.renderFrame(i)` 复用像素缓冲；要跨帧保留数据时用 `snapshot(i)`，它会返回独立的 RGBA 副本。
- `renderFrameScaled(i, scale, target)` 默认返回独立的最近邻放大帧；连续导出时可传入等长的 `Uint8ClampedArray` 作为 `target`，下次写入会覆盖它。
- `configure(partialParams)` 支持局部更新并保留其他参数；数值、颜色和下拉项会按 schema 归一化。

## 预览与后台任务

- 预览长边达到 112px，或打开 `light.rays`、`exp.114`、`exp.116`、`exp.132` 时，播放器按需启用后台线程。小尺寸首帧不必等待线程启动；播放时提前准备下一帧，暂停画面就绪后停止逐刷新轮询。拖动期间合并尚未提交的输入，不会堆积整条渲染队列。
- 输出达到 65,536 像素或预览计算较重时，支持 `OffscreenCanvas` 的浏览器在独立线程内绘图和编码，主线程只接收进度与最终 Blob。取消、切换或关闭时终止对应导出，不下载过期结果。
- 线程使用同一份构建脚本生成的 Blob，不再下载特效库；无需额外部署 Worker 文件。自托管时若 `worker-src` 禁止 `blob:`，仍可使用原有渲染路径，但大尺寸任务可能影响响应。

## 导出格式

- **PNG 图集**：横向排列所有帧，多次重复也在同一行。导出和详情预览使用相同的自动取景；鼠标临时瞄准和预览背景不写入 PNG。
- **当前帧**：以相同的取景和导出倍率保存所选帧。
- **JSON**：保留原有尺寸、帧数、帧率和 `params` 等字段，`advanced` 记录包含缩放、量化、泛光在内的高级参数。使用相同版本的特效定义即可恢复：

  ```js
  const inst = createEffect(def, { ...meta.params, ...meta.advanced });
  ```

  `cycleFrames` 为一轮帧数，`frames` 为重复后的总帧数。PNG 图集的宽、高分别为 `frameWidth × scale × frames`、`frameHeight × scale`。
- **批量导出**：依次导出当前筛选结果的图集。网页导出最长边为 16384px，总像素不超过 3200 万；核心 API 的单次放大帧或图集 RGBA 缓冲上限为 128 MiB。

## License

[MIT](./LICENSE)

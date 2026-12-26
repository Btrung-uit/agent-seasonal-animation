# Seasonal Touches

**Codex Desktop (Windows)** — The dedicated adapter is documented in [Codex Seasonal Touches](docs/codex.md).
Use `npm run codex -- launch` from a separate terminal after fully exiting Codex, or install the Windows startup monitor described in the guide. All four seasons animate across the full window; winter snow accumulates on the rounded composer and the bottom edge and can be cleared by clicking or dragging.

复刻 Antigravity 2.38.0 输入框上方的「下雪小动画」（官方叫 **Seasonal touches**），
并顺手做了春 / 夏 / 秋三个版本。零依赖、单文件 Canvas、可以直接塞进任何有 DOM 的
Agent 客户端。

| 冬（对标原版） | 春 | 夏 | 秋 |
| --- | --- | --- | --- |
| ![winter](docs/screenshots/winter-dark-composer.png) | ![spring](docs/screenshots/spring-dark-composer.png) | ![summer](docs/screenshots/summer-dark-composer.png) | ![autumn](docs/screenshots/autumn-dark-composer.png) |

悬停出现 `Hide snow`（原版行为）· 打字融化霜层 · 清空/发送吹飞积雪 · 右键雪脊切季节：

![hover](docs/screenshots/winter-dark-hover-composer.png)

> 行为规格来自对正在运行的 Antigravity 2.38.0 的只读观察，见
> [docs/reference-notes.md](docs/reference-notes.md)。**没有复制任何厂商代码**，
> 引擎是按观察到的行为从零写的。

## 快速开始

```bash
node scripts/build.mjs        # 生成 dist/seasonal-touches.{esm,iife}.js
node scripts/serve.mjs        # http://127.0.0.1:4173/ 看演示（也可直接双击 demo/index.html）
node scripts/check.mjs        # 无头浏览器里跑 14 项行为校验
node scripts/test-inject.mjs  # 端到端验证 CDP 注入器（挂载 / 幂等 / 卸载）
node scripts/shot.mjs         # 重新生成 docs/screenshots 里的图
```

需要 Node ≥ 22（用到内置 `WebSocket`）和一个 Chromium 内核浏览器（Edge / Chrome）。

## 用法

### 1) 页面里直接用

```html
<script src="dist/seasonal-touches.iife.js"></script>
<script>
  // 挂在输入框容器上；card 是「霜层」要铺的那张圆角卡片
  const fx = SeasonalTouches.mount('#composer', {
    card: '.composer-card',   // 选择器 / 元素 / 'auto'（自动找圆角容器）/ 省略=target
    season: 'auto',           // auto | winter | spring | summer | autumn
    theme: 'auto',            // auto | dark | light（auto 会看 data-theme / prefers-color-scheme）
  });

  fx.setSeason('spring');     // 换季
  fx.setCornerRadius(24);     // 雪脊圆角（null = 自动读卡片圆角）
  fx.setTheme('light');       // 强制配色
  fx.setIntensity(1.5);       // 粒子密度
  fx.hide(); fx.show();       // 隐藏 / 恢复（会记在 localStorage）
  fx.resetDismissed();        // 把悬停 Hide 按钮找回来
  fx.burst(200, 40);          // 在画布坐标 (200,40) 处爆一团
  fx.state;                   // 调试用状态快照
  fx.destroy();               // 卸载并还原所有 DOM / 样式
</script>
```

ESM / 打包器：

```js
import { SeasonalTouches, mount, autoMount, seasonForDate, holidayWindow } from './dist/seasonal-touches.esm.js';
```

### 2) 选项

| 选项 | 默认 | 说明 |
| --- | --- | --- |
| `season` | `'auto'` | `auto` 按月份（`hemisphere: 'south'` 可翻转） |
| `theme` | `'auto'` | 读 `data-theme` / `data-color-mode` / `color-scheme` / 系统偏好，变化时自动换色 |
| `intensity` | `1` | 粒子数量倍率（0.3–3） |
| `above` / `sidePad` | `101` / `16` | 天空带高度、左右外扩（与原版一致） |
| `ridgeLift` / `ridgeOverhang` / `maxPile` / `minPile` | `0` / `0` / `5.5` / `1.6` | 雪脊抬升、外扩、最大/最小厚度（贴合卡片顶边与圆角） |
| `cornerRadius` | `null`（自动） | 雪脊跟随的圆角半径（px）；自动 = 读卡片的 `border-top-*-radius`。可用 `setCornerRadius()` 实时调 |
| `ridgeBox` | 卡片（若是目标的子元素）否则目标 | 雪脊落在哪个元素上（宽度、圆角都以它为准） |
| `frostRadius` / `frostInset` / `frostAlpha` | `null` / `0` / `1` | 霜层调试项：圆角（null=卡片圆角）、整体内缩 px、透明度。`setFrost({radius,inset,alpha})` |
| `settingsButton` | `true` | 是否显示 ⚙ 设置按钮；`setSettingsButton(false)` 可运行时移除 |
| `card` | `target` | 霜层铺在哪个元素上（选择器 / 元素 / `'auto'`） |
| `input` | 自动探测 | 监听文本长度的输入框（textarea / contenteditable / `[data-composer-input]`） |
| `overlay` / `overlayZ` | `true` / `-1` | 框内霜层；`-1` = 在卡片背景之上、文字之下 |
| `hideButton` / `contextMenu` / `restoreChip` | `true` / `true` / `false` | 悬停隐藏按钮 / 右键雪脊菜单 / 隐藏后的还原按钮（默认关：只用设置开关恢复） |
| `zIndex` | `2` | 天空层层级（⚙ 气泡与 DSH 设置页里的「图层优先级」，-2…6）。负数 = 特效画在宿主面板**下面**（不遮挡），此时目标会自动变成独立层叠上下文；`setZIndex()` 可运行时改 |
| `onSettingsChange` | `null` | 设置气泡改动时回调宿主，方便持久化 |

> 圆角分工：**雪脊**（骑在卡片边沿上）跟 `cornerRadius`；**框内霜层**永远贴卡片自己的圆角，并且被裁到雪线以下——所以同一圆角上不会出现两条弧。`fx.state.frostRadius` 可以看到霜层当前用的半径。霜层容器用内联 `!important` + `clip-path: inset(0 round …)` 双重裁剪，宿主 CSS 改不掉，霜层不会溢出卡片圆角。
| `interactive` | `true` | 鼠标吹风、点击爆雪 |
| `storageKey` | `'seasonal-touches.hidden'` | 记住隐藏状态；`null` 关闭持久化 |
| `dateGate` | `null` | `{from, to}`，只在窗口内显示；`holidayWindow()` 给出原版的 12/1–1/1 |
| `reducedMotion` | `'auto'` | 尊重 `prefers-reduced-motion`（只画静态帧） |
| `fps` | `60` | 帧率上限。原版约 30fps，本复刻默认跟显示器刷新率 |
| `revealMs` | `4000` | 挂载 / 启用 / 换季 / 隐藏后，隐藏按钮主动显示多久（之后恢复悬停显示）；`Infinity` = 常显 |
| `seed` | `20261204` | 随机种子（同种子形状可复现） |

### 3) 交互一览

- **打字** → 霜层融化（24 字降到 6%），雪脊每 90ms 薄 26% 并冒雪尘。
- **清空 / 发送** → 雪脊几乎被吹光（×0.04）+ 22 颗雪尘。
- **鼠标快速划过** → 给附近的粒子加速（吹风），停栖的萤火虫会被惊飞。
- **点击输入框上方** → 爆一团粒子，并在落点处把雪脊炸出缺口。
- **右键雪脊** → 菜单：`Hide Seasonal Touches` + 季节切换。
- **悬停特效区域（输入框上方）** → 右上角 `Hide snow / Hide petals / Hide fireflies / Hide leaves`；鼠标停在输入框本身**不会**显示。
- **点 ⚙**（Hide 旁边，同样只在特效区域悬停时出现）→ 设置气泡：启用 / 季节 / 主题 / 强度 / **圆角半径滑块**（拖动实时预览）。
- **右键雪脊** → 菜单里有「设置…」，⚙ 被隐藏时也能打开设置气泡。
- **刚挂载 / 刚启用 / 刚换季 / 刚隐藏** → 按钮会主动显示 4 秒（不用先悬停），之后回到悬停显示。
- **点过 Hide 之后**：不出现 Show 按钮，只能在设置里用开关恢复；并且**第二次启用后 Hide 按钮也不再出现**（同 Antigravity 的 `suppressDismissButton`）。想找回可在设置气泡里点「恢复悬停 Hide 按钮」，或调用 `fx.resetDismissed()`。
- 页面隐藏、被遮挡、滚出视口时自动暂停；`prefers-reduced-motion` 下只画静态帧。

## 适配到其他 Agent 客户端

核心思路：**这个效果只需要「一个能插入 DOM 的输入框容器」**。所以能不能适配，只取决于
宿主给不给你插 DOM 的机会。

| 客户端类型 | 能否适配 | 方式 |
| --- | --- | --- |
| Electron / Chromium 壳（Antigravity、Codex 桌面端、Cursor、Trae、Qoder、WorkBuddy…） | ✅ 可以 | `adapters/cdp-inject.mjs`：用 DevTools 协议在运行时注入，不改宿主文件 |
| 有插件系统且开放 UI 槽位（DeepSeek Harness） | ✅ 可以（官方路径） | `adapters/dsh/`：client plugin 往 `conversation.composer.dock` 槽位注册组件 |
| 纯网页端（ChatGPT 网页、DeepSeek 网页…） | ✅ 可以 | 引入脚本 / 油猴脚本，`SeasonalTouches.auto()` 自动找输入框 |
| VS Code 系插件（Codex IDE 扩展等） | ⚠️ 间接 | 扩展进程不能直接改 workbench DOM；用 CDP 注入宿主窗口，或改 `workbench.html`（会被更新覆盖） |
| 终端 TUI（Codex CLI、Claude Code…） | ⚠️ 只能companion | 没有 DOM，无法贴到它自己的输入框上；用 `adapters/terminal/terminal-snow.mjs` 在分屏里放一段 |
| 只有官方扩展体系、不允许注入（Antigravity 官方插件：skills/MCP/rules/hooks/sidecar） | ❌ 做不到 | 官方体系没有「改宿主输入框 UI」的能力；sidecar 只能在 Aux Pane 里放自己的 UI |

### Antigravity（选择器已在你本机验证）

Antigravity 自己就带 `--remote-debugging-port=0`，所以**不用重启**就能注入：

```bash
node adapters/cdp-inject.mjs --app antigravity --attach
node adapters/cdp-inject.mjs --app antigravity --attach --season spring --persist
node adapters/cdp-inject.mjs --app antigravity --attach --uninject   # 撤销
```

预设里做了两件事：目标 `#antigravity.agentSidePanelInputBox` + 卡片 `.surface-composer-card`；
并用 CSS 把原版自带的 `[data-testid="holiday-snow-overlay"]` 与
`[data-testid="holiday-frost-overlay"]` 隐藏，避免两套雪叠在一起。
效果随应用重启消失（不落盘），想要跨重启就每次启动后跑一次，或把它放进你的启动脚本。

> 坑：容器 id 里带点号（`antigravity.agentSidePanelInputBox`），所以预设用的是
> `[id="antigravity.agentSidePanelInputBox"]`；写成 `#antigravity.agentSidePanelInputBox` 匹配不到。

先只读确认一下（不会注入）：

```bash
node tools/verify-preset.mjs --app antigravity
```

### Codex 桌面端

The dedicated Windows adapter is now preferred: `npm run codex -- launch`.
See [Codex Seasonal Touches](docs/codex.md) for setup and verification. The generic injector below is retained for compatibility.

Codex 桌面端是 Chromium 壳（`ChatGPT.exe`），但**默认不开调试端口**，需要带参数启动：

```bash
# 先完全退出 Codex，然后：
chatgpt-desktop.exe --remote-debugging-port=0        # 执行别名，可带参数
node adapters/cdp-inject.mjs --app codex --attach
```

或者一步到位（脚本负责带参数拉起）：`node adapters/cdp-inject.mjs --app codex --launch`。
目标选择器 `[data-codex-composer-root]` 已在 Codex 26.1218.6710.0 的真实窗口中验证，
专用适配器能够识别实际输入框；如果没挂上，用
`node tools/inspect-host.mjs --user-data-dir "%APPDATA%\Codex\web\chatgpt-desktop" --probe composer`
看一眼真实结构再调 `--selector`。

### Codex CLI / 终端类

没有 DOM，所以**不能**贴在它自己的输入框上。能做的是：

```bash
node adapters/terminal/terminal-snow.mjs --season winter --rows 5 --width 90
```

在 Windows Terminal / tmux 的分屏里放在 Agent 面板上方；按任意键会让雪脊变薄（模拟打字），
`q` 退出。要真正「贴到输入框」，只能等官方提供 TUI 插件点，或者用桌面端。

### DeepSeek Harness

DSH 是 Cordis 架构，Web 客户端有官方 client plugin 机制。`adapters/dsh/` 现在是
**符合标准的插件**（bundle patch `insert` + `dsh.client` + `__ModuleLoader__.load` 工厂），
并已在 DSH Desktop 0.2.2-rc.5 上实测：

```bash
node scripts/build-dsh.mjs        # 生成 adapters/dsh/lib/{index,client}.js
"D:\Program Files\DSH-Desktop\resources\runtime\cli\bin\dsh.cmd" plugin --profile desktop add "F:\Project\SnowAnimation\adapters\dsh"
# 重启 DSH 桌面端，打开任意已有会话即可（空状态页不渲染 dock 槽位）
```

![DSH](docs/screenshots/dsh-corner-zoom.png)

设置入口：**设置 → 季节特效**（启用开关 / 季节 / 主题配色 / 强度 / **雪脊圆角滑块**）。
详见 [adapters/dsh/README.md](adapters/dsh/README.md)（含卸载命令、配置项、注意事项）。
想要零风险兜底：DSH 桌面端是 Electron，也可以用 `adapters/cdp-inject.mjs --app dsh --attach`
（需要带调试端口启动）。

### 任意 Chromium 客户端（通用）

```bash
node adapters/cdp-inject.mjs --list            # 看内置预设与验证状态
node adapters/cdp-inject.mjs --exe "C:\path\App.exe" --user-data-dir "%APPDATA%\App" \
     --selector "#composer" --card auto --launch
```

找选择器的方法：

```bash
node tools/verify-preset.mjs --app <name>                                     # 只读校验预设
node tools/inspect-host.mjs --user-data-dir "%APPDATA%\App" --probe composer   # 实时 DOM
node tools/asar.mjs files "<app>\resources\app.asar" --ext .js --top 15         # 打包产物
node tools/asar.mjs grep  "<app>\resources\app.asar" "composer" --ctx 130 --max 12 --top 25
```

### 合规提醒

运行时注入只改渲染层、不改宿主文件、可随时 `--uninject` 撤销，但它绕过了宿主自己的插件
体系——是否允许取决于各家的服务条款，Antigravity 社区里对「CDP 注入改 UI」有过讨论。
如果只是自己用，风险很低；要分发给别人，请先确认对应客户端的条款。

## 验证状态

| 项 | 状态 |
| --- | --- |
| 引擎行为（挂载/帧率/打字融霜/清空吹雪/换季/爆雪/粒子尺寸/吹风上限/隐藏/恢复/按钮回归/圆角覆盖/悬停区域/卸载/无控制台报错） | ✅ `scripts/check.mjs` 27 项全过 |
| 四季 + 深浅色 + 悬停按钮渲染 | ✅ `scripts/shot.mjs` 出图，见 `docs/screenshots/` |
| CDP 注入器（挂载 / 幂等 / 卸载） | ✅ `scripts/test-inject.mjs` 在无头 Chromium 的裸宿主页上验证 |
| Antigravity 预设的选择器 | ✅ 读取自本机 Antigravity 2.38.0 的实时 DOM（**未在你的窗口里实际注入**） |
| Codex Windows 专用适配器 | ✅ Codex 26.1218.6710.0 真实窗口验证：下雪、霜层、设置、隐藏/恢复、卸载/重新挂载 |
| DSH 插件 | ⚠️ 按官方 client-plugin 文档写的脚手架，未在真实 DSH 上运行 |
| 终端版 | ✅ 冒烟测试通过（ANSI 渲染 + 按键变薄） |

## 目录

```
src/seasonal-touches.js        引擎源码（ESM，零依赖）
dist/                          构建产物：esm + iife（window.SeasonalTouches）
demo/index.html                仿 Antigravity 的演示页 + 控制面板
demo/host-test.html            「什么都不知情」的裸宿主页，用来测注入
adapters/cdp-inject.mjs        CDP 注入器（Antigravity / Codex / DSH / 通用）
adapters/presets.mjs           各客户端预设（路径、选择器、原版屏蔽 CSS）
adapters/dsh/                  DeepSeek Harness client plugin 脚手架
adapters/terminal/             终端版（Codex CLI 这类无 DOM 客户端）
scripts/                       build / serve / check / test-inject / shot
tools/                         只读勘察工具：asar 读取、CDP 客户端、DOM 探针
docs/reference-notes.md        原版行为规格（复刻依据）
docs/screenshots/              渲染图
```

## 已知限制

- 霜层依赖「卡片是堆叠上下文」：引擎会给卡片加 `isolation: isolate`（卸载时还原）；
  极少数宿主样式会因此变化，可把 `overlayZ` 改成 `0` 放到文字上层。
- 天空带默认高 101px，需要输入框上方有空间；空间不够时把 `above` 调小。
- 终端版只是 companion 动画，无法贴在 TUI 自己的输入框上。

## 发布到 GitHub

仓库里已经包含构建产物（`dist/` 给演示页，`adapters/dsh/lib/` 给 DSH 插件），
所以 clone 下来就能直接用；改完源码记得跑一次 `node scripts/build.mjs && node scripts/build-dsh.mjs`。

```bash
git init
git add -A
git commit -m "feat: seasonal touches — snow / petals / fireflies / leaves for agent composers"
git remote add origin <你的仓库地址>
git push -u origin main
```

> `docs/screenshots/dsh-*.png` 是从本机 DSH 截的图，里面带会话标题；公开仓库前建议删掉或换成打码版本。

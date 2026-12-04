# 参照笔记：Antigravity 2.38.0 的 Seasonal touches

这份笔记是复刻的依据。信息来自 2026-12-04 对本机正在运行的 Antigravity 2.38.0
（Windows，Electron 44.9.1 / Chromium 152）的**只读**观察：通过它自带的
`--remote-debugging-port=0` 暴露的 CDP 读取实时 DOM，并从 `main.js` 里读了相关逻辑。
**没有复制任何厂商代码**——`src/seasonal-touches.js` 是按这些行为规格从零实现的。

## 1. 生效条件

| 项 | 值 |
| --- | --- |
| 功能开关 | feature flag `holidayFrost`（`enabled` / `ignoreDate`），仅 Web.Desktop 与 Electron 宿主 |
| 用户设置 | `jetski.seasonalTouches.enabled`（设置 › 外观 › **Seasonal touches**，描述 "Small holiday details through Jan 1"） |
| 日期窗口 | 2026-12-01 ~ 2027-01-01（含），即 `year===2026 && month===11 || year===2027 && month===0 && day===1` |
| 关闭方式 | 悬停出现的 **Hide snow** 按钮、右键雪脊菜单里的 **Hide Seasonal Touches**、设置里的开关 |

## 2. DOM 结构（实时读取）

```
div[id="antigravity.agentSidePanelInputBox"].surface-composer.relative.flex.flex-col.p-px.rounded-2xl.bg-card-border
 ├─ div[data-testid="holiday-snow-overlay"]  .pointer-events-none.absolute.inset-0.z-[2]  (contain: layout)
 │   ├─ canvas   ← 雪 + 雪脊，style: left:-16px; top:-101px; width: 992px; height: 124px
 │   ├─ div[data-testid="holiday-snow-ridge-hit"]  .pointer-events-auto.-top-[8px].left-4.right-4.h-[8px]
 │   │        ← 雪脊命中条；外面套了右键菜单（Hide Seasonal Touches）
 │   └─ button[data-testid="holiday-frost-dismiss-button"]  aria-label="Hide Seasonal Touches"
 │            style: top:-97px; right:-12px；内容 "<span>Hide snow</span>" + close 图标
 │            class: … can-hover:opacity-0 can-hover:pointer-events-none（悬停才显示）
 └─ div.surface-composer-card.relative.z-[1]
     └─ div[data-testid="holiday-frost-overlay"]  .pointer-events-none.absolute.inset-0.-z-[1].overflow-hidden.rounded-[inherit]
         └─ canvas  ← 框内霜层，铺满整张卡片
```

注意：容器 id 里**带点号**（`antigravity.agentSidePanelInputBox`），CSS 选择器必须写成
`[id="antigravity.agentSidePanelInputBox"]`，`#antigravity.agentSidePanelInputBox` 匹配不到。
卡片圆角实测 `20px`，容器圆角 `21px`。

## 3. 雪（sky canvas）

- 画布尺寸 = `(输入框宽 + 32) × 124` CSS px，`left:-16px`、`top:-101px`；DPR 跟随设备。
- 雪脊几何：原点 `x=11, y=96`，宽 `输入框宽 + 10`——也就是比输入框左右各多出 5px。
- 雪脊底形 `k[x]`：两端 26px 内按圆角公式 `26 - sqrt(26² - (26-x)²)` 下沉，中间为 0，
  所以积雪是贴着输入框圆角长的。
- 高度图 `h[x]` 初值：`max(0.3, 1.6 + 1.1·sin(0.045x+1) + 0.7·sin(0.13x+4) + 0.4·sin(0.31x))`
  再乘边缘衰减 `clamp((min(x, n-1-x) - 16) / 22)`；上限 `5.5px × 同一衰减`。
- 雪花 34 片：`vy 13–29 px/s`、`r 0.6–1.6`、`alpha 0.35–0.85`、摆动速度 `0.6–1.8`、摆幅 `7px`；
  顶部 22px 淡入，越过雪脊线后 18px 淡出。
- 落雪：雪花穿过雪脊表面时向 ±5 列做高斯沉积（`0.3·r·exp(-d²/8)`，受上限约束）。
- 吹雪 `puff(count, scale)`：`h *= scale`，并从雪脊上抛出 `count` 颗雪尘
  （`vx ±23`、`vy -(8..38)`、重力 `70 px/s²`、寿命 `0.7–1.3s`）。
- **打字联动**（订阅输入框文本长度）：
  - 有字时每 ≥90ms 一次 `puff(5, 0.74)` → 雪脊每次薄 26%，冒 5 颗雪尘；
  - 文本长度从 ≥2 变成 0（清空/发送）时 `puff(22, 0.04)` → 雪脊几乎被吹光。
- 帧循环约 30fps（`dt` 上限 0.05s）；`document.hidden`、被遮挡、滚出视口（IntersectionObserver
  `rootMargin: 120px`）时暂停；`prefers-reduced-motion` 时只画静态一帧。

## 4. 霜（card canvas）

- 铺满输入框卡片，`z-index:-1`（在卡片背景之上、文字之下）。
- 生长量 `grow = 1 - min(1, len/24) × 0.94`：**输入框为空时霜最满，24 字时只剩 6%**；
  回冻慢（速率 1.1/s）、融化快（3.4/s）。
- 两块霜：右上角（`scale(-1,1)`）与左下角（`scale(1,-1)`，强度 ×0.36），
  半径 `175 × k × (0.25 + 0.75·grow)`，`k = min(1, 宽×0.92/238)`。
- 每块包含：径向雾（haze）、细碎冰晶（specks，按透明度分 8 桶）、蕨状霜枝（递归分叉，
  越靠近角越长）、沿卡片两条边的圆角描边（rim）。
- 圆角半径取自卡片的 `border-top-right-radius` / `border-bottom-left-radius`。
- 调色板（深/浅）：雾 `196,224,255` / `110,162,218`；冰晶 `230,242,255` / `74,128,188`；
  霜枝 `226,240,255` / `62,118,182`；描边 `235,246,255` / `92,152,216`（alpha 0.42）。

## 5. 隐藏按钮与菜单

- 悬停判定：指针（无按键按下）落在 `x ∈ [left-16, right+16]`、`y ∈ [top-5-96, bottom]` 内即显示。
- 按钮文案 `Hide snow`，`aria-label` 与 tooltip 为 `Hide Seasonal Touches`（tooltip 延迟 200ms）。
- 触屏等无 hover 能力的设备上常显。
- 右键雪脊命中条 → 宿主菜单项 **Hide Seasonal Touches**（`visibility_off` 图标）。

## 6. 本复刻与原版的差异（有意为之）

| 原版 | 本复刻 |
| --- | --- |
| 仅冬季，仅 12/1–1/1 | 四季（冬/春/夏/秋）+ 按日期自动选择；日期窗口变成可选 `dateGate` |
| 悬停按钮文案固定 `Hide snow` | 文案随季节变化（`Hide snow` / `Hide petals` / `Hide fireflies` / `Hide leaves`） |
| 帧循环约 30fps（33ms 节流） | 默认 60fps（跟显示器刷新率），帧节流带 4ms 容差，避免 60Hz 屏被量化到 20fps |
| 点过 `Hide snow` 后按钮被 `suppressDismissButton` 永久抑制，只能从设置恢复 | 同样：点过 Hide 后不出现 Show 按钮，第二次启用后 Hide 按钮也不再出现，只由设置开关控制（`resetDismissed()` 可找回）；状态变化后按钮会主动显示 4 秒 |
| 悬停判定覆盖整个输入框（`y ≤ bottom`） | 只在特效区域（输入框上方）悬停才显示；停在输入框里不显示，避免打字时误触 |
| 霜层描边用卡片圆角（卡片是唯一圆角来源） | 同样：霜层永远贴**卡片自己的**圆角（`border-top-right-radius` / `border-bottom-left-radius`），滑块只改雪脊；并且霜层被裁到雪线以下，两者不会在同一圆角上出现两条弧 |
| 右键用宿主菜单 | 自带一个小菜单（含季节切换，方便没有设置面板的宿主） |
| 无鼠标互动 | 鼠标划过吹风、点击爆雪、隐藏后有还原按钮 |
| 关闭后只能在设置里恢复 | 额外提供还原 chip 与 `show()` API |
| 34 片雪固定 | 数量随宽度与 `intensity` 缩放 |

## 7. 观察方法（可复现）

```bash
# 读实时 DOM（只读）
node tools/inspect-host.mjs --user-data-dir "%APPDATA%\Antigravity" --match 127.0.0.1 --probe snow
node tools/inspect-host.mjs --user-data-dir "%APPDATA%\Antigravity" --match 127.0.0.1 --probe composer

# 从打包产物里找关键字窗口（只读，输出到临时目录）
node tools/fetch-chunk.mjs --user-data-dir "%APPDATA%\Antigravity" --match 127.0.0.1 \
     --keyword holiday-snow-ridge --out "$env:TEMP\agy-ref"
node tools/ref-locate.mjs "$env:TEMP\agy-ref\chunk-1.js" hits "holiday" 200 12

# 其它 Electron 客户端：先看它的 asar 里有什么选择器
node tools/asar.mjs files "<app>\resources\webview.asar" --ext .js --top 15
node tools/asar.mjs grep  "<app>\resources\webview.asar" "data-composer" --ctx 130 --max 12 --top 25
```

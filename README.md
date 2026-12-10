<p align="right"><b>简体中文</b> · <a href="./README_EN.md">English</a></p>

<p align="center">
  <img src="./docs/assets/hero.png" alt="Antigravity Island Joule" width="100%">
</p>

<p align="center">
  <b>给 Google Antigravity 的 Windows 桌面灵动岛。</b><br>
  纯黑 OLED 胶囊贴在屏幕顶边，一只像素紫猫替你盯着 Agent 干活和剩余额度。
</p>

<p align="center">
  <img alt="Windows 11" src="https://img.shields.io/badge/Windows-11-000000?style=flat-square&logo=windows11&logoColor=white">
  <img alt="Electron 44+" src="https://img.shields.io/badge/Electron-44%2B-000000?style=flat-square&logo=electron&logoColor=9FEAF9">
  <a href="./LICENSE"><img alt="MIT" src="https://img.shields.io/badge/License-MIT-000000?style=flat-square"></a>
  <a href="https://github.com/72joules/antigravity-island-joule/releases/latest"><img alt="Latest Release" src="https://img.shields.io/github/v/release/72joules/antigravity-island-joule?style=flat-square&label=Release&color=9B85E0&labelColor=000000"></a>
</p>

<p align="center">
  <a href="#-两种上手方式">快速上手</a> ·
  <a href="https://github.com/72joules/antigravity-island-joule/releases/latest">下载 .exe</a> ·
  <a href="#状态一览">状态一览</a> ·
  <a href="#工作原理与隐私">工作原理与隐私</a>
</p>

<p align="center">
  <img src="./docs/assets/demo.webp" alt="交互与动效演示：唤出 → 额度大卡 → 设置面板 → 切换刘海形态 → 思考 / 踩奶 / 追星 → 光标避让 → 完成庆祝" width="100%">
</p>

<p align="center"><sub>上图每一帧都由真实的 <code>src/renderer/index.html</code> 逐帧渲染（<code>docs/assets/src/record-demo.mjs</code>），不是后期合成。</sub></p>

---

## 它是什么

Agent 在后台跑长任务时，你通常要切回窗口才知道它是在思考、在调工具，还是已经结束了；额度什么时候见底也要手动去查。

**Antigravity Island Joule** 把这些信息收进屏幕顶部一枚纯黑胶囊。平时它缩成一道 5px 的细线，不占地方；Agent 一开始工作，胶囊会从顶边滑出来，左边的哈基米紫猫跟着任务阶段换动作；任务结束时弹一张完成卡片，配一声提示音。

## 亮点

### 纯黑 OLED 壳体 · 180Hz 弹簧动效

- 壳体填充 `#000000`，内描一圈发丝光边。在 OLED 屏上，胶囊和屏幕边框融为一体。
- 尺寸变化由临界阻尼弹簧逐帧求解，帧率跟随屏幕刷新率，180Hz 屏上满帧运行。动画停稳后坐标吸附到物理像素整数位，125% / 150% 缩放下文字和像素猫都不发虚。
- 窗口关闭了 Windows 11 DWM 的透明边框、圆角和阴影材质，所以四周不会出现灰框。
- 开启「贴顶隐身」后，胶囊收成 `94×5` 的贴顶细条。空闲且静止时动画循环自动休眠，不再逐帧绘制。
- 主进程每 20ms 采样一次光标：鼠标顶到屏幕上沿立即唤出；悬浮胶囊被鼠标靠近时会主动躲回顶边，不挡视线。

### 哈基米紫猫 · 6 态像素桌宠

<p align="center">
  <img src="./docs/assets/hakimi-states.svg" alt="哈基米 6 态像素动画" width="100%">
</p>

哈基米是一只 15×10 格的原生像素猫。所有动作都用整数格位移和 `steps()` 逐帧切换，放大缩小都保持锐利，没有补间产生的模糊。

| 状态 | 什么时候出现 | 动作 |
| --- | --- | --- |
| 打盹 | 静置 3 分钟 | 闭眼缩成猫面包，头顶飘 `z` |
| 思考 | 模型开始推理 | 左右耳交替抖动、侧目、慢摆尾 |
| 踩奶 | 连续调用多步工具 | 两只前爪交替踩、身体轻颠 |
| 追星 | ≥ 2 个对话同时运行 | 追着两颗极光像素星扑 |
| 庆祝 | 任务完成 | `^ ^` 眯眼、蹦跳、头顶冒像素红心 |
| 异常 | 任务出错 / 输出上限 | 飞机耳、`> <` 眼、尾巴炸毛 |

### 零门槛接入 Antigravity

- **实时任务进度**：通过 Antigravity 官方的 `hooks.json` 挂一个只读旁路脚本，只记录「开始思考 / 工具完成 / 任务结束」三类事件。它**不拦截任何权限审批**，也**不需要管理员权限**；可以在设置里一键开关，关闭时会清理干净。
- **5h / 7d 剩余额度**：低频调用官方 `agy` CLI（`agy -p "/usage" --output-format json`）读取剩余比例和重置时间。剩余 ≤ 20% 时数字和进度条转为柔红。只在 Antigravity 运行时查询，不读 Cookie，不碰密钥，也不访问第三方网络。

### 面向更多 AI 的底座

数据层按适配器拆在 `src/providers/` 下，由 `provider-hub.js` 统一汇总状态快照和事件。首发版只接 Antigravity，后续计划逐步加入更多 AI 工具（见 [Roadmap](#roadmap)）。

## 状态一览

<p align="center">
  <img src="./docs/assets/island-states.png" alt="空闲胶囊 → 运行态 → 通知 → 大卡 → 设置面板" width="100%">
</p>

| 形态 | 尺寸 | 怎么进入 |
| --- | --- | --- |
| 贴顶隐身 | `94×5` | 无操作自动收起（可在设置里改为常驻） |
| 空闲胶囊 | `136×32` | 鼠标顶到屏幕上沿，或 `Alt+Shift+I` |
| 运行胶囊 | `188×32` | Agent 开始工作时自动滑出 |
| 同心通知 | `316×52` | 任务完成 / 异常时自动弹出 |
| 展开大卡 | `328×148` | 左键点击胶囊 |
| 设置面板 | `328×186` | 右键点击胶囊或大卡 |

> 以上截图由 `docs/assets/src/build.mjs` 直接取 `src/renderer/index.html` 的真实样式和 DOM 渲染。界面文字目前为简体中文。

## 🚀 两种上手方式

### 方式一：把仓库链接丢给你的 Antigravity，让它自己装（推荐）

你已经在用 Antigravity，环境就不用自己配了。把下面这段话复制给它：

> 请拉取并阅读 `https://github.com/72joules/antigravity-island-joule` 的 `README.md`，帮我完成环境准备并启动桌面灵动岛，顺便检查我的 `agy` 命令行额度查询和实时进度（Hook）是否都已就绪。

Agent 会按下面的清单完成安装，最后告诉你怎么用。

### 方式二：下载 `.exe` 双击运行

去 [GitHub Releases](https://github.com/72joules/antigravity-island-joule/releases/latest) 下载：

- `Antigravity-Island-Joule-*-win-x64-portable.exe`：免安装，双击即用；
- `Antigravity-Island-Joule-*-win-x64-setup.exe`：安装版，带开始菜单快捷方式。

两种都不需要 Node.js，也不需要命令行。

<details>
<summary><b>给 Antigravity Agent 的自动安装清单（5 步）</b></summary>

<br>

如果你是正在替用户安装本项目的 AI Agent，请按以下 5 步执行（全程仅操作当前用户目录，**不需要管理员权限**）：

1. **落盘到固定持久目录（勿放 `scratch` 临时目录）**：
   - 将仓库克隆或解压到 `%LOCALAPPDATA%\AntigravityIslandJoule\app`（或用户指定的固定目录）。
2. **安装隔离 Electron 运行时（不污染项目目录，不装全局依赖）**：
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -NoLaunch
   ```
   *(会自动将 Electron 44+ 解压到 `%LOCALAPPDATA%\AntigravityIslandJoule\runtime\electron\`；若检测到旧版低于 v44 会自动升级。)*
3. **直接拉起灵动岛到用户桌面（脱离 Agent 非交互子进程会话）**：
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\launch.ps1 -Detached
   ```
   - 使用 `-Detached` 会通过无管理员权限的一次性交互式计划任务拉起桌面窗口（执行后自动清理临时任务），确保命令结束后灵动岛依然稳稳常驻桌面；
   - 首次启动会自动、安全地在 `~/.gemini/config/hooks.json` 中写入独立的 `"antigravity-island-joule"` 节点（保留用户原有配置），无需手动编辑 JSON。
4. **静默检查本机 `agy` CLI 额度接口（只读检查）**：
   ```powershell
   agy -p "/usage" --output-format json
   ```
   - **如果已安装且正常返回 JSON**：无需额外啰嗦，直接进入第 5 步汇报即可；
   - **如果未检测到 `agy` 命令（或未登录）**：**不要中止灵动岛启动**（灵动岛和哈基米实时任务进度动画依然可以完整使用），记下状态并在第 5 步温和提醒用户。
5. **安装完成后，请用简短几行向用户汇报上手方式（不要只说“已完成”）**：
   - **基本用法**：鼠标滑到屏幕正上方顶边（或按 `Alt+Shift+I`）唤出；左键点击胶囊展开 5h/7d 额度大卡（点大卡顶行可一键切回 Antigravity 窗口，点右上角时间可刷新额度）；右键胶囊或大卡进入设置面板，可切换刘海/悬浮胶囊、贴顶隐身/常驻，以及一键开启「开机自启」。
   - **若第 4 步未检测到 `agy` CLI**：顺带说明当前实时动画和任务提醒都已可用，但 5h/7d 剩余额度暂无法同步；建议安装并登录 `agy` CLI（解锁 5h/7d 剩余额度、重置倒计时与 ≤20% 柔红预警），并主动询问「是否需要我现在顺便帮你安装并配置 `agy` CLI？」（若用户同意，可查阅 `https://antigravity.google/docs/getting-started.md` 与 `https://antigravity.google/docs/cli/reference.md` 协助安装并引导登录）。

</details>

### 离线演示全套动画

不连 Antigravity 也能先看效果：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\launch.ps1 --demo
```

按顺序演示：思考转耳 → 踩奶工作 → 双并发追星 → 完成红心与提示音。

## 日常怎么用

- **唤出**：鼠标滑到屏幕正上方顶边（`y ≤ 2`）立即唤出，或按 `Alt+Shift+I`（被占用时自动改用 `Alt+Shift+G`）。
- **空闲胶囊**：左边是哈基米，右边是紫点和 `5h` 剩余额度。
- **左键点胶囊**：展开大卡，看 5h / 7d 剩余额度和重置倒计时。点大卡顶行切回 Antigravity 窗口，点右上角同步时间手动刷新额度。
- **右键点胶囊或大卡**：原位切到 4 行设置面板，可调整外观形态（刘海 / 悬浮胶囊）、显示方式（贴顶隐身 / 常驻显示）、消息提醒（完成通知 / 提示音），以及开机自启和实时进度开关。
- **自定义提示音**：把 `.wav` / `.mp3` / `.ogg` 放进 `%LOCALAPPDATA%\AntigravityIslandJoule\sounds\`，命名为 `done.*`（完成）或 `error.*`（异常），无需重启即可生效。

## 工作原理与隐私

灵动岛通过两条**相互独立、只在本机运行、只读**的通道接入 Antigravity。所有文件都写在当前用户的 `%LOCALAPPDATA%\AntigravityIslandJoule\` 和 `~/.gemini/config/` 下，**不需要管理员权限**。

<details>
<summary><b>1. 实时任务进度：只读事件 Hook</b></summary>

<br>

- **做什么**：Antigravity 官方支持在 `~/.gemini/config/hooks.json` 里挂接事件回调。开启「实时进度」后，模型开始思考（`PreInvocation`）、工具调用完成（`PostToolUse`）、任务结束（`Stop`）这三个时刻，Antigravity 会把模型名、步数和结束原因交给轻量脚本 `agy-hook.js`。
- **不阻塞**：不拦截 `PreToolUse` 权限审批。脚本只往 `%LOCALAPPDATA%\AntigravityIslandJoule\agy-events.jsonl` 追加一行精简事件，然后立刻返回 `{}` 放行。
- **不破坏原配置**：只增删 `hooks.json` 里独立的 `"antigravity-island-joule"` 节点。写入前自动备份 `.bak` 并原子替换；在设置面板里可以一键关闭并清理。

</details>

<details>
<summary><b>2. 5h / 7d 额度：官方 <code>agy</code> CLI 低频只读查询</b></summary>

<br>

- **做什么**：后台静默执行：
  ```text
  agy -p "/usage" --output-format json
  ```
  优先使用 `%LOCALAPPDATA%\agy\bin\agy.exe`，找不到时再从系统 `PATH` 查找。程序解析 `Gemini Models` 组里 `5h` 和 `weekly (7d)` 两项的剩余比例与重置时间，并缓存到 `%LOCALAPPDATA%\AntigravityIslandJoule\agy-quota-cache.json`。
- **查询频率**：
  - 只在检测到 Antigravity 桌面端运行时查询；
  - 启动时缓存超过 5 分钟就查一次，平时每 12 分钟一次，每轮任务结束 5 秒后补查一次（两次成功查询至少间隔 150 秒）；
  - 手动点击大卡右上角可以立即刷新（30 秒冷却）。
- **不碰凭据**：不读浏览器 Cookie，不读本地密钥库，不发任何第三方网络请求。

</details>

## 常见问题

<details>
<summary>胶囊右边一直显示 <code>—</code>，大卡显示「未同步」？</summary>

1. 确认 Antigravity 桌面端正在运行；
2. 在终端执行 `agy -p "/usage" --output-format json`，确认能正常输出 JSON。如果报错或提示未登录，先登录 `agy` 命令行，再点大卡右上角的「未同步」立即刷新。

</details>

<details>
<summary>额度有显示，但干活时哈基米不动？</summary>

右键灵动岛打开设置面板，确认「实时进度」已点亮。没点亮就点一下开启，不用重启电脑；正在运行的对话从下一轮开始生效。

</details>

## Roadmap

- [x] Antigravity 首发：实时任务进度 + 5h / 7d 额度 + 哈基米 6 态
- [x] GitHub Actions 自动打包 Portable / Setup `.exe`
- [ ] 空闲胶囊可选双额度（`5h` 单数 / `5h · 7d` 双数）
- [ ] 基于 `src/providers/` 接入更多 AI：Claude、Codex、Gemini CLI、DeepSeek 等

## 开发

```powershell
# Node 原生单元测试
npm test

# 重新生成 README 图片与演示动画（零依赖，需本机装有 Chrome 或 Edge）
node docs/assets/src/build.mjs
node docs/assets/src/record-demo.mjs
```

推送 `v*` 标签后，`.github/workflows/release-win.yml` 会先跑测试，再在 Windows Runner 上打包 Portable 与 Setup `.exe`，发布到 GitHub Releases。

## License

[MIT](./LICENSE) © Joule

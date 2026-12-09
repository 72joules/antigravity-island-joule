# Antigravity Island Joule

Windows 11 平台 **180Hz 纯黑 OLED 桌面灵动岛 HUD**，专为 **Google Antigravity** 打造：内置原创像素桌宠 **哈基米紫猫（6 套猫科动画）**、实时任务进度监控与 5h / 7d 剩余额度显示。

> **全程无需管理员权限**，纯本地运行、不读取或上传任何账号密码/Token。
> 底层已按多 AI Provider 适配器架构解耦（`src/providers/`），当前为纯 Antigravity 首发版，未来将陆续支持 Claude、Codex、Gemini CLI、DeepSeek 等更多 AI。

---

## 最快上手：直接让你的 Antigravity 帮你安装（推荐）

既然你本来就在用 Antigravity，根本不用手动折腾环境——把本项目文件夹（或仓库链接）直接发给你的 Antigravity，复制下面这段话让它自己装好即可：

> **复制给你的 Antigravity：**
> 请拉取并阅读 `https://github.com/72joules/antigravity-island-joule` 的 `README.md`，帮我完成环境准备并启动桌面灵动岛，顺便检查我的 `agy` 命令行额度查询和实时进度（Hook）是否都已就绪。

### 给 Antigravity Agent 的自动安装清单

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

---

## 其他启动方式

- **方式 A（最省心 · Release 免安装包）**：前往 [GitHub Releases](https://github.com/72joules/antigravity-island-joule/releases) 下载 `Antigravity-Island-Joule-*-win-x64-portable.exe` 或 `*-setup.exe`，双击直接运行（零 Node.js / 零命令行依赖）。
- **方式 B（离线演示全套动画）**：
  ```powershell
  powershell -NoProfile -ExecutionPolicy Bypass -File .\launch.ps1 --demo
  ```
  按顺序演示：**思考转耳 → 踩奶工作 → 双并发追星 → 任务完成红心庆祝与提示音**。

---

## 日常怎么用

- **空闲态（`136×32`）**：左哈基米紫猫（静置 3 分钟自动闭眼飘 `z` 打盹）+ 右星云紫点与 `5h` 剩余额度（≤20% 变柔红）；开启「贴顶隐身」后自动缩为 5px 贴顶静谧条（0% GPU）。
- **唤出 / 避让**：鼠标滑到屏幕正上方顶边（`y≤2`）零延迟唤出，或按 `Alt+Shift+I`（若冲突自动回退 `Alt+Shift+G`）；鼠标靠近悬浮胶囊时自动躲回顶边不挡视线。
- **左键点击胶囊**：展开单平台大卡（`328×148`），查看完整 **5h / 7d 剩余额度与重置倒计时**；点顶行标题一键切回 Antigravity 窗口，点右上角同步时间可手动刷新额度。
- **右键点击胶囊或大卡**：原位切入极简 4 行设置面板（外观形态 / 显示方式 / 消息提醒 / 开机自启与实时进度开关）。

---

## 工作原理与隐私安全（为什么不用管理员权限、不会泄露账号）

灵动岛通过**两条完全独立、100% 本地只读**的通道接入 Antigravity，所有文件都落在当前用户的 `%LOCALAPPDATA%\AntigravityIslandJoule\` 与 `~/.gemini/config/` 下，**不需要管理员权限**：

### 1. 实时任务进度通道（自动挂载的只读事件 Hook）
- **它是干嘛的**：Antigravity 官方支持在 `~/.gemini/config/hooks.json` 里挂接事件回调。启用「实时进度」后，每当模型开始思考（`PreInvocation`）、工具调用完成（`PostToolUse`）或任务结束（`Stop`），Antigravity 会把当前模型名、步数和结束原因发给我们的轻量脚本 `agy-hook.js`。
- **绝对安全零阻塞**：绝不拦截 `PreToolUse` 权限审批，只把一行精简事件追加到 `%LOCALAPPDATA%\AntigravityIslandJoule\agy-events.jsonl` 后立刻返回 `{}` 放行。
- **无损读写**：只增删改 `hooks.json` 里独立的 `"antigravity-island-joule"` 命名空间，写入前自动备份 `.bak` 并原子替换，随时可在设置面板一键关闭并彻底清理。

### 2. 本地 5h / 7d 额度检测通道（官方 `agy` CLI 低频只读查询）
- **它是干嘛的**：在后台静默调用 Antigravity 官方命令行：
  ```text
  agy -p "/usage" --output-format json
  ```
  自动优先寻找 `%LOCALAPPDATA%\agy\bin\agy.exe`，找不到再走系统 `PATH`。解析返回的 JSON 里 `Gemini Models` 组的 `5h` 与 `weekly (7d)` 桶的剩余比例与重置时间，缓存到 `%LOCALAPPDATA%\AntigravityIslandJoule\agy-quota-cache.json`。
- **安全门控 & 防打扰频率**：
  - 仅在检测到 `Antigravity` 桌面端进程正在运行时才会查询，没开软件绝不乱调 CLI；
  - 启动缓存超过 5 分钟查一次；平时每 12 分钟查一次；每轮任务结束 5 秒后查一次（两次成功间隔 ≥150 秒）；手动点击右上角同步时间可即时刷新（30 秒冷却）。
- **零凭据接触**：不读浏览器 Cookie、不读本地密钥库、不发任何第三方网络请求。

---

## 常见问题排查

- **Q：胶囊右边一直显示 `—`，大卡显示「未同步」？**
  1. 确认 Antigravity 桌面端正在运行；
  2. 在终端执行 `agy -p "/usage" --output-format json`，确认能正常输出 JSON（如果报错或未登录，先登录 `agy` 命令行，再点击大卡右上角「未同步」即可立即刷新）。
- **Q：额度有显示，但干活时哈基米不动？**
  - 右键灵动岛打开设置面板，确认「实时进度」开关已点亮（若未点亮点击一键开启即可，无需重启电脑；如正在运行的对话已开启，下一轮对话起即生效）。
- **Q：想换自己的提示音？**
  - 将 `.wav` / `.mp3` / `.ogg` 放入 `%LOCALAPPDATA%\AntigravityIslandJoule\sounds\`，命名为 `done.wav`（完成）或 `error.wav`（异常），热插拔免重启自动生效。

---

## 开发者测试与打包

```powershell
# 运行 Node 原生单元测试
npm test
```

推送 `v*` 标签后，`.github/workflows/release-win.yml` 会自动运行测试并在 Windows Runner 上打包输出 Portable 与 Setup `.exe` 发布到 GitHub Releases。

## License

MIT © Joule

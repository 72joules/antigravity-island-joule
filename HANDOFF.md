# Antigravity Island Joule 项目交接

> 本文件遵循全机多 Agent 交接规范（`D:\02_AI\skills\handoff\SKILL.md`）。开工前先读，改文件前先在「进行中」认领，收工前更新现状、下一步与日志。

## 1. 项目定位与架构原则
- **定位**：基于 `D:\01_Active\apple-dynamic-island` v0.7.1 彻底解耦而来的「纯 Antigravity 专用桌面灵动岛（友享 & 未来开源版）」，面向普通 Windows Antigravity 用户开箱即用；底层已抽象出轻量化多 Provider 底座（`src/providers/` + `src/provider-hub.js`），便于后续演进接入 Claude、Codex、Gemini CLI、DeepSeek 等更多 AI。
- **与旧岛完全隔离**：
  - 独立项目目录：`D:\01_Active\antigravity-island-joule\`（严禁修改 `D:\01_Active\apple-dynamic-island\`）；
  - 独立单实例锁与运行态：`app.setName('antigravity-island-joule')` + `%LOCALAPPDATA%\AntigravityIslandJoule\`（`userData` / `settings.json` / `agy-events.jsonl` / `agy-quota-cache.json` / `hooks\` / `sounds\` / `runtime\electron\`）；
  - 独立环境变量前缀：`AIJ_*`；
  - 独立 Hook 命名空间：`"antigravity-island-joule"`，且内置共存保护（检测到 `~/.gemini/config/hooks.json` 存在 `"apple-dynamic-island"` 时不自动写入，保护本机旧岛环境；普通用户电脑首次打开则自动安全挂载）。
- **云盘同步友好**：`D:\01_Active` 会被 Google Drive 同步，本目录坚持零 `node_modules` 纯净源码结构，打包交由 `.github/workflows/release-win.yml` 云端执行。

## 2. 现状
- **当前版本**：**v0.1.0** 首发版开发完成。
- **核心模块**：
  - `src/providers/base.js` & `src/provider-hub.js`：多 AI Provider 统一快照/事件汇聚底座（当前注册 `AntigravityProvider`）。
  - `src/providers/antigravity.js`：纯 Antigravity 适配器（具体模型短名识别、多步工具链连贯踩奶状态机、Antigravity 进程在线探测与安全门控、`agy` 低频 5h/7d 额度缓存与无抽搐刷新、窗口一键置顶）。
  - `src/hooks/agy-hook.js`、`agy-hook.cmd`、`hook-installer.js`：零阻塞只读旁路 Hook、无本机私有路径硬编码（支持系统 `node` 与 `ELECTRON_RUN_AS_NODE=1` 双轨兜底）、稳定目录同步部署与原子无损合并 `hooks.json`。
  - `src/main.js`、`src/preload.js`、`src/settings.js`：独立单实例锁、480×300 物理像素对齐画布、20ms 全局光标避让传感器、快捷键自动避让（`Alt+Shift+I` → `Alt+Shift+G`）、开机自启管理、热插拔自定义音效、`--demo` 全套动画演练。
  - `src/renderer/index.html`：纯黑 OLED 180Hz 弹簧壳体 + 哈基米 6 套原生整数像素动画 + 极简单数空闲胶囊（`136×32`，左哈基米 + 右紫点 5h 剩余）+ 运行胶囊（`188×32`）+ 同心通知（`316×52`）+ 单平台展开大卡（`328×148`，未挂 Hook 自动露出一键挂载引导）+ 原位 4 行设置面板（`328×186`）。
  - `assets/island.ico` & `assets/tray.png`：哈基米紫猫原生多尺寸像素级图标（16/20/24 透明锐利托盘层 + 32–256 纯黑苹果圆角层）。
  - `assets/sounds/done.wav` & `error.wav`：48 kHz 立体声通知音效。
  - `install.ps1` / `launch.ps1` / `launch-silent.vbs` / `.github/workflows/release-win.yml`：一键源码部署启动 + GitHub Actions 自动打包 Portable/Setup `.exe`。

## 3. 进行中
- （无）

## 4. 下一步
- 本机实机测试体验（可先跑 `.\launch.ps1 --demo` 离线预览全套动画，或暂停旧岛后单独测真实 Hook 联动）。
- 准备发给朋友或正式开源时：推送 GitHub 仓库并打 `v0.1.0` tag，触发 GitHub Actions 直接生成免安装 `.exe` 给朋友双击即用。
- 长期规划：
  1. 可选空闲双额度宽度切换（`5h` 单数 vs `5h · 7d` 双数）；
  2. 基于 `src/providers/` 接入 Claude、Codex、Gemini CLI、DeepSeek 等更多 AI 适配器与额度监测。

## 5. 日志
- `2026-12-10 03:02 [Antigravity]` 补齐首次开箱启动优化：`install.ps1` 关闭 PowerShell 进度条提速下载并增加 20s 超时快切国内镜像，`launch.ps1` / `launch-silent.vbs` 首次缺运行时自动补装后拉起；重启本机实测实例。
- `2026-12-10 02:58 [Antigravity]` 优化普通用户文案并补全文档：将界面与托盘中的技术术语「Hook 挂载」改为直白的「实时进度 / 一键开启」（悬停说明仅本机只读、无需管理员权限）；重修 `README.md` 补充「直接丢给你的 Antigravity 一句话安装」提示词、Agent 自动安装清单、实时进度 Hook 与 `agy` CLI 额度检测双通道原理与排障说明。
- `2026-12-10 02:55 [Antigravity]` 从 `apple-dynamic-island` v0.7.1 彻底解耦并独立立项 `antigravity-island-joule` v0.1.0：落地多 Provider 底座、纯 Antigravity 适配器、零 Node 依赖安全 Hook 挂载器、哈基米专属多尺寸像素图标、单平台极简胶囊（136×32）/大卡（328×148）/设置面板（328×186）与双轨分发配置；全量单元测试通过，隐私与隔离检查通过，完成本地 git 初始化与首次提交。

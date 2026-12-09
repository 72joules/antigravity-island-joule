# Antigravity Island Joule

Windows 11 平台 **180Hz 纯黑 OLED 桌面灵动岛 HUD**，专为 **Google Antigravity** 打造，内置原创像素桌宠 **哈基米（6 套猫科像素动画）**、零阻塞实时任务进展监控与低频安全 5h/7d 额度显示。

> 底层已按多 AI Provider 适配器架构解耦（`src/providers/`），当前版本为纯 Antigravity 开箱即用首发版，未来将逐步扩展支持 Claude、Codex、Gemini CLI、DeepSeek 等更多 AI 工具。

---

## 核心特性

- **180Hz OLED 苹果级灵动岛壳体**：物理像素对齐 + 内裁 1px 锐利微光边，125%/150% 高分屏零发糊；支持 **悬浮胶囊 / 贴顶刘海** 与 **贴顶隐身 / 常驻显示**。
- **低打扰交互**：空闲缩为 5px 贴顶星云紫静谧条（0% GPU 占用）；20ms 全局光标避让，鼠标靠近胶囊自动让道、离开 80ms 跟手回弹、顶到屏幕正上方 `y≤2` 零延迟解锁唤出。
- **哈基米紫猫 6 套原生整数像素动画**：
  - 空闲待机眨眼摆尾 + 静置 3 分钟闭眼飘 `z` 打盹；
  - 思考转耳张望 / 多步工具踩奶 / ≥2 并发追逐极光双星；
  - 任务完成 `^ ^` 浮红心庆祝 / 执行异常飞机耳炸毛。
- **Antigravity 实时进展 & 5h/7d 额度监控**：
  - 只读旁路 Hook（仅监听 `SessionStart` / `PreInvocation` / `PostToolUse` / `PostInvocation` / `Stop`，绝不拦截 `PreToolUse`），精准识别 `Neon` / `Hydrogen` / `Carbon` / `Argon` 等具体模型与工具步数；
  - 进程安全门控 + 低频防抖 `agy -p "/usage" --output-format json` 同步 5h / 7d 剩余额度与重置倒计时，剩余 ≤20% 柔红微胶囊预警。
- **开箱即用 & 安全无损 Hook 挂载**：
  - 只在 `~/.gemini/config/hooks.json` 中读写独立的 `"antigravity-island-joule"` 命名空间，完整保留其他已有配置并原子写回；
  - 支持在原位设置面板一键切换开机自启、Hook 挂载、提醒与提示音。

---

## 快速上手（Windows）

### 方式一：直接运行 Release 便携版 / 安装版（推荐给普通用户）

1. 前往 GitHub Releases 下载 `Antigravity-Island-Joule-*-win-x64-portable.exe` 或 `*-setup.exe`；
2. 双击启动，首次运行会自动安全挂载 Antigravity 实时进度 Hook（随时可在设置面板或托盘右键卸载）；
3. 顶部正中即出现哈基米灵动岛：
   - **左键点击胶囊**：展开 5h / 7d 完整额度大卡（点击卡片顶行可一键切回 Antigravity 窗口，点击右上角同步时间可手动刷新额度）；
   - **右键点击胶囊或大卡**：原位切入极简设置面板；
   - **鼠标滑到屏幕正顶边** 或按 `Alt+Shift+I`（冲突时自动回退 `Alt+Shift+G`）：随时唤出/收起。

### 方式二：源码直接运行（零 `node_modules`）

```powershell
# 1. 自动准备隔离的 Electron 运行时到 %LOCALAPPDATA%\AntigravityIslandJoule\runtime\electron\ 并启动
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1

# 2. 日常启动（或直接双击 launch-silent.vbs 无黑框启动）
powershell -NoProfile -ExecutionPolicy Bypass -File .\launch.ps1

# 3. 离线演示全套哈基米动画（思考 -> 踩奶 -> 双并发 -> 完成庆祝）
powershell -NoProfile -ExecutionPolicy Bypass -File .\launch.ps1 --demo
```

---

## 自定义通知音效（热插拔免重启）

将你喜欢的 `.wav` / `.mp3` / `.ogg` 文件放入：
`%LOCALAPPDATA%\AntigravityIslandJoule\sounds\`

- `done.wav`：任务完成提示音
- `error.wav`：异常或达输出上限提示音

---

## 本地测试与发版

```powershell
# 运行原生单元测试
npm test
```

推送 `v*` 标签后，内置的 `.github/workflows/release-win.yml` 会自动在 Windows Runner 上运行测试并打包发布 Portable 与 Setup `.exe`。

## License

MIT © Joule

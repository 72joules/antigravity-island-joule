<p align="right"><a href="./README.md">简体中文</a> · <b>English</b></p>

<p align="center">
  <img src="./docs/assets/hero.png" alt="Antigravity Island Joule" width="100%">
</p>

<p align="center">
  <b>A Dynamic Island for Google Antigravity on Windows.</b><br>
  A pure-black OLED capsule at the top of your screen, with a pixel cat watching your agent and your quota.
</p>

<p align="center">
  <img alt="Windows 11" src="https://img.shields.io/badge/Windows-11-000000?style=flat-square&logo=windows11&logoColor=white">
  <img alt="Electron 44+" src="https://img.shields.io/badge/Electron-44%2B-000000?style=flat-square&logo=electron&logoColor=9FEAF9">
  <a href="./LICENSE"><img alt="MIT" src="https://img.shields.io/badge/License-MIT-000000?style=flat-square"></a>
  <a href="https://github.com/72joules/antigravity-island-joule/releases/latest"><img alt="Latest Release" src="https://img.shields.io/github/v/release/72joules/antigravity-island-joule?style=flat-square&label=Release&color=9B85E0&labelColor=000000"></a>
</p>

<p align="center">
  <a href="#-get-started">Get started</a> ·
  <a href="https://github.com/72joules/antigravity-island-joule/releases/latest">Download .exe</a> ·
  <a href="#states-at-a-glance">States</a> ·
  <a href="#how-it-works--privacy">How it works</a>
</p>

<p align="center">
  <img src="./docs/assets/demo.webp" alt="Interaction demo: reveal → quota card → settings → switch to notch → thinking / kneading / chasing → cursor dodge → done" width="100%">
</p>

<p align="center"><sub>Every frame above is rendered by the real <code>src/renderer/index.html</code>, frame by frame (<code>docs/assets/src/record-demo.mjs</code>). No post-production.</sub></p>

---

## What it is

When an agent runs a long task in the background, you usually have to switch windows to see whether it is thinking, calling tools, or already done. Checking how much quota is left takes another manual step.

**Antigravity Island Joule** puts that information into one black capsule at the top of your screen. When nothing is happening, it shrinks to a 5px line at the top edge. When your agent starts working, the capsule slides out, and Hakimi, the purple pixel cat on the left, changes pose with each task phase. When the task finishes, a completion card pops up with a short chime.

> The app UI is currently in Simplified Chinese.

## Highlights

### Pure-black OLED shell with 180Hz spring motion

- The shell is filled with `#000000` and has a hairline inner edge. On an OLED panel, the capsule blends into the screen bezel.
- Every size change is solved frame by frame with a critically damped spring and runs at your display's refresh rate, including the full 180fps on a 180Hz panel. Once motion settles, coordinates snap to whole physical pixels, so text and the pixel cat stay sharp at 125% and 150% scaling.
- The window turns off Windows 11 DWM frames, rounded corners and backdrop materials, so no grey border appears around it.
- With *auto-hide* on, the capsule docks as a `94×5` line at the top edge. When it is idle and still, the render loop sleeps and stops drawing frames.
- The main process checks the cursor every 20ms. Pushing the cursor to the top edge reveals the island immediately. When the cursor gets near the floating capsule, it moves back to the edge so it never covers what you are looking at.

### Hakimi: a pixel pet with 6 states

<p align="center">
  <img src="./docs/assets/hakimi-states-en.svg" alt="Hakimi: 6 animated pixel states" width="100%">
</p>

Hakimi is a native 15×10-grid pixel cat. Every move is a whole-cell offset switched with `steps()`, so the cat stays sharp at any size and never smears between frames.

| State | When | What it does |
| --- | --- | --- |
| Nap | Idle for 3 min | Loafs with eyes closed, `z`s float up |
| Thinking | Model starts reasoning | Ears twitch in turn, glances sideways, slow tail sway |
| Kneading | Multi-step tool chain | Front paws knead in turn, body bobs |
| Chasing | 2+ concurrent sessions | Pounces after two aurora pixel stars |
| Celebrate | Task done | `^ ^` eyes, little hop, pixel heart |
| Alert | Error / output limit hit | Airplane ears, `> <` eyes, puffed tail |

### Easy setup with Antigravity

- **Live task progress**: a read-only side hook registered through Antigravity's official `hooks.json`. It records only three events: model invocation, tool use completed, and stop. It **never intercepts permission prompts** and **needs no admin rights**. You can switch it on or off in Settings, and turning it off removes it cleanly.
- **5h / 7d quota left**: a low-frequency call to the official `agy` CLI (`agy -p "/usage" --output-format json`) reads the remaining percentage and reset time. At ≤20% the number and bar turn soft red. It only queries while Antigravity is running, never reads cookies or keychains, and makes no third-party network calls.

### Built for more AI tools

The data layer is split into adapters under `src/providers/`, and `provider-hub.js` merges their snapshots and events. This first release supports Antigravity only, and more AI tools are planned (see the [Roadmap](#roadmap)).

## States at a glance

<p align="center">
  <img src="./docs/assets/island-states-en.png" alt="Docked → idle → active → toast → monitor card → settings" width="100%">
</p>

| Shape | Size | How to get there |
| --- | --- | --- |
| Docked | `94×5` | Auto-hides when idle (can be set to stay visible) |
| Idle pill | `136×32` | Push the cursor to the top edge, or `Alt+Shift+I` |
| Active pill | `188×32` | Slides out when your agent starts working |
| Toast | `316×52` | Pops up on task done / error |
| Monitor card | `328×148` | Left-click the capsule |
| Settings | `328×186` | Right-click the capsule or the card |

> Images are rendered by `docs/assets/src/build.mjs` straight from the real styles and DOM in `src/renderer/index.html`.

## 🚀 Get started

### Option 1: Let your Antigravity install it (recommended)

You are already running Antigravity, so you don't need to set anything up yourself. Paste this to it:

> Please fetch and read the `README.md` of `https://github.com/72joules/antigravity-island-joule`, set up the environment and launch the desktop island for me, and check whether my `agy` CLI quota query and live progress (Hook) are both ready.

The agent follows the install checklist in [`README.md`](./README.md#-两种上手方式) and tells you how to use the island when it's done. An English copy of the checklist is below.

### Option 2: Download the `.exe`

Get one of these from [GitHub Releases](https://github.com/72joules/antigravity-island-joule/releases/latest):

- `Antigravity-Island-Joule-*-win-x64-portable.exe`: portable, no install needed;
- `Antigravity-Island-Joule-*-win-x64-setup.exe`: installer with a Start menu shortcut.

Neither one needs Node.js or a terminal.

<details>
<summary><b>Install checklist for Antigravity agents (5 steps)</b></summary>

<br>

If you are an AI agent installing this project for a user, follow these 5 steps. Everything stays in the current user's directories, and **no admin rights are required**:

1. **Install to a fixed, persistent directory (not a `scratch` temp folder)**:
   - Clone or extract the repo to `%LOCALAPPDATA%\AntigravityIslandJoule\app` (or another fixed directory the user picks).
2. **Install the isolated Electron runtime (no global deps, project folder stays clean)**:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -NoLaunch
   ```
   *(Extracts Electron 44+ to `%LOCALAPPDATA%\AntigravityIslandJoule\runtime\electron\` and upgrades any runtime older than v44.)*
3. **Launch the island onto the user's desktop (detached from the agent's non-interactive session)**:
   ```powershell
   powershell -NoProfile -ExecutionPolicy Bypass -File .\launch.ps1 -Detached
   ```
   - `-Detached` launches the window through a one-shot interactive scheduled task that needs no admin rights and is removed right after it runs, so the island stays on the desktop after the command exits.
   - On first launch the app safely adds its own `"antigravity-island-joule"` entry to `~/.gemini/config/hooks.json` and keeps the user's existing config, so nobody has to edit the JSON by hand.
4. **Quietly check the local `agy` CLI quota endpoint (read-only)**:
   ```powershell
   agy -p "/usage" --output-format json
   ```
   - **If it is installed and returns JSON**: go straight to step 5.
   - **If `agy` is missing (or not logged in)**: **don't stop the launch**. The island and Hakimi's live progress animations still work fully. Note the status and mention it gently in step 5.
5. **When done, tell the user how to use it in a few short lines (not just "done")**:
   - **Basics**: push the cursor to the very top edge of the screen (or press `Alt+Shift+I`) to reveal the island. Left-click the capsule to open the 5h/7d quota card; click the card's top row to jump back to Antigravity, or the time at the top right to refresh the quota. Right-click the capsule or card to open settings, where you can switch notch / floating capsule, auto-hide / always visible, and turn on *launch at login*.
   - **If step 4 found no `agy` CLI**: explain that live animations and task alerts already work, but 5h/7d quota can't sync yet. Recommend installing and logging in to the `agy` CLI, which adds 5h/7d quota, reset countdowns and the ≤20% soft-red warning. Then ask: "Would you like me to install and set up the `agy` CLI for you now?" If the user agrees, see `https://antigravity.google/docs/getting-started.md` and `https://antigravity.google/docs/cli/reference.md` to install it and guide them through login.

</details>

### Offline demo

You can preview every animation without connecting Antigravity:

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File .\launch.ps1 --demo
```

It plays thinking → kneading → two sessions chasing stars → done heart with chime.

## Everyday use

- **Reveal**: push the cursor to the top edge (`y ≤ 2`), or press `Alt+Shift+I` (falls back to `Alt+Shift+G` if taken).
- **Idle pill**: Hakimi on the left, a purple dot and the `5h` quota left on the right.
- **Left-click**: opens the card with 5h / 7d quota left and reset countdowns. Click the top row to jump back to Antigravity, or the sync time at the top right to refresh.
- **Right-click**: switches in place to a 4-row settings panel: shape (notch / floating), display (auto-hide / always on), alerts (done card / sound), plus launch at login and live progress.
- **Custom sounds**: drop `.wav` / `.mp3` / `.ogg` files named `done.*` or `error.*` into `%LOCALAPPDATA%\AntigravityIslandJoule\sounds\`. They take effect without a restart.

## How it works & privacy

The island connects to Antigravity through two **independent, local, read-only** channels. All files live under the current user's `%LOCALAPPDATA%\AntigravityIslandJoule\` and `~/.gemini/config/`, and **no admin rights are needed**.

<details>
<summary><b>1. Live progress: a read-only event hook</b></summary>

<br>

- **What it does**: Antigravity supports event callbacks in `~/.gemini/config/hooks.json`. With *live progress* on, Antigravity sends the model name, step count and stop reason to the small `agy-hook.js` script at three points: when the model starts (`PreInvocation`), when a tool finishes (`PostToolUse`) and when the task stops (`Stop`).
- **Non-blocking**: it never intercepts `PreToolUse` permission prompts. The script appends one compact line to `%LOCALAPPDATA%\AntigravityIslandJoule\agy-events.jsonl` and returns `{}` right away.
- **Leaves your config intact**: it only adds or removes its own `"antigravity-island-joule"` entry in `hooks.json`. Each write backs up a `.bak` first and replaces the file atomically. You can turn it off and clean it up from the settings panel.

</details>

<details>
<summary><b>2. 5h / 7d quota: low-frequency, read-only <code>agy</code> CLI calls</b></summary>

<br>

- **What it does**: runs this silently in the background:
  ```text
  agy -p "/usage" --output-format json
  ```
  It looks for `%LOCALAPPDATA%\agy\bin\agy.exe` first, then `PATH`. It parses the remaining percentage and reset time of the `5h` and `weekly (7d)` buckets in the `Gemini Models` group, and caches them to `%LOCALAPPDATA%\AntigravityIslandJoule\agy-quota-cache.json`.
- **How often**:
  - Only while the Antigravity desktop app is running.
  - At startup if the cache is older than 5 minutes, every 12 minutes after that, and 5 seconds after each task ends (at least 150 seconds between successful queries).
  - A manual click on the card refreshes it right away (30-second cooldown).
- **No credentials touched**: no browser cookies, no local keychain, no third-party network calls.

</details>

## FAQ

<details>
<summary>The capsule shows <code>—</code> and the card says 「未同步」 (not synced)?</summary>

1. Make sure the Antigravity desktop app is running.
2. Run `agy -p "/usage" --output-format json` in a terminal and check that it prints JSON. If it errors or you're not logged in, log in to the `agy` CLI first, then click 「未同步」 at the top right of the card to refresh.

</details>

<details>
<summary>Quota shows up, but Hakimi doesn't move while the agent works?</summary>

Right-click the island to open settings and check that 「实时进度」 (live progress) is on. If it isn't, click it to turn it on. No reboot needed; it takes effect from the next turn in a running conversation.

</details>

## Roadmap

- [x] Antigravity first release: live progress + 5h / 7d quota + Hakimi's 6 states
- [x] GitHub Actions builds portable / setup `.exe`
- [ ] Optional dual quota on the idle pill (`5h` alone or `5h · 7d`)
- [ ] More AI tools via `src/providers/`: Claude, Codex, Gemini CLI, DeepSeek and more

## Development

```powershell
# Native Node test runner
npm test

# Regenerate README images and the demo animation (zero deps, needs a local Chrome or Edge)
node docs/assets/src/build.mjs
node docs/assets/src/record-demo.mjs
```

Pushing a `v*` tag runs `.github/workflows/release-win.yml`: it runs the tests, then builds the portable and setup `.exe` on a Windows runner and publishes them to GitHub Releases.

## License

[MIT](./LICENSE) © Joule

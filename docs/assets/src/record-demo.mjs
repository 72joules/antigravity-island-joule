// 宣传视频录制器（零 npm 依赖）：
// 在无头 Chrome 里加载「原封不动」的 src/renderer/index.html，用假的 islandBridge 推送真实结构的快照 / 事件 / 命令，
// 再派发真实的鼠标事件；页面时钟（rAF / 定时器 / CSS 动画）被接管为逐帧推进，所以每一帧都是真实渲染层的确定性输出。
// 主进程的 20ms 光标传感逻辑（唤出 / 近岛避让 / 回弹）按 src/main.js 同等规则在这里复刻。
//
// 用法：node docs/assets/src/record-demo.mjs
//   默认产出 docs/assets/demo.webp（960×540 动画 WebP，零依赖，README 内嵌用）
//   可选 --ffmpeg <ffmpeg.exe>：改为 1280×720 并额外产出 demo.mp4 / demo.gif
//   调试 --stills 1500,5200 --stills-dir <目录>：只抽取指定毫秒的静帧

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../..');
const OUT = path.resolve(HERE, '..');
const arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const FPS = Number(arg('--fps', 60));
const FFMPEG = arg('--ffmpeg', process.env.FFMPEG_PATH || 'ffmpeg');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'aij-demo-'));
const FRAMES = path.join(TMP, 'frames');
fs.mkdirSync(FRAMES);

const FONT = `"Segoe UI Variable Display", "Segoe UI Variable", "SF Pro Display", -apple-system, "PingFang SC", "Microsoft YaHei UI", sans-serif`;
const MONO = `"JetBrains Mono", "SF Mono", "Cascadia Mono", Consolas, monospace`;

// ---------- 1. 舞台页：真实 index.html + 时钟接管 + 假桥 ----------
const SHIM = `<script>
(() => {
  let now = 0, seq = 1, rafs = [];
  const timers = new Map();
  const BASE = Date.parse('2026-12-10T02:00:00Z');
  Date.now = () => BASE + now;
  performance.now = () => now;
  window.setTimeout = (fn, ms = 0, ...a) => { const i = seq++; timers.set(i, { t: now + Math.max(0, +ms || 0), fn, a }); return i; };
  window.setInterval = (fn, ms = 0, ...a) => { const i = seq++; timers.set(i, { t: now + Math.max(1, +ms || 1), fn, a, iv: Math.max(1, +ms || 1) }); return i; };
  window.clearTimeout = window.clearInterval = (i) => timers.delete(i);
  window.requestAnimationFrame = (cb) => { const i = seq++; rafs.push({ i, cb }); return i; };
  window.cancelAnimationFrame = (i) => { rafs = rafs.filter((r) => r.i !== i); };
  function syncAnims() {
    for (const a of document.getAnimations()) {
      if (a.__s === undefined) { a.__s = now; a.pause(); }
      a.currentTime = Math.max(0, now - a.__s);
    }
  }
  window.__clock = {
    base: BASE,
    get now() { return now; },
    advanceTo(t) {
      for (;;) {
        let hit = null;
        for (const [i, x] of timers) if (x.t <= t && (!hit || x.t < hit[1].t)) hit = [i, x];
        if (!hit) break;
        now = hit[1].t;
        if (hit[1].iv) hit[1].t += hit[1].iv; else timers.delete(hit[0]);
        try { hit[1].fn(...hit[1].a); } catch (e) { console.error(e); }
      }
      now = t;
      const list = rafs; rafs = [];
      for (const r of list) { try { r.cb(now); } catch (e) { console.error(e); } }
      syncAnims();
    },
  };
  const B = window.__bridge = { ui: {} };
  window.islandBridge = {
    setInteractive() {}, reportUiState(s) { B.ui = s; }, updateSettings() {}, quit() {},
    focusAntigravityWindow: async () => ({ focused: false }),
    refreshQuota: async () => ({ accepted: true }),
    toggleHook: async (e) => ({ status: { installed: e, healthy: e } }),
    getCustomSound: async () => null,
    getMeta: async () => ({ shortcut: 'Alt+Shift+I' }),
    onSnapshot(cb) { B.snap = cb; }, onSettings(cb) { B.settings = cb; },
    onEvent(cb) { B.event = cb; }, onCommand(cb) { B.cmd = cb; },
  };
})();
</script>`;

const SRC_HTML = fs.readFileSync(path.join(ROOT, 'src/renderer/index.html'), 'utf8');
const STAGE = SRC_HTML.replace('<head>', `<head>${SHIM}`);

// ---------- 2. 合成页：桌面背景 + 岛窗口 iframe + 光标 + 字幕 ----------
// 取景收紧：544×306 CSS 像素的「屏幕顶部」，输出宽度固定，岛在画面里约放大 1.2～1.3 倍（仍是真实矢量渲染，不糊）
const W = 544, H = 306;
const WIN_X = (W - 480) / 2;     // 岛窗口（480×300）贴屏幕顶部居中
const CX = W / 2;                // 屏幕水平中心（main.js 的 centerX）

const COMPOSE = `<!DOCTYPE html><html><head><meta charset="UTF-8"><style>
html, body { margin: 0; width: ${W}px; height: ${H}px; overflow: hidden; background: #000; }
/* 桌面壁纸：中等亮度的柔和紫蓝渐变，给纯黑壳体足够反差 */
.bg { position: absolute; inset: 0;
  background:
    radial-gradient(48% 60% at 18% 22%, rgba(236,170,255,0.55), rgba(236,170,255,0) 70%),
    radial-gradient(55% 70% at 86% 30%, rgba(120,170,255,0.55), rgba(120,170,255,0) 70%),
    radial-gradient(70% 60% at 50% 110%, rgba(255,186,150,0.35), rgba(255,186,150,0) 70%),
    linear-gradient(160deg, #6f63b8 0%, #8a74c9 35%, #6b86d6 68%, #4f5aa8 100%); }
.bg::after { content: ""; position: absolute; inset: 0;
  background: radial-gradient(120% 90% at 50% 0%, rgba(0,0,0,0) 40%, rgba(10,8,30,0.35) 100%); }
/* 虚化的工作窗口轮廓（抽象色块，不含任何真实界面） */
.win { position: absolute; left: 58px; right: 58px; top: 150px; height: 220px; border-radius: 10px;
  background: rgba(22,22,32,0.62); backdrop-filter: blur(14px);
  box-shadow: 0 18px 50px rgba(20,10,60,0.35), inset 0 0 0 0.5px rgba(255,255,255,0.12); overflow: hidden; }
.win .bar { height: 22px; background: rgba(255,255,255,0.05); display: flex; align-items: center; gap: 5px; padding: 0 9px; }
.win .bar i { width: 6px; height: 6px; border-radius: 50%; background: rgba(255,255,255,0.22); display: block; }
.win .side { position: absolute; left: 0; top: 22px; bottom: 0; width: 84px; background: rgba(255,255,255,0.03); }
.win .ln { position: absolute; height: 4px; border-radius: 2px; }
/* 屏幕顶部物理边框：刘海与贴顶细条从这里「长」出来 */
.bezel { position: absolute; left: 0; right: 0; top: 0; height: 2px; background: #000; }
iframe { position: absolute; left: ${WIN_X}px; top: 0; width: 480px; height: 300px; border: 0; background: transparent; }
.cap { position: absolute; left: 50%; bottom: 16px; transform: translateX(-50%); text-align: center; font-family: ${FONT};
  padding: 7px 14px 8px; border-radius: 12px; white-space: nowrap; z-index: 5;
  background: rgba(12,10,20,0.58); backdrop-filter: blur(12px); box-shadow: inset 0 0 0 0.5px rgba(255,255,255,0.14); }
.cap .en { color: #fff; font-size: 13px; font-weight: 600; letter-spacing: -0.01em; }
.cap .zh { margin-top: 3px; color: rgba(255,255,255,0.62); font-size: 10.5px; }
.cap .idx { display: inline-block; margin-right: 8px; font: 500 10px ${MONO}; color: #c4b5fd; vertical-align: 1px; }
.cursor { position: absolute; left: 0; top: 0; width: 14px; height: 21px; pointer-events: none; filter: drop-shadow(0 1px 2px rgba(0,0,0,0.6)); }
.ring { position: absolute; width: 26px; height: 26px; margin: -13px 0 0 -13px; border-radius: 50%;
  border: 1.5px solid rgba(196,181,253,0.9); opacity: 0; pointer-events: none; }
.end { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center;
  font-family: ${FONT}; opacity: 0; z-index: 6; background: radial-gradient(70% 60% at 50% 45%, rgba(0,0,0,0.72), rgba(0,0,0,0.94)); }
.end .t { color: #fff; font-size: 32px; font-weight: 650; letter-spacing: -0.035em; }
.end .t span { color: #c4b5fd; }
.end .s { margin-top: 10px; color: rgba(255,255,255,0.56); font-size: 13px; }
.end .u { margin-top: 18px; font: 500 11px ${MONO}; color: rgba(196,181,253,0.85); padding: 6px 12px; border-radius: 999px;
  background: rgba(155,133,224,0.10); box-shadow: inset 0 0 0 1px rgba(155,133,224,0.22); }
</style></head><body>
<div class="bg"></div>
<div class="win"><div class="bar"><i></i><i></i><i></i></div><div class="side"></div>
  <div class="ln" style="left:100px;top:38px;width:120px;background:rgba(196,181,253,0.45)"></div>
  <div class="ln" style="left:100px;top:50px;width:210px;background:rgba(255,255,255,0.16)"></div>
  <div class="ln" style="left:112px;top:62px;width:170px;background:rgba(147,197,253,0.35)"></div>
  <div class="ln" style="left:112px;top:74px;width:240px;background:rgba(255,255,255,0.12)"></div>
  <div class="ln" style="left:100px;top:86px;width:90px;background:rgba(255,255,255,0.16)"></div>
  <div class="ln" style="left:14px;top:38px;width:56px;background:rgba(255,255,255,0.12)"></div>
  <div class="ln" style="left:14px;top:50px;width:44px;background:rgba(255,255,255,0.10)"></div>
  <div class="ln" style="left:14px;top:62px;width:50px;background:rgba(255,255,255,0.10)"></div>
</div>
<div class="bezel"></div>
<iframe id="isl" src="stage.html"></iframe>
<div class="cap" id="cap"><div class="en" id="capEn"></div><div class="zh" id="capZh"></div></div>
<div class="ring" id="ring"></div>
<svg class="cursor" id="cur" viewBox="0 0 14 21"><path d="M1 1 L1 17 L5 13.2 L8 20 L10.6 18.9 L7.7 12.3 L13 12.3 Z" fill="#fff" stroke="#000" stroke-width="1.1" stroke-linejoin="round"/></svg>
<div class="end" id="end">
  <div class="t">Antigravity Island <span>Joule</span></div>
  <div class="s">A pixel-sharp Dynamic Island for Google Antigravity on Windows 11</div>
  <div class="u">github.com/72joules/antigravity-island-joule</div>
</div>
</body></html>`;

// ---------- 3. 剧本 ----------
// 光标关键帧：[时间 ms, x, y] 或 [时间, 目标函数名]（运行时从真实 DOM 量坐标）
const SCRIPT = `
const WIN_X = ${WIN_X};
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const isl = document.getElementById('isl');
let W_, D_, B;
const quota = { ok: true, syncedAtMs: 0, syncAgeText: '刚刚', syncing: false,
  fiveHour: { remainingPct: 72, resetText: '2时53分后', level: 'ok' },
  sevenDay: { remainingPct: 41, resetText: '5天14时后', level: 'ok' } };
const snap = (o = {}) => ({ primaryId: 'antigravity', hook: { installed: true, healthy: true, hasOtherIslandHook: false },
  primary: { id: 'antigravity', displayName: 'Antigravity', appRunning: true, active: false, count: 0, model: 'Neon',
    phase: null, startedAtMs: null, toolSteps: 0, quota, ...o } });

const CAPS = [
  [0, 2700, '01', 'A Dynamic Island for Google Antigravity', 'Windows 11 上的 Antigravity 桌面灵动岛'],
  [2900, 3850, '02', 'Idle: tucks into a 5px line', '空闲时收成 5px 贴顶细线'],
  [3900, 4950, '03', 'Push the cursor to the top edge', '鼠标顶到屏幕上沿，立即唤出'],
  [5000, 7150, '04', 'Click: 5h / 7d quota and reset', '左键展开：5h / 7d 剩余额度与重置倒计时'],
  [7200, 9150, '05', 'Right-click: settings, in place', '右键：原位切入 4 行设置面板'],
  [9200, 12300, '06', 'Switch to notch form', '一键切换「刘海」形态，贴住屏幕顶边'],
  [12800, 14950, '07', 'Agent thinking', '思考中：哈基米转耳、侧目'],
  [15000, 17150, '08', 'Running a tool chain', '多步工具链：踩奶'],
  [17200, 18550, '09', 'Two sessions at once', '双对话并发：追星'],
  [18600, 22100, '10', 'Cursor close? It steps aside', '光标靠近，自动避让到顶边'],
  [22200, 26300, '11', 'Done: pixel heart and chime', '任务完成：红心庆祝 + 提示音'],
];
const END_AT = 26600, DURATION = 29500;
const C = ${CX};   // 屏幕水平中心

// 光标路径（合成页坐标）：[时间, x, y, 动作] 或 [时间, 目标选择器, null, 动作]（坐标从真实 DOM 实时量取）
const PATH = [
  [0, C + 185, 205], [3200, C + 185, 205], [3900, C + 2, 0.5], [3960, C + 2, 0.5], [4220, C + 14, 27],
  [5000, C + 14, 27, 'click'],
  [5700, C + 14, 27], [6900, C + 52, 96], [7200, C + 52, 96, 'context'],
  [8000, C + 52, 96], [9000, '[data-set-form="notch"]'], [9300, '[data-set-form="notch"]', null, 'clickSel:[data-set-form="notch"]'],
  [10300, '[data-set-form="notch"]'], [11000, '#btnSettingsDone'], [11400, '#btnSettingsDone', null, 'clickSel:#btnSettingsDone'],
  [11900, '#btnSettingsDone'], [12300, C + 185, 205], [12400, C + 185, 205, 'escape'],
  [18500, C + 185, 205], [19100, C + 30, 50], [20300, C + 30, 50], [20900, C + 185, 210],
  [DURATION, C + 185, 210],
];

const T0 = 12800;   // Agent 开始工作的时刻
const ACTIONS = [
  [T0, () => { B.event({ type: 'agent-started' }); B.snap(snap({ active: true, count: 1, phase: 'thinking', startedAtMs: W_.__clock.base + T0 })); }],
  [15000, () => B.snap(snap({ active: true, count: 1, phase: 'working', toolSteps: 3, startedAtMs: W_.__clock.base + T0 }))],
  [17200, () => B.snap(snap({ active: true, count: 2, phase: 'working', toolSteps: 5, startedAtMs: W_.__clock.base + T0 }))],
  [22200, () => {
    B.event({ type: 'agent-done', ok: true, level: 'ok', model: 'Neon', outcome: '任务完成', title: 'Neon 任务完成', subtitle: '5 步工具 · 用时 9.4 秒' });
    B.snap(snap({ active: false, count: 0, toolSteps: 0, lastFinishedAtMs: W_.__clock.base + 22200 }));
  }],
];

// 移动途中实时量取目标坐标；到达关键帧时刻后锁定，避免面板切走后光标跟着隐藏元素漂移
const targetCache = {};
function targetXY(sel, key, lockAt, t) {
  if (targetCache[key]) return targetCache[key];
  const r = D_.querySelector(sel).getBoundingClientRect();
  const xy = [WIN_X + r.left + r.width * 0.5, r.top + r.height * 0.55];
  if (t >= lockAt) targetCache[key] = xy;
  return xy;
}
function cursorAt(t) {
  let a = PATH[0], b = PATH[PATH.length - 1], ia = 0, ib = PATH.length - 1;
  for (let i = 0; i < PATH.length - 1; i++) if (t >= PATH[i][0] && t <= PATH[i + 1][0]) { a = PATH[i]; b = PATH[i + 1]; ia = i; ib = i + 1; break; }
  const pa = typeof a[1] === 'string' ? targetXY(a[1], ia, a[0], t) : [a[1], a[2]];
  const pb = typeof b[1] === 'string' ? targetXY(b[1], ib, b[0], t) : [b[1], b[2]];
  const k = b[0] === a[0] ? 1 : ease(Math.min(1, Math.max(0, (t - a[0]) / (b[0] - a[0]))));
  return [pa[0] + (pb[0] - pa[0]) * k, pa[1] + (pb[1] - pa[1]) * k];
}

// 复刻 src/main.js 的 20ms 光标传感器
const ui = { docked: false, dodgedLock: false, manualSummoned: false, mode: 'compact', agentActive: false, autoHide: true };
let leftTopZoneSince = 0, lastSensor = 0;
function sensor(t, cx, cy) {
  Object.assign(ui, B.ui);
  if (window.__debug && t % 500 === 0) console.log('t=' + t, JSON.stringify(ui), cx.toFixed(1), cy.toFixed(1));
  const dx = Math.abs(cx - C), dy = cy;
  const atTop = dy >= -2 && dy <= 2 && dx <= 92;
  const isCard = ui.mode === 'monitor' || ui.mode === 'settings';
  const eligible = !ui.docked && !ui.manualSummoned && !isCard && ui.mode !== 'toast' &&
    ((ui.mode === 'active' && ui.agentActive) || (!ui.autoHide && ui.mode === 'compact'));
  if (eligible) {
    if (atTop) { ui.dodgedLock = false; ui.manualSummoned = true; B.cmd({ type: 'reveal-deliberate' }); return; }
    if (dy >= 4 && dy <= 70 && dx <= 122) { ui.docked = true; ui.dodgedLock = true; B.ui = { ...B.ui, docked: true, dodgedLock: true }; B.cmd({ type: 'proximity-dodge' }); }
    return;
  }
  if (ui.docked && ui.dodgedLock && (ui.agentActive || !ui.autoHide)) {
    if (atTop) { B.cmd({ type: 'reveal-deliberate' }); return; }
    if (dy > 76 || dx > 142) {
      if (!leftTopZoneSince) leftTopZoneSince = t;
      else if (t - leftTopZoneSince >= 80) { leftTopZoneSince = 0; B.cmd({ type: 're-float-auto' }); }
    } else leftTopZoneSince = 0;
    return;
  }
  if (ui.docked && atTop) B.cmd({ type: 'reveal-from-edge' });
}

let inside = false;
function mouse(type, cx, cy, extra = {}) {
  const x = cx - WIN_X, y = cy;
  const el = D_.elementFromPoint(Math.max(0, x), Math.max(0, y)) || D_.body;
  el.dispatchEvent(new W_.MouseEvent(type, { bubbles: true, cancelable: true, clientX: x, clientY: y, button: extra.button || 0, view: W_ }));
}

const doneActions = new Set();
let ringT = -1e9, ringXY = [0, 0];
window.__ready = () => new Promise((res) => {
  const go = () => { W_ = isl.contentWindow; D_ = isl.contentDocument; B = W_.__bridge;
    if (!B || !B.snap) return setTimeout(go, 30);
    B.settings({ formMode: 'float', autoHide: true, notifyOnDone: true, soundOnDone: true, launchAtLogin: false });
    B.snap(snap()); res(true); };
  if (isl.contentDocument && isl.contentDocument.readyState === 'complete') go(); else isl.onload = go;
});

window.__frame = async (t) => {
  // 1) 剧本动作
  ACTIONS.forEach((a, i) => { if (t >= a[0] && !doneActions.has('a' + i)) { doneActions.add('a' + i); a[1](); } });
  // 2) 光标 + 指针事件
  const [cx, cy] = cursorAt(t);
  const nowInside = cx >= WIN_X && cx <= WIN_X + 480 && cy >= 0 && cy <= 300;
  if (nowInside) mouse('mousemove', cx, cy);
  else if (inside) D_.dispatchEvent(new W_.MouseEvent('mouseleave', { bubbles: false }));
  inside = nowInside;
  PATH.forEach((p, i) => {
    const act = p[3]; if (!act || t < p[0] || doneActions.has('p' + i)) return;
    doneActions.add('p' + i); ringT = t; ringXY = [cx, cy];
    if (act === 'click') { mouse('mousedown', cx, cy); mouse('mouseup', cx, cy); mouse('click', cx, cy); }
    else if (act === 'context') mouse('contextmenu', cx, cy, { button: 2 });
    else if (act === 'escape') { ringT = -1e9; W_.dispatchEvent(new W_.KeyboardEvent('keydown', { key: 'Escape' })); }
    else if (act.startsWith('clickSel:')) D_.querySelector(act.slice(9)).click();
  });
  // 3) 主进程传感器（20ms 节拍）
  while (lastSensor + 20 <= t) { lastSensor += 20; sensor(lastSensor, cx, cy); }
  // 4) 推进渲染层时钟
  W_.__clock.advanceTo(t);
  for (let i = 0; i < 4; i++) await Promise.resolve();
  W_.__clock.advanceTo(t);
  // 5) 叠加层
  const cur = document.getElementById('cur');
  cur.style.transform = 'translate(' + (cx - 1) + 'px,' + (cy - 1) + 'px)';
  cur.style.opacity = t > END_AT - 200 ? Math.max(0, 1 - (t - END_AT + 200) / 300) : 1;
  const rk = (t - ringT) / 420, ring = document.getElementById('ring');
  ring.style.left = ringXY[0] + 'px'; ring.style.top = ringXY[1] + 'px';
  ring.style.opacity = rk >= 0 && rk <= 1 ? (1 - rk) * 0.9 : 0;
  ring.style.transform = 'scale(' + (0.5 + rk * 0.8) + ')';
  const c = CAPS.find((x) => t >= x[0] && t <= x[1]);
  const cap = document.getElementById('cap');
  if (c) {
    const fade = Math.min(1, (t - c[0]) / 240, (c[1] - t) / 240);
    cap.style.opacity = fade; cap.style.transform = 'translate(-50%,' + (1 - fade) * 4 + 'px)';
    document.getElementById('capEn').innerHTML = '<span class="idx">' + c[2] + '</span>' + c[3];
    document.getElementById('capZh').textContent = c[4];
  } else cap.style.opacity = 0;
  const end = document.getElementById('end');
  end.style.opacity = Math.max(0, Math.min(1, (t - END_AT) / 600));
  return DURATION;
};
`;

// ---------- 4. 本地 http 服务（同源，零依赖） ----------
const FILES = { '/stage.html': STAGE, '/index.html': COMPOSE.replace('</body>', `<script>${SCRIPT}</script></body>`) };
const server = http.createServer((req, res) => {
  const body = FILES[req.url.split('?')[0]];
  if (!body) { res.writeHead(404); res.end(); return; }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
  res.end(body);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const PORT = server.address().port;

// ---------- 5. Chrome + CDP ----------
function findChrome() {
  return [process.env.CHROME_PATH,
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome',
  ].filter(Boolean).find((p) => fs.existsSync(p));
}
const profile = path.join(TMP, 'profile');
const chrome = spawn(findChrome(), ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  '--mute-audio', '--remote-debugging-port=0', `--user-data-dir=${profile}`, 'about:blank'], { stdio: 'ignore' });

const portFile = path.join(profile, 'DevToolsActivePort');
for (let i = 0; i < 200 && !fs.existsSync(portFile); i++) await new Promise((r) => setTimeout(r, 50));
const devPort = fs.readFileSync(portFile, 'utf8').split('\n')[0].trim();
const targets = await (await fetch(`http://127.0.0.1:${devPort}/json/list`)).json();
const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
await new Promise((r) => ws.addEventListener('open', r, { once: true }));
let msgId = 0;
const pending = new Map();
ws.addEventListener('message', (ev) => {
  const m = JSON.parse(ev.data);
  if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  if (m.method === 'Runtime.exceptionThrown') console.error('page error:', JSON.stringify(m.params.exceptionDetails).slice(0, 400));
  if (m.method === 'Runtime.consoleAPICalled' && (m.params.type === 'error' || process.env.AIJ_DEBUG)) {
    console.error('console:', m.params.args.map((a) => a.value ?? a.description).join(' ').slice(0, 300));
  }
});
const cdp = (method, params = {}) => new Promise((r, j) => {
  const id = ++msgId;
  pending.set(id, (m) => (m.error ? j(new Error(`${method}: ${m.error.message}`)) : r(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const evaluate = async (expr) => {
  const r = await cdp('Runtime.evaluate', { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails).slice(0, 600));
  return r.result.value;
};

await cdp('Runtime.enable');
await cdp('Page.enable');
// 默认：零依赖动画 WebP（960×540，即 150% 缩放下的真实渲染）；传 --ffmpeg 时改为 1280×720 PNG 序列再编码 MP4 / GIF
const USE_FFMPEG = process.argv.includes('--ffmpeg');
const OUT_W = Number(arg('--width', USE_FFMPEG ? 1280 : 960));
const DPR = OUT_W / W;
await cdp('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: DPR, mobile: false });
await cdp('Emulation.setDefaultBackgroundColorOverride', { color: { r: 0, g: 0, b: 0, a: 1 } });
await cdp('Page.navigate', { url: `http://127.0.0.1:${PORT}/index.html` });
for (let i = 0; i < 100; i++) {
  if (await evaluate('typeof window.__ready === "function" && document.readyState === "complete"').catch(() => false)) break;
  await new Promise((r) => setTimeout(r, 50));
}
await evaluate('window.__ready()');
if (process.env.AIJ_DEBUG) await evaluate('window.__debug = true');

const total = await evaluate('window.__frame(0)');
const count = Math.round((total / 1000) * FPS);
// --stills 1000,5200,... 只抽取指定时刻的静帧（用于快速检查分镜，不编码视频）
const STILLS = arg('--stills', '') ? arg('--stills', '').split(',').map((s) => Math.round((Number(s) / 1000) * FPS)) : null;
const OUT_FPS = Number(arg('--out-fps', 30));       // WebP 输出帧率（物理仿真仍按 FPS 逐帧推进）
const STEP = Math.max(1, Math.round(FPS / OUT_FPS));
const webpFrames = [];                                // { data: Buffer, ms }
const t0 = Date.now();
for (let i = 0; i < count; i++) {
  const t = (i * 1000) / FPS;
  await evaluate(`window.__frame(${t.toFixed(3)})`);
  if (!STILLS && !USE_FFMPEG) {
    if (i % STEP !== 0) continue;
    const shot = await cdp('Page.captureScreenshot', { format: 'webp', quality: Number(arg('--quality', 68)) });
    const data = Buffer.from(shot.data, 'base64');
    const dur = (STEP * 1000) / FPS;
    const last = webpFrames[webpFrames.length - 1];
    if (last && last.data.equals(data)) last.ms += dur;   // 静止段合并为一帧，体积大幅缩小
    else webpFrames.push({ data, ms: dur });
    if (i % 240 === 0) console.log(`frame ${i}/${count}  unique=${webpFrames.length}  ${((Date.now() - t0) / 1000).toFixed(1)}s`);
    continue;
  }
  if (STILLS && !STILLS.includes(i)) continue;
  const shot = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
  if (STILLS) {
    const p = path.join(arg('--stills-dir', TMP), `still_${Math.round((i / FPS) * 1000)}.png`);
    fs.writeFileSync(p, Buffer.from(shot.data, 'base64'));
    console.log('still', p);
    continue;
  }
  fs.writeFileSync(path.join(FRAMES, `f_${String(i).padStart(5, '0')}.png`), Buffer.from(shot.data, 'base64'));
  if (i % 120 === 0) console.log(`frame ${i}/${count}  ${((Date.now() - t0) / 1000).toFixed(1)}s`);
}
ws.close();
chrome.kill();
server.close();
await new Promise((r) => chrome.once('exit', r).once('error', r));
// 临时目录清理：Chrome 偶尔延迟释放文件句柄，失败时只提示，不影响产物
const cleanup = () => {
  try { fs.rmSync(TMP, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); }
  catch { console.log('临时目录未能完全清理（可手动删除）：', TMP); }
};
if (STILLS) {
  cleanup();
  process.exit(0);
}

// ---------- 6. 编码 ----------
// 6a. 零依赖动画 WebP 封装：把 Chrome 产出的单帧 WebP 的 VP8/VP8L/ALPH 块装进 VP8X + ANIM + ANMF 容器
function chunk(tag, payload) {
  const head = Buffer.alloc(8);
  head.write(tag, 0, 'ascii');
  head.writeUInt32LE(payload.length, 4);
  return Buffer.concat([head, payload, payload.length % 2 ? Buffer.alloc(1) : Buffer.alloc(0)]);
}
const u24 = (n) => { const b = Buffer.alloc(3); b.writeUIntLE(n, 0, 3); return b; };
function imageChunks(webp) {
  const out = [];
  for (let off = 12; off + 8 <= webp.length;) {
    const tag = webp.toString('ascii', off, off + 4);
    const size = webp.readUInt32LE(off + 4);
    if (tag === 'VP8 ' || tag === 'VP8L' || tag === 'ALPH') out.push(webp.subarray(off, off + 8 + size + (size % 2)));
    off += 8 + size + (size % 2);
  }
  return Buffer.concat(out);
}
function muxAnimatedWebp(frames, w, h) {
  const vp8x = Buffer.concat([Buffer.from([0x02, 0, 0, 0]), u24(w - 1), u24(h - 1)]);   // 0x02 = 动画
  const anim = Buffer.from([0, 0, 0, 255, 0, 0]);                                      // 背景黑，无限循环
  let acc = 0, prev = 0;
  const anmf = frames.map((f) => {
    acc += f.ms;
    const ms = Math.round(acc) - prev; prev = Math.round(acc);
    const hdr = Buffer.concat([u24(0), u24(0), u24(w - 1), u24(h - 1), u24(ms), Buffer.from([0x02])]); // 不混合、不清除
    return chunk('ANMF', Buffer.concat([hdr, imageChunks(f.data)]));
  });
  const body = Buffer.concat([Buffer.from('WEBP'), chunk('VP8X', vp8x), chunk('ANIM', anim), ...anmf]);
  const riff = Buffer.alloc(8);
  riff.write('RIFF', 0, 'ascii');
  riff.writeUInt32LE(body.length, 4);
  return Buffer.concat([riff, body]);
}

if (!USE_FFMPEG) {
  const webpOut = path.join(OUT, 'demo.webp');
  fs.writeFileSync(webpOut, muxAnimatedWebp(webpFrames, Math.round(W * DPR), Math.round(H * DPR)));
  console.log(path.relative(ROOT, webpOut), (fs.statSync(webpOut).size / 1048576).toFixed(2), 'MB', `${webpFrames.length} frames`);
  cleanup();
  process.exit(0);
}

// 6b. 可选：本机有 ffmpeg 时额外产出 MP4（社交平台）与 GIF
const mp4 = path.join(OUT, 'demo.mp4');
const gif = path.join(OUT, 'demo.gif');
const inPat = path.join(FRAMES, 'f_%05d.png');
execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', inPat,
  '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', mp4], { stdio: 'inherit' });
execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-framerate', String(FPS), '-i', inPat,
  '-vf', 'fps=30,scale=960:-1:flags=lanczos,split[a][b];[a]palettegen=max_colors=160:stats_mode=diff[p];[b][p]paletteuse=dither=bayer:bayer_scale=4:diff_mode=rectangle',
  '-loop', '0', gif], { stdio: 'inherit' });
for (const f of [mp4, gif]) console.log(path.relative(ROOT, f), (fs.statSync(f).size / 1048576).toFixed(2), 'MB');

if (process.argv.includes('--keep')) console.log('frames kept at', FRAMES);
else cleanup();

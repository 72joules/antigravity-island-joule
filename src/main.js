'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { app, BrowserWindow, ipcMain, screen, powerMonitor, Menu, Tray, globalShortcut } = require('electron');
const { APP_ID, getDataDir, loadSettings, saveSettings } = require('./settings');
const { ProviderHub } = require('./provider-hub');
const { AntigravityProvider } = require('./providers/antigravity');
const {
  getHookStatus,
  installHook,
  uninstallHook,
  autoInstallHookIfSafe,
} = require('./hooks/hook-installer');

// 运行时完全隔离：必须在 requestSingleInstanceLock 之前设置独立 appName 与 userData 目录
app.setName(APP_ID);
app.setPath('userData', path.join(getDataDir(), 'userData'));

// 480（8 的倍数）确保 100%/125%/150%/200% DPI 下物理像素绝对整数居中（0.0px 偏差）
const CANVAS_W = 480;
const CANVAS_H = 300;
const SHORTCUT_CANDIDATES = ['Alt+Shift+I', 'Alt+Shift+G'];
const STARTUP_SHORTCUT_NAME = 'Antigravity Island Joule.lnk';

// 保持 180Hz 原生流畅度，禁止后台节流
app.commandLine.appendSwitch('disable-renderer-backgrounding');
app.commandLine.appendSwitch('disable-background-timer-throttling');
app.commandLine.appendSwitch('enable-gpu-rasterization');

let mainWindow = null;
let tray = null;
let hub = null;
let settings = loadSettings();
let latestSnapshot = null;
let activeShortcut = '';

// 渲染层状态镜像（供 20ms 全局光标避让传感器与点击外部收起使用）
let uiState = {
  docked: false,
  mode: 'compact',
  agentActive: false,
  dodgedLock: false,
  manualSummoned: false,
  autoHide: settings.autoHide,
};
let isMenuOpen = false;
let sensorTimer = null;
let recenterTimers = [];
let lastDriftCheckMs = 0;
let leftTopZoneSince = 0;

const cliArgs = process.argv.slice(1);
const disableAutoHook =
  cliArgs.includes('--no-auto-hook') ||
  process.env.AIJ_NO_AUTO_HOOK === '1';
const startWithDemo = cliArgs.includes('--demo');

if (!app.requestSingleInstanceLock()) {
  app.quit();
}

function getHooksSourceDir() {
  // 兼容打包后 asarUnpack 路径与本地源码路径
  const unpacked = path.join(__dirname, 'hooks').replace('app.asar', 'app.asar.unpacked');
  if (fs.existsSync(path.join(unpacked, 'agy-hook.js'))) return unpacked;
  return path.join(__dirname, 'hooks');
}

function getStartupShortcutPath() {
  const appData = (process.env.APPDATA || '').trim();
  if (!appData) return '';
  return path.join(appData, 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup', STARTUP_SHORTCUT_NAME);
}

function isLaunchAtLoginActive() {
  if (process.platform !== 'win32') return false;
  if (app.isPackaged) {
    try {
      return Boolean(app.getLoginItemSettings().openAtLogin);
    } catch (_err) {
      return false;
    }
  }
  const lnk = getStartupShortcutPath();
  return Boolean(lnk && fs.existsSync(lnk));
}

function applyLaunchAtLogin(enabled) {
  if (process.platform !== 'win32') return false;
  if (app.isPackaged) {
    try {
      app.setLoginItemSettings({ openAtLogin: Boolean(enabled) });
      return true;
    } catch (_err) {
      return false;
    }
  }

  const lnk = getStartupShortcutPath();
  if (!lnk) return false;
  if (!enabled) {
    try {
      if (fs.existsSync(lnk)) fs.unlinkSync(lnk);
      return true;
    } catch (_err) {
      return false;
    }
  }

  const vbsPath = path.join(__dirname, '..', 'launch-silent.vbs');
  const iconPath = path.join(__dirname, '..', 'assets', 'island.ico');
  const projectDir = path.join(__dirname, '..');
  const esc = (s) => String(s).replace(/'/g, "''");
  const ps = `
$ws = New-Object -ComObject WScript.Shell
$sc = $ws.CreateShortcut('${esc(lnk)}')
$sc.TargetPath = 'wscript.exe'
$sc.Arguments = '"${esc(vbsPath)}"'
$sc.WorkingDirectory = '${esc(projectDir)}'
$sc.IconLocation = '${esc(iconPath)},0'
$sc.Description = 'Antigravity Island Joule'
$sc.Save()
`;
  execFile(
    'powershell.exe',
    ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', ps],
    { windowsHide: true, timeout: 4000 },
    () => {}
  );
  return true;
}

function getTopCenterGeometry() {
  const display = screen.getPrimaryDisplay();
  const bounds = display.bounds;
  return {
    bounds,
    centerX: Math.round(bounds.x + bounds.width / 2),
    winX: Math.round(bounds.x + (bounds.width - CANVAS_W) / 2),
    winY: bounds.y,
  };
}

function positionTopCenter(win) {
  if (!win || win.isDestroyed()) return;
  const { winX, winY } = getTopCenterGeometry();
  win.setBounds({ x: winX, y: winY, width: CANVAS_W, height: CANVAS_H }, false);
  win.setPosition(winX, winY, false);
}

function ensureTopCenter(win) {
  if (!win || win.isDestroyed()) return;
  const { winX, winY } = getTopCenterGeometry();
  const cur = win.getBounds();
  if (cur.x !== winX || cur.y !== winY) {
    positionTopCenter(win);
  }
}

function clearRecenterTimers() {
  for (const t of recenterTimers) clearTimeout(t);
  recenterTimers = [];
}

function scheduleRecenter(win) {
  clearRecenterTimers();
  positionTopCenter(win);
  for (const delay of [350, 1200]) {
    const t = setTimeout(() => {
      positionTopCenter(win);
    }, delay);
    recenterTimers.push(t);
  }
}

function sendToRenderer(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.webContents) {
    mainWindow.webContents.send(channel, payload);
  }
}

const SOUND_SLOT_BASES = Object.freeze({
  done: ['done', 'agy_done'],
  error: ['error', 'agy_error'],
});
const SOUND_EXTS = ['.wav', '.mp3', '.ogg', '.m4a', '.flac'];

// 热插拔自定义音效解析：优先 %LOCALAPPDATA%\AntigravityIslandJoule\sounds\，再回退内置 assets\sounds\
function resolveCustomSound(slot) {
  const bases = SOUND_SLOT_BASES[slot] || SOUND_SLOT_BASES.done;
  const dirs = [
    path.join(getDataDir(), 'sounds'),
    path.join(__dirname, '..', 'assets', 'sounds'),
  ];

  for (const dir of dirs) {
    for (const base of bases) {
      for (const ext of SOUND_EXTS) {
        const candidate = path.join(dir, `${base}${ext}`);
        try {
          const stat = fs.statSync(candidate);
          if (stat.isFile() && stat.size > 0 && stat.size <= 4 * 1024 * 1024) {
            const bytes = fs.readFileSync(candidate);
            const mtime = Math.floor(stat.mtimeMs);
            return {
              url: `${pathToFileURL(candidate).href}?v=${mtime}`,
              cacheKey: `${candidate}:${mtime}:${stat.size}`,
              bytes: new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
            };
          }
        } catch (_err) {
          // 尝试下一个候选文件
        }
      }
    }
  }
  return null;
}

// ==================== 20ms 轻量全局光标避让传感器 ====================

function isCardMode(mode) {
  return mode === 'monitor' || mode === 'settings';
}

function isAutoDodgeEligible() {
  if (uiState.docked || uiState.manualSummoned) return false;
  if (isCardMode(uiState.mode) || uiState.mode === 'toast') return false;
  if (uiState.mode === 'active' && uiState.agentActive) return true;
  if (!uiState.autoHide && uiState.mode === 'compact') return true;
  return false;
}

function needsCursorSensor() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  if (uiState.docked) return true;
  if (isAutoDodgeEligible()) return true;
  return false;
}

function stopCursorSensor() {
  if (sensorTimer) {
    clearInterval(sensorTimer);
    sensorTimer = null;
  }
  leftTopZoneSince = 0;
}

function syncCursorSensor() {
  if (!needsCursorSensor()) {
    stopCursorSensor();
    return;
  }
  if (sensorTimer) return;
  leftTopZoneSince = 0;

  sensorTimer = setInterval(() => {
    if (!needsCursorSensor()) {
      stopCursorSensor();
      return;
    }
    if (isMenuOpen) return;

    const pt = screen.getCursorScreenPoint();
    const { bounds, centerX } = getTopCenterGeometry();
    const dx = Math.abs(pt.x - centerX);
    const dy = pt.y - bounds.y;
    const now = Date.now();
    if (now - lastDriftCheckMs >= 1500) {
      lastDriftCheckMs = now;
      ensureTopCenter(mainWindow);
    }
    const atTopCenter = dy >= -2 && dy <= 2 && dx <= 92;

    // A: 自动浮出胶囊（运行中或常驻显示）-> 靠近胶囊自动避让，顶边 y<=2 零延迟解锁
    if (isAutoDodgeEligible()) {
      if (atTopCenter) {
        leftTopZoneSince = 0;
        uiState.dodgedLock = false;
        uiState.manualSummoned = true;
        mainWindow.setIgnoreMouseEvents(false);
        sendToRenderer('island:command', { type: 'reveal-deliberate' });
        return;
      }
      if (dy >= 4 && dy <= 70 && dx <= 122) {
        uiState.docked = true;
        uiState.dodgedLock = true;
        leftTopZoneSince = 0;
        mainWindow.setIgnoreMouseEvents(true, { forward: true });
        sendToRenderer('island:command', { type: 'proximity-dodge' });
      }
      return;
    }

    // B: 避让锁定中 -> 离开避让区 80ms 极速回弹，或顶边 y<=2 立刻解锁
    if (uiState.docked && uiState.dodgedLock && (uiState.agentActive || !uiState.autoHide)) {
      if (atTopCenter) {
        leftTopZoneSince = 0;
        uiState.docked = false;
        uiState.dodgedLock = false;
        uiState.manualSummoned = true;
        mainWindow.setIgnoreMouseEvents(false);
        sendToRenderer('island:command', { type: 'reveal-deliberate' });
        return;
      }
      const outsideTopClearance = dy > 76 || dx > 142;
      if (outsideTopClearance) {
        if (!leftTopZoneSince) {
          leftTopZoneSince = now;
        } else if (now - leftTopZoneSince >= 80) {
          leftTopZoneSince = 0;
          uiState.docked = false;
          uiState.dodgedLock = false;
          sendToRenderer('island:command', { type: 're-float-auto' });
        }
      } else {
        leftTopZoneSince = 0;
      }
      return;
    }

    // C: 贴顶隐身态 -> 鼠标顶到屏幕正上方 y<=2 零延迟唤出
    if (uiState.docked && atTopCenter) {
      leftTopZoneSince = 0;
      uiState.docked = false;
      uiState.manualSummoned = true;
      mainWindow.setIgnoreMouseEvents(false);
      sendToRenderer('island:command', { type: 'reveal-from-edge' });
    }
  }, 20);
}

// ==================== 设置、Hook 与托盘菜单 ====================

function updateSettings(patch) {
  const nextPatch = { ...patch };
  if (typeof nextPatch.launchAtLogin === 'boolean') {
    applyLaunchAtLogin(nextPatch.launchAtLogin);
  }
  settings = saveSettings({ ...settings, ...nextPatch });
  sendToRenderer('island:settings', settings);
  refreshTrayMenu();
}

function handleToggleHook(enable) {
  let res;
  if (enable) {
    res = installHook({
      sourceDir: getHooksSourceDir(),
      dataDir: getDataDir(),
      electronExecPath: process.execPath,
    });
  } else {
    res = uninstallHook();
  }
  if (hub) hub.emitSnapshot();
  refreshTrayMenu();
  return { ...res, status: getHookStatus({ dataDir: getDataDir() }) };
}

function buildTrayMenuTemplate() {
  const hookStatus = getHookStatus({ dataDir: getDataDir() });
  const hookReady = Boolean(hookStatus.installed && hookStatus.healthy);

  return [
    {
      label: '灵动岛设置…',
      click: () => {
        sendToRenderer('island:command', { type: 'open-settings' });
      },
    },
    { type: 'separator' },
    {
      label: '贴顶隐身',
      type: 'radio',
      checked: settings.autoHide,
      click: () => {
        updateSettings({ autoHide: true });
        sendToRenderer('island:command', { type: 'set-auto-hide', enabled: true });
      },
    },
    {
      label: '常驻显示',
      type: 'radio',
      checked: !settings.autoHide,
      click: () => {
        updateSettings({ autoHide: false });
        sendToRenderer('island:command', { type: 'set-auto-hide', enabled: false });
      },
    },
    { type: 'separator' },
    {
      label: '刘海',
      type: 'radio',
      checked: settings.formMode === 'notch',
      click: () => {
        updateSettings({ formMode: 'notch' });
        sendToRenderer('island:command', { type: 'set-form', form: 'notch' });
      },
    },
    {
      label: '悬浮胶囊',
      type: 'radio',
      checked: settings.formMode === 'float',
      click: () => {
        updateSettings({ formMode: 'float' });
        sendToRenderer('island:command', { type: 'set-form', form: 'float' });
      },
    },
    { type: 'separator' },
    {
      label: '完成提醒',
      type: 'checkbox',
      checked: settings.notifyOnDone,
      click: (item) => updateSettings({ notifyOnDone: item.checked }),
    },
    {
      label: '提示音',
      type: 'checkbox',
      checked: settings.soundOnDone,
      click: (item) => updateSettings({ soundOnDone: item.checked }),
    },
    { type: 'separator' },
    {
      label: hookReady ? '实时任务进度（已开启）' : '开启实时任务进度',
      type: 'checkbox',
      checked: hookReady,
      click: () => handleToggleHook(!hookReady),
    },
    {
      label: '开机自启',
      type: 'checkbox',
      checked: settings.launchAtLogin,
      click: (item) => updateSettings({ launchAtLogin: item.checked }),
    },
    {
      label: '刷新 Antigravity 额度',
      click: () => {
        if (hub) hub.refreshQuota('antigravity');
      },
    },
    {
      label: '演示哈基米动画',
      click: () => {
        sendToRenderer('island:command', { type: 'demo-sequence' });
      },
    },
    { type: 'separator' },
    {
      label: '退出',
      click: () => app.quit(),
    },
  ];
}

function refreshTrayMenu() {
  if (!tray || tray.isDestroyed()) return;
  tray.setContextMenu(Menu.buildFromTemplate(buildTrayMenuTemplate()));
}

function createTray() {
  const iconPath = path.join(__dirname, '..', 'assets', 'island.ico');
  tray = new Tray(iconPath);
  tray.setToolTip('Antigravity Island Joule');
  refreshTrayMenu();
  tray.on('click', () => {
    if (uiState.docked || !uiState.manualSummoned) {
      sendToRenderer('island:command', { type: 'reveal-deliberate' });
    } else {
      sendToRenderer('island:command', { type: 'toggle-dock' });
    }
  });
}

function createIslandWindow() {
  const { winX, winY } = getTopCenterGeometry();
  const iconPath = path.join(__dirname, '..', 'assets', 'island.ico');

  mainWindow = new BrowserWindow({
    width: CANVAS_W,
    height: CANVAS_H,
    x: winX,
    y: winY,
    icon: iconPath,
    title: 'Antigravity Island Joule',
    transparent: true,
    backgroundColor: '#00000000',
    backgroundMaterial: 'none',
    frame: false,
    thickFrame: false,
    roundedCorners: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
    },
  });

  mainWindow.setAlwaysOnTop(true, 'screen-saver');
  mainWindow.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  mainWindow.setIgnoreMouseEvents(true, { forward: true });
  mainWindow.loadFile(path.join(__dirname, 'renderer', 'index.html'));

  mainWindow.webContents.on('did-finish-load', () => {
    scheduleRecenter(mainWindow);
    sendToRenderer('island:settings', settings);
    if (latestSnapshot) {
      sendToRenderer('island:snapshot', latestSnapshot);
    }
    if (startWithDemo) {
      setTimeout(() => {
        sendToRenderer('island:command', { type: 'demo-sequence' });
      }, 900);
    }
  });

  // 点击桌面任意外部区域自动收起大卡 / 设置面板
  mainWindow.on('blur', () => {
    if (isMenuOpen) return;
    if (!uiState.docked && isCardMode(uiState.mode)) {
      sendToRenderer('island:command', { type: 'outside-click-dismiss' });
    }
  });

  const handleDisplayOrWakeChange = () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      scheduleRecenter(mainWindow);
    }
  };
  screen.on('display-metrics-changed', handleDisplayOrWakeChange);
  screen.on('display-added', handleDisplayOrWakeChange);
  screen.on('display-removed', handleDisplayOrWakeChange);
  powerMonitor.on('resume', handleDisplayOrWakeChange);
  powerMonitor.on('unlock-screen', handleDisplayOrWakeChange);

  mainWindow.on('closed', () => {
    clearRecenterTimers();
    stopCursorSensor();
    mainWindow = null;
  });
}

function startHub() {
  // 首次在普通用户电脑上自动安全挂载 Hook（检测到旧岛共存或禁用参数时绝不擅动 hooks.json）
  autoInstallHookIfSafe({
    disableAutoHook,
    sourceDir: getHooksSourceDir(),
    dataDir: getDataDir(),
    electronExecPath: process.execPath,
  });

  const agyProvider = new AntigravityProvider();
  hub = new ProviderHub({
    providers: [agyProvider],
    onUpdate: (snapshot) => {
      latestSnapshot = snapshot;
      sendToRenderer('island:snapshot', snapshot);
      if (tray && !tray.isDestroyed() && snapshot.primary) {
        const p = snapshot.primary;
        const q5 = p.quota && p.quota.fiveHour ? p.quota.fiveHour.remainingPct : null;
        const qText = q5 !== null ? ` · 5h余${q5}%` : '';
        const statusText = p.active
          ? `${p.model || 'AGY'} 运行中`
          : (p.appRunning === false ? '未运行' : '就绪');
        tray.setToolTip(`Antigravity Island Joule · ${statusText}${qText}`);
      }
    },
    onEvent: (evt) => {
      if (evt.type === 'agent-done' && !settings.notifyOnDone) return;
      sendToRenderer('island:event', evt);
    },
  });

  hub.setHookStatusProvider(() => getHookStatus({ dataDir: getDataDir() }));
  hub.start();
}

function registerBestShortcut() {
  for (const combo of SHORTCUT_CANDIDATES) {
    try {
      const ok = globalShortcut.register(combo, () => {
        sendToRenderer('island:command', { type: 'toggle-dock' });
      });
      if (ok) {
        activeShortcut = combo;
        return;
      }
    } catch (_err) {
      // 尝试下一个快捷键
    }
  }
}

// ==================== IPC 处理 ====================

ipcMain.on('island:set-hit', (_event, interactive) => {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (interactive) {
    mainWindow.setIgnoreMouseEvents(false);
  } else {
    mainWindow.setIgnoreMouseEvents(true, { forward: true });
  }
});

ipcMain.on('island:ui-state', (_event, next) => {
  if (!next || typeof next !== 'object') return;
  const prevMode = uiState.mode;
  const prevDocked = uiState.docked;
  uiState = {
    docked: Boolean(next.docked),
    mode: String(next.mode || 'compact'),
    agentActive: Boolean(next.agentActive),
    dodgedLock: Boolean(next.dodgedLock),
    manualSummoned: Boolean(next.manualSummoned),
    autoHide: typeof next.autoHide === 'boolean' ? next.autoHide : settings.autoHide,
  };

  if (uiState.docked && mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.setIgnoreMouseEvents(true, { forward: true });
  }

  if (!uiState.docked && isCardMode(uiState.mode) && (!isCardMode(prevMode) || prevDocked)) {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.focus();
    }
  }

  refreshTrayMenu();
  syncCursorSensor();
});

ipcMain.on('island:update-settings', (_event, patch) => {
  if (!patch || typeof patch !== 'object') return;
  updateSettings(patch);
});

ipcMain.handle('island:focus-provider', (_event, providerId) => {
  if (!hub) return { focused: false };
  return hub.focusWindow(providerId || 'antigravity');
});

ipcMain.handle('island:refresh-quota', (_event, providerId) => {
  if (!hub) return { accepted: false, reason: 'not-ready' };
  return hub.refreshQuota(providerId || 'antigravity');
});

ipcMain.handle('island:toggle-hook', (_event, enable) => {
  return handleToggleHook(Boolean(enable));
});

ipcMain.handle('island:get-sound', (_event, slot) => resolveCustomSound(slot));

ipcMain.handle('island:get-meta', () => ({
  shortcut: activeShortcut,
  version: app.getVersion(),
  dataDir: getDataDir(),
}));

ipcMain.on('island:quit', () => {
  app.quit();
});

app.on('second-instance', (_event, argv) => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    positionTopCenter(mainWindow);
    mainWindow.setAlwaysOnTop(true, 'screen-saver');
    if (Array.isArray(argv) && argv.includes('--demo')) {
      sendToRenderer('island:command', { type: 'demo-sequence' });
    } else {
      sendToRenderer('island:command', { type: 'reveal-deliberate' });
    }
  }
});

app.whenReady().then(() => {
  // 同步开机自启真实状态到 settings
  const actualAutoStart = isLaunchAtLoginActive();
  if (actualAutoStart !== settings.launchAtLogin) {
    settings = saveSettings({ ...settings, launchAtLogin: actualAutoStart });
  }

  registerBestShortcut();
  createIslandWindow();
  createTray();
  startHub();
});

app.on('will-quit', () => {
  clearRecenterTimers();
  stopCursorSensor();
  if (hub) hub.stop();
  globalShortcut.unregisterAll();
});

app.on('window-all-closed', () => {
  app.quit();
});

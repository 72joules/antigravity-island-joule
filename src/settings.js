'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');

const APP_ID = 'antigravity-island-joule';
const DATA_DIR_NAME = 'AntigravityIslandJoule';

const DEFAULT_SETTINGS = Object.freeze({
  formMode: 'float',      // 'float' (悬浮胶囊) | 'notch' (贴顶刘海)
  autoHide: true,         // true = 空闲缩成 5px 贴顶静谧条，防遮挡
  notifyOnDone: true,     // 任务完成 / 异常时弹出通知卡片
  soundOnDone: true,      // 通知时播放柔和提示音
  launchAtLogin: false,   // 开机自启（通过 Startup 快捷方式或 Electron 登录项管理）
});

function getDataDir() {
  const override = (process.env.AIJ_DATA_DIR || '').trim();
  if (override) return override;
  const localApp = (process.env.LOCALAPPDATA || '').trim();
  if (localApp) return path.join(localApp, DATA_DIR_NAME);
  return path.join(os.tmpdir(), DATA_DIR_NAME);
}

function getSettingsPath() {
  return path.join(getDataDir(), 'settings.json');
}

function sanitizeSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    formMode: src.formMode === 'notch' ? 'notch' : 'float',
    autoHide: typeof src.autoHide === 'boolean' ? src.autoHide : DEFAULT_SETTINGS.autoHide,
    notifyOnDone: typeof src.notifyOnDone === 'boolean' ? src.notifyOnDone : DEFAULT_SETTINGS.notifyOnDone,
    soundOnDone: typeof src.soundOnDone === 'boolean' ? src.soundOnDone : DEFAULT_SETTINGS.soundOnDone,
    launchAtLogin: typeof src.launchAtLogin === 'boolean' ? src.launchAtLogin : DEFAULT_SETTINGS.launchAtLogin,
  };
}

function loadSettings(filePath = getSettingsPath()) {
  try {
    if (!fs.existsSync(filePath)) return { ...DEFAULT_SETTINGS };
    const text = fs.readFileSync(filePath, 'utf8');
    return sanitizeSettings(JSON.parse(text));
  } catch (_err) {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(nextSettings, filePath = getSettingsPath()) {
  const clean = sanitizeSettings(nextSettings);
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    const tmp = `${filePath}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(clean, null, 2) + '\n', 'utf8');
    fs.renameSync(tmp, filePath);
  } catch (_err) {
    // 忽略落盘竞争或权限异常
  }
  return clean;
}

module.exports = {
  APP_ID,
  DATA_DIR_NAME,
  DEFAULT_SETTINGS,
  getDataDir,
  getSettingsPath,
  sanitizeSettings,
  loadSettings,
  saveSettings,
};

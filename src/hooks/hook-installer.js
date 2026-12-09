'use strict';

const fs = require('fs');
const os = require('os');
const path = require('path');
const { getDataDir } = require('../settings');

const HOOK_NAMESPACE = 'antigravity-island-joule';

function getGeminiHooksPath() {
  const override = (process.env.AIJ_HOOKS_PATH || '').trim();
  if (override) return override;
  return path.join(os.homedir(), '.gemini', 'config', 'hooks.json');
}

function getDeployedHooksDir(dataDir = getDataDir()) {
  return path.join(dataDir, 'hooks');
}

function toPosixPath(p) {
  return String(p || '').replace(/\\/g, '/');
}

function buildHookDefinition(cmdPath) {
  const normalized = toPosixPath(cmdPath);
  const entry = {
    type: 'command',
    command: normalized,
    timeout: 5,
  };
  return {
    SessionStart: [entry],
    PreInvocation: [entry],
    PostInvocation: [entry],
    PostToolUse: [
      {
        matcher: '*',
        hooks: [entry],
      },
    ],
    Stop: [entry],
  };
}

/**
 * 将 Hook 脚本同步部署到稳定的 %LOCALAPPDATA%\AntigravityIslandJoule\hooks\ 目录，
 * 确保即使以单文件便携 .exe 启动，重启后 hooks.json 里的路径依然长期有效。
 */
function deployStableHookScripts({
  sourceDir = __dirname,
  dataDir = getDataDir(),
  electronExecPath = process.execPath,
} = {}) {
  const targetDir = getDeployedHooksDir(dataDir);
  fs.mkdirSync(targetDir, { recursive: true });

  const jsSrc = path.join(sourceDir, 'agy-hook.js');
  const cmdSrc = path.join(sourceDir, 'agy-hook.cmd');
  const jsDst = path.join(targetDir, 'agy-hook.js');
  const cmdDst = path.join(targetDir, 'agy-hook.cmd');

  fs.writeFileSync(jsDst, fs.readFileSync(jsSrc, 'utf8'), 'utf8');
  fs.writeFileSync(cmdDst, fs.readFileSync(cmdSrc, 'utf8'), 'utf8');

  // 仅当 electronExecPath 是持久路径（非系统 Temp 临时解压目录）时写入兜底记录
  const tmpRoot = os.tmpdir().toLowerCase();
  const exeNorm = String(electronExecPath || '').trim();
  if (exeNorm && !exeNorm.toLowerCase().startsWith(tmpRoot) && /electron|antigravity/i.test(path.basename(exeNorm))) {
    try {
      fs.writeFileSync(path.join(targetDir, 'runtime-electron.txt'), exeNorm, 'utf8');
    } catch (_err) {
      // 忽略写入失败
    }
  }

  return {
    targetDir,
    jsPath: jsDst,
    cmdPath: cmdDst,
  };
}

function readHooksFileSafe(hooksPath = getGeminiHooksPath()) {
  if (!fs.existsSync(hooksPath)) {
    return { exists: false, valid: true, data: {}, raw: '' };
  }
  try {
    const raw = fs.readFileSync(hooksPath, 'utf8');
    const trimmed = raw.trim();
    if (!trimmed) return { exists: true, valid: true, data: {}, raw };
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { exists: true, valid: false, data: null, raw, error: 'root-not-object' };
    }
    return { exists: true, valid: true, data: parsed, raw };
  } catch (err) {
    return { exists: true, valid: false, data: null, raw: '', error: err.message || 'parse-error' };
  }
}

function writeHooksFileAtomic(hooksPath, data, backupRaw = '') {
  fs.mkdirSync(path.dirname(hooksPath), { recursive: true });
  if (backupRaw) {
    try {
      fs.writeFileSync(`${hooksPath}.bak`, backupRaw, 'utf8');
    } catch (_err) {
      // 备份失败不阻塞主写入
    }
  }
  const tmp = `${hooksPath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(tmp, hooksPath);
}

function getHookStatus({
  hooksPath = getGeminiHooksPath(),
  dataDir = getDataDir(),
} = {}) {
  const read = readHooksFileSafe(hooksPath);
  const expectedCmd = toPosixPath(path.join(getDeployedHooksDir(dataDir), 'agy-hook.cmd'));

  if (!read.valid || !read.data) {
    return {
      installed: false,
      healthy: false,
      hasOtherIslandHook: false,
      hooksPath,
      expectedCmd,
      error: read.error || 'invalid-json',
    };
  }

  const node = read.data[HOOK_NAMESPACE];
  const hasOtherIslandHook = Boolean(read.data['apple-dynamic-island']);
  let installed = false;
  let healthy = false;

  if (node && typeof node === 'object') {
    const pre = Array.isArray(node.PreInvocation) ? node.PreInvocation[0] : null;
    const stop = Array.isArray(node.Stop) ? node.Stop[0] : null;
    installed = Boolean(pre && stop && typeof pre.command === 'string');
    if (installed) {
      const cmdPath = pre.command;
      const scriptExists = fs.existsSync(cmdPath);
      healthy = scriptExists && toPosixPath(cmdPath).toLowerCase() === expectedCmd.toLowerCase();
    }
  }

  return {
    installed,
    healthy,
    hasOtherIslandHook,
    hooksPath,
    expectedCmd,
    error: null,
  };
}

/**
 * 安全挂载 Hook：
 * - 先部署稳定脚本到 %LOCALAPPDATA%\AntigravityIslandJoule\hooks\
 * - 只写入/更新 hooks.json 中的 "antigravity-island-joule" 顶层命名空间
 * - 完整保留其他所有已有 Hook 配置（如 orca-status / apple-dynamic-island 等）
 */
function installHook({
  hooksPath = getGeminiHooksPath(),
  sourceDir = __dirname,
  dataDir = getDataDir(),
  electronExecPath = process.execPath,
} = {}) {
  const read = readHooksFileSafe(hooksPath);
  if (!read.valid || !read.data) {
    return {
      ok: false,
      reason: 'invalid-hooks-json',
      error: read.error || 'hooks.json 格式无效，已跳过写入以保护现有配置',
    };
  }

  const deployed = deployStableHookScripts({ sourceDir, dataDir, electronExecPath });
  const nextData = {
    ...read.data,
    [HOOK_NAMESPACE]: buildHookDefinition(deployed.cmdPath),
  };

  try {
    writeHooksFileAtomic(hooksPath, nextData, read.exists ? read.raw : '');
    return {
      ok: true,
      cmdPath: deployed.cmdPath,
      hooksPath,
    };
  } catch (err) {
    return {
      ok: false,
      reason: 'write-failed',
      error: err.message || '写入 hooks.json 失败',
    };
  }
}

/**
 * 安全卸载 Hook：仅删除 "antigravity-island-joule" 命名空间，保留其他一切配置。
 */
function uninstallHook({ hooksPath = getGeminiHooksPath() } = {}) {
  const read = readHooksFileSafe(hooksPath);
  if (!read.exists) return { ok: true, removed: false };
  if (!read.valid || !read.data) {
    return { ok: false, reason: 'invalid-hooks-json', error: read.error };
  }
  if (!Object.prototype.hasOwnProperty.call(read.data, HOOK_NAMESPACE)) {
    return { ok: true, removed: false };
  }

  const nextData = { ...read.data };
  delete nextData[HOOK_NAMESPACE];

  try {
    writeHooksFileAtomic(hooksPath, nextData, read.raw);
    return { ok: true, removed: true };
  } catch (err) {
    return { ok: false, reason: 'write-failed', error: err.message };
  }
}

/**
 * 开箱即用自动挂载策略：
 * - 普通用户首次打开（无旧岛共存且未显式禁用）自动安全挂载；
 * - 若检测到本机已有 apple-dynamic-island 共存，或显式传参禁止，则不自动改动 hooks.json，留给用户手动确认。
 */
function autoInstallHookIfSafe(options = {}) {
  const {
    disableAutoHook = false,
    hooksPath = getGeminiHooksPath(),
    dataDir = getDataDir(),
    sourceDir = __dirname,
    electronExecPath = process.execPath,
  } = options;

  const status = getHookStatus({ hooksPath, dataDir });
  if (disableAutoHook) {
    return { action: 'skipped', reason: 'disabled', status };
  }
  if (status.error) {
    return { action: 'skipped', reason: 'invalid-json', status };
  }
  if (status.installed && status.healthy) {
    return { action: 'noop', reason: 'already-healthy', status };
  }
  if (status.hasOtherIslandHook && !status.installed) {
    return { action: 'skipped', reason: 'coexist-guard', status };
  }

  const res = installHook({ hooksPath, sourceDir, dataDir, electronExecPath });
  return {
    action: res.ok ? 'installed' : 'failed',
    result: res,
    status: getHookStatus({ hooksPath, dataDir }),
  };
}

module.exports = {
  HOOK_NAMESPACE,
  getGeminiHooksPath,
  getDeployedHooksDir,
  buildHookDefinition,
  deployStableHookScripts,
  getHookStatus,
  installHook,
  uninstallHook,
  autoInstallHookIfSafe,
};

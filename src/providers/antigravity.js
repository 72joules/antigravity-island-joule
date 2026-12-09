'use strict';

const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const { getDataDir } = require('../settings');
const { createEmptyQuotaWindow } = require('./base');

const AGY_QUOTA_CRIT_REMAINING = 0.20;
const DEFAULT_QUOTA_INTERVAL_MS = 12 * 60 * 1000;
const APP_PROBE_INTERVAL_MS = 20 * 1000;
const STOP_REFRESH_DELAY_MS = 5000;
const STOP_REFRESH_MIN_GAP_MS = 150 * 1000;
const MANUAL_REFRESH_COOLDOWN_MS = 30 * 1000;
const DEFAULT_STALE_SESSION_MS = 8 * 60 * 1000;

function getAgyEventsPath() {
  const override = (process.env.AIJ_AGY_EVENTS_PATH || '').trim();
  if (override) return override;
  return path.join(getDataDir(), 'agy-events.jsonl');
}

function getAgyQuotaCachePath() {
  const override = (process.env.AIJ_AGY_QUOTA_CACHE_PATH || '').trim();
  if (override) return override;
  return path.join(getDataDir(), 'agy-quota-cache.json');
}

// ==================== PURE PARSING & MODEL NAMING HELPERS ====================

/**
 * 将 Antigravity 原始模型 ID 或显示名映射为清晰短名
 * 例：gemini-4-neon-high -> Neon, Gemini 4 Hydrogen (Medium) -> Hydrogen
 */
function mapAntigravityModel(raw) {
  if (typeof raw !== 'string') return null;
  const s = raw.trim();
  if (!s || s.toLowerCase() === 'auto') return null;
  const low = s.toLowerCase();

  // Gemini 4 具体子型号优先
  const g4Match = /\b(neon|hydrogen|carbon|argon|helium|lithium|oxygen|silicon|titanium|cobalt|krypton|xenon)\b/i.exec(s);
  if (g4Match) {
    const word = g4Match[1];
    return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
  }

  // Gemini 3.x / Flash / Pro 系列
  const gVerMatch = /gemini[-_\s]*(\d+(?:\.\d+)?)[-_\s]*(flash|pro|ultra)/i.exec(s);
  if (gVerMatch) {
    const tier = gVerMatch[2].charAt(0).toUpperCase() + gVerMatch[2].slice(1).toLowerCase();
    return `${tier} ${gVerMatch[1]}`;
  }
  if (low.includes('flash')) return 'Flash';
  if (low.includes('pro') && low.includes('gemini')) return 'Gemini Pro';

  // Antigravity 中可选第三方模型准确识别
  const opusMatch = /opus[-_\s]*(\d+(?:[.-]\d+)?)/i.exec(s);
  if (opusMatch) return `Opus ${opusMatch[1].replace('-', '.')}`;
  const sonnetMatch = /sonnet[-_\s]*(\d+(?:[.-]\d+)?)/i.exec(s);
  if (sonnetMatch) return `Sonnet ${sonnetMatch[1].replace('-', '.')}`;
  const gptMatch = /gpt[-_\s]*([a-z0-9.]+)/i.exec(s);
  if (gptMatch) return `GPT-${gptMatch[1]}`;

  // 兜底清洗
  const cleaned = s
    .replace(/\([^)]*\)/g, '')
    .replace(/^gemini[-_\s]*\d+(?:\.\d+)?[-_\s]*/i, '')
    .replace(/[-_](?:low|medium|high|xhigh|max|tiered)$/i, '')
    .replace(/[-_]+/g, ' ')
    .trim();
  if (!cleaned) return null;
  return cleaned.length > 14 ? cleaned.slice(0, 14) : cleaned;
}

/**
 * 将 ISO 时间戳格式化为紧凑重置倒计时（如 2时53分后 / 5天14时后 / 即将重置）
 */
function formatIsoCompactReset(isoText, nowMs = Date.now()) {
  if (typeof isoText !== 'string' || !isoText.trim()) return null;
  const resetMs = Date.parse(isoText);
  if (!Number.isFinite(resetMs) || resetMs <= 86400 * 1000) return null;
  const diffMin = Math.ceil((resetMs - nowMs) / 60000);
  if (diffMin <= 0) return '即将重置';
  if (diffMin < 60) return `${diffMin}分钟后`;
  const days = Math.floor(diffMin / 1440);
  const hours = Math.floor((diffMin % 1440) / 60);
  const mins = diffMin % 60;
  if (days > 0) return hours > 0 ? `${days}天${hours}时后` : `${days}天后`;
  return mins > 0 ? `${hours}时${mins}分后` : `${hours}小时后`;
}

function formatSyncAge(syncedAtMs, nowMs = Date.now()) {
  if (!Number.isFinite(syncedAtMs) || syncedAtMs <= 0) return '未同步';
  const diffSec = Math.max(0, Math.floor((nowMs - syncedAtMs) / 1000));
  if (diffSec < 45) return '刚刚';
  if (diffSec < 3600) return `${Math.floor(diffSec / 60)}分钟前`;
  const hours = Math.floor(diffSec / 3600);
  return `${hours}小时前`;
}

function formatDurationCompact(seconds) {
  if (!Number.isFinite(seconds) || seconds < 0) return '0 秒';
  if (seconds < 60) return `${seconds.toFixed(1)} 秒`;
  const mins = Math.floor(seconds / 60);
  const rem = Math.round(seconds % 60);
  return rem > 0 ? `${mins}分${rem}秒` : `${mins}分钟`;
}

/**
 * 解析 `agy -p "/usage" --output-format json` 返回结果。
 * 提取 Gemini Models 组的 5h 与 weekly(7d) 两个桶，<=20% 判 crit 预警。
 */
function parseAgyUsagePayload(payload, nowMs = Date.now(), syncedAtMs = nowMs) {
  const empty = {
    ok: false,
    state: '等待同步',
    syncedAtMs: null,
    fiveHour: createEmptyQuotaWindow(),
    sevenDay: createEmptyQuotaWindow(),
  };
  if (!payload || typeof payload !== 'object') return empty;

  const groups =
    payload.command && payload.command.data && Array.isArray(payload.command.data.groups)
      ? payload.command.data.groups
      : (Array.isArray(payload.groups) ? payload.groups : null);
  if (!groups || !groups.length) return empty;

  const geminiGroup =
    groups.find((g) => g && typeof g.name === 'string' && /gemini/i.test(g.name)) ||
    groups[0];
  const buckets = geminiGroup && Array.isArray(geminiGroup.buckets) ? geminiGroup.buckets : [];

  const parseBucket = (bucket) => {
    if (!bucket || typeof bucket !== 'object') return createEmptyQuotaWindow();
    const frac = typeof bucket.remaining_fraction === 'number' && Number.isFinite(bucket.remaining_fraction)
      ? Math.max(0, Math.min(1, bucket.remaining_fraction))
      : null;
    const remainingPct = frac !== null ? Math.round(frac * 100) : null;
    const resetIso = typeof bucket.reset_time === 'string' ? bucket.reset_time : null;
    const level = frac === null
      ? 'muted'
      : (frac <= AGY_QUOTA_CRIT_REMAINING ? 'crit' : 'ok');
    return {
      remainingPct,
      resetIso,
      resetText: formatIsoCompactReset(resetIso, nowMs),
      level,
    };
  };

  const b5 = buckets.find((b) => b && (b.window === '5h' || /5h/i.test(String(b.id || ''))));
  const b7 = buckets.find((b) => b && (b.window === 'weekly' || b.window === '7d' || /week|7d/i.test(String(b.id || ''))));
  const fiveHour = parseBucket(b5);
  const sevenDay = parseBucket(b7);
  const hasData = fiveHour.remainingPct !== null || sevenDay.remainingPct !== null;

  return {
    ok: hasData,
    state: hasData ? '已同步' : '等待同步',
    syncedAtMs: hasData ? syncedAtMs : null,
    fiveHour,
    sevenDay,
  };
}

// ==================== ANTIGRAVITY ACTIVITY TRACKER ====================

class AntigravityActivityTracker {
  constructor({
    onEvent,
    onStateChange,
    onStopComplete,
    nowFn = () => Date.now(),
    staleTimeoutMs = DEFAULT_STALE_SESSION_MS,
  } = {}) {
    this.onEvent = onEvent || (() => {});
    this.onStateChange = onStateChange || (() => {});
    this.onStopComplete = onStopComplete || (() => {});
    this.nowFn = nowFn;
    this.staleTimeoutMs = staleTimeoutMs;

    this.sessions = new Map();
    this.lastFinishedAtMs = 0;
    this.lastModel = null;
  }

  ingestEvent(rec) {
    if (!rec || typeof rec !== 'object') return;
    const eventName = String(rec.event || '');
    const now = Number.isFinite(rec.ts) ? rec.ts : this.nowFn();
    const cid = typeof rec.cid === 'string' && rec.cid ? rec.cid : '__default__';
    const mappedModel = mapAntigravityModel(rec.model);

    if (eventName === 'SessionStart') {
      if (mappedModel) this.lastModel = mappedModel;
      return;
    }

    const wasActive = this.sessions.size > 0;

    if (eventName === 'PreInvocation') {
      let sess = this.sessions.get(cid);
      if (!sess) {
        sess = {
          cid,
          startedAtMs: now,
          lastEventMs: now,
          phase: 'thinking',
          model: mappedModel || this.lastModel || 'AGY',
          toolSteps: 0,
          invocations: 1,
          lastTool: '',
        };
        this.sessions.set(cid, sess);
      } else {
        sess.lastEventMs = now;
        // 多步工具链期间保持连贯 working 踩奶态，避免每步 PreInvocation 闪回 thinking
        if (sess.toolSteps === 0) {
          sess.phase = 'thinking';
        }
        sess.invocations += 1;
        if (mappedModel) sess.model = mappedModel;
      }
      if (mappedModel) this.lastModel = mappedModel;

      if (!wasActive) {
        this.onEvent({
          type: 'agent-started',
          model: sess.model,
        });
      }
      this.onStateChange();
      return;
    }

    if (eventName === 'PostToolUse' || eventName === 'PostInvocation') {
      let sess = this.sessions.get(cid);
      if (!sess) {
        sess = {
          cid,
          startedAtMs: now,
          lastEventMs: now,
          phase: 'working',
          model: mappedModel || this.lastModel || 'AGY',
          toolSteps: 0,
          invocations: 1,
          lastTool: '',
        };
        this.sessions.set(cid, sess);
      } else {
        sess.lastEventMs = now;
        sess.phase = 'working';
        if (mappedModel) sess.model = mappedModel;
      }
      if (eventName === 'PostToolUse') {
        sess.toolSteps += 1;
        if (typeof rec.tool === 'string' && rec.tool) sess.lastTool = rec.tool;
      }
      if (mappedModel) this.lastModel = mappedModel;

      if (!wasActive) {
        this.onEvent({
          type: 'agent-started',
          model: sess.model,
        });
      }
      this.onStateChange();
      return;
    }

    if (eventName === 'Stop') {
      const sess = this.sessions.get(cid);
      this.sessions.delete(cid);
      this.lastFinishedAtMs = now;
      if (mappedModel) this.lastModel = mappedModel;

      const reason = String(rec.terminationReason || '');
      const isCancelled = reason === 'USER_CANCELED';
      const isError = reason === 'ERROR' || reason === 'MAX_TOKEN_BUDGET_EXCEEDED' || Boolean(rec.error);

      if (sess && !isCancelled) {
        const model = mappedModel || sess.model || this.lastModel || 'AGY';
        const durationSec = Math.max(0, (now - sess.startedAtMs) / 1000);
        const durationText = formatDurationCompact(durationSec);
        if (isError) {
          const outcome = reason === 'MAX_TOKEN_BUDGET_EXCEEDED' ? '达输出上限' : '执行异常';
          this.onEvent({
            type: 'agent-done',
            ok: false,
            level: 'crit',
            model,
            outcome,
            title: `${model} ${outcome}`,
            subtitle: `Antigravity · 用时 ${durationText}`,
            durationText,
          });
        } else if (durationSec >= 2.0 || sess.toolSteps > 0 || sess.invocations > 1) {
          const stepsPart = sess.toolSteps > 0 ? `${sess.toolSteps} 步工具 · ` : '';
          this.onEvent({
            type: 'agent-done',
            ok: true,
            level: 'ok',
            model,
            outcome: '任务完成',
            title: `${model} 任务完成`,
            subtitle: `${stepsPart}用时 ${durationText}`,
            durationText,
          });
        }
      }

      if (this.sessions.size === 0) {
        this.onStopComplete();
      }
      this.onStateChange();
    }
  }

  pruneStale(now = this.nowFn()) {
    let changed = false;
    for (const [cid, sess] of this.sessions.entries()) {
      if (now - sess.lastEventMs >= this.staleTimeoutMs) {
        this.sessions.delete(cid);
        changed = true;
      }
    }
    if (changed) this.onStateChange();
    return changed;
  }

  getLiveMeta() {
    if (this.sessions.size === 0) {
      return {
        active: false,
        count: 0,
        model: this.lastModel,
        phase: null,
        startedAtMs: null,
        toolSteps: 0,
        lastFinishedAtMs: this.lastFinishedAtMs,
      };
    }

    let primary = null;
    let totalTools = 0;
    let anyWorking = false;
    for (const sess of this.sessions.values()) {
      totalTools += sess.toolSteps;
      if (sess.phase === 'working') anyWorking = true;
      if (!primary || sess.startedAtMs < primary.startedAtMs) {
        primary = sess;
      }
    }

    return {
      active: true,
      count: this.sessions.size,
      model: primary.model || 'AGY',
      phase: anyWorking ? 'working' : 'thinking',
      startedAtMs: primary.startedAtMs,
      toolSteps: totalTools,
      lastFinishedAtMs: this.lastFinishedAtMs,
    };
  }
}

// ==================== PROCESS GATE, WINDOW FOCUS & SAFE CLI QUOTA FETCHER ====================

/**
 * 进程安全门控：
 * 仅在 Antigravity 桌面端进程确实运行时才允许调用 `agy` 查询额度，
 * 避免无桌面会话时触发无效登录/令牌碰撞。
 */
function checkAntigravityProcessGate() {
  if (process.platform !== 'win32') return Promise.resolve({ safe: false, running: false, reason: 'non-win32' });
  const psScript = `
$agyProc = Get-Process -ErrorAction SilentlyContinue | Where-Object { $_.ProcessName -match '^Antigravity$' } | Select-Object -First 1
if (-not $agyProc) { Write-Output 'GATE=NO_APP'; exit 0 }
Write-Output 'GATE=OK'
`;
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
      { windowsHide: true, timeout: 4000 },
      (err, stdout) => {
        if (err) {
          resolve({ safe: false, running: false, reason: 'probe-error' });
          return;
        }
        const out = String(stdout || '');
        if (out.includes('GATE=OK')) resolve({ safe: true, running: true, reason: 'ok' });
        else resolve({ safe: false, running: false, reason: 'app-not-running' });
      }
    );
  });
}

function focusAntigravityWindow() {
  if (process.platform !== 'win32') return Promise.resolve({ focused: false });
  const psScript = `
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public static class WinFocusAgyJoule {
  [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr hWnd);
  [DllImport("user32.dll")] public static extern bool AllowSetForegroundWindow(int dwProcessId);
}
"@
$target = Get-Process -ErrorAction SilentlyContinue |
  Where-Object { $_.ProcessName -match '^Antigravity$' -and $_.MainWindowHandle -ne 0 } |
  Select-Object -First 1
if ($target) {
  $h = $target.MainWindowHandle
  [WinFocusAgyJoule]::AllowSetForegroundWindow(-1) | Out-Null
  if ([WinFocusAgyJoule]::IsIconic($h)) { [WinFocusAgyJoule]::ShowWindow($h, 9) | Out-Null }
  [WinFocusAgyJoule]::BringWindowToTop($h) | Out-Null
  [WinFocusAgyJoule]::SetForegroundWindow($h) | Out-Null
  Write-Output 'FOCUSED=1'
} else {
  Write-Output 'FOCUSED=0'
}
`;
  return new Promise((resolve) => {
    execFile(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-WindowStyle', 'Hidden', '-Command', psScript],
      { windowsHide: true, timeout: 2500 },
      (err, stdout) => {
        if (err) {
          resolve({ focused: false });
          return;
        }
        resolve({ focused: String(stdout || '').includes('FOCUSED=1') });
      }
    );
  });
}

function resolveAgyExecutable() {
  const localApp = (process.env.LOCALAPPDATA || '').trim();
  if (localApp) {
    const candidate = path.join(localApp, 'agy', 'bin', 'agy.exe');
    try {
      if (fs.statSync(candidate).isFile()) return candidate;
    } catch (_err) {
      // 回退到 PATH
    }
  }
  return 'agy';
}

function queryAgyUsageCli(timeoutMs = 18000) {
  const exe = resolveAgyExecutable();
  return new Promise((resolve) => {
    execFile(
      exe,
      ['-p', '/usage', '--output-format', 'json'],
      { windowsHide: true, timeout: timeoutMs, maxBuffer: 1024 * 1024 },
      (err, stdout) => {
        if (err) {
          resolve({ ok: false, body: null });
          return;
        }
        const text = String(stdout || '').trim();
        const jsonStart = text.indexOf('{');
        if (jsonStart < 0) {
          resolve({ ok: false, body: null });
          return;
        }
        try {
          resolve({ ok: true, body: JSON.parse(text.slice(jsonStart)) });
        } catch (_parseErr) {
          resolve({ ok: false, body: null });
        }
      }
    );
  });
}

// ==================== ANTIGRAVITY PROVIDER ====================

class AntigravityProvider {
  constructor({ onUpdate, onEvent, eventsPath, cachePath } = {}) {
    this.id = 'antigravity';
    this.displayName = 'Antigravity';
    this.brandColor = '#9B85E0';

    this.onUpdate = onUpdate || (() => {});
    this.onEvent = onEvent || (() => {});

    this.running = false;
    this.eventsPath = eventsPath || getAgyEventsPath();
    this.cachePath = cachePath || getAgyQuotaCachePath();
    this.fileOffset = 0;
    this.lineRemainder = '';
    this.pollTimer = null;
    this.quotaTimer = null;
    this.appProbeTimer = null;
    this.stopRefreshTimer = null;
    this.startupQuotaTimer = null;
    this.watcher = null;

    this.appRunning = null;
    this.quotaSyncing = false;
    this.lastQuotaSyncAttemptMs = 0;
    this.lastQuotaSuccessMs = 0;
    this.lastManualRefreshMs = 0;
    this.rawQuotaPayload = null;
    this.quota = parseAgyUsagePayload(null);

    this.tracker = new AntigravityActivityTracker({
      onEvent: (evt) => this.onEvent(evt),
      onStateChange: () => this.onUpdate(),
      onStopComplete: () => this.schedulePostStopQuotaRefresh(),
    });
  }

  setCallbacks({ onUpdate, onEvent } = {}) {
    if (typeof onUpdate === 'function') this.onUpdate = onUpdate;
    if (typeof onEvent === 'function') this.onEvent = onEvent;
  }

  start() {
    if (this.running) return;
    this.running = true;

    this.loadQuotaCache();
    this.initEventCursor();
    this.startEventWatcher();

    this.pollTimer = setInterval(() => {
      this.drainNewEvents();
      this.tracker.pruneStale();
    }, 800);

    // 轻量探测 Antigravity 进程在线态
    this.probeAppRunning();
    this.appProbeTimer = setInterval(() => {
      this.probeAppRunning();
    }, APP_PROBE_INTERVAL_MS);

    // 若缓存较旧（>5分钟）或无缓存，2.5 秒后走安全门控同步一次
    const cacheAgeMs = this.lastQuotaSuccessMs ? Date.now() - this.lastQuotaSuccessMs : Infinity;
    if (cacheAgeMs > 5 * 60 * 1000) {
      this.startupQuotaTimer = setTimeout(() => {
        this.startupQuotaTimer = null;
        this.syncQuota({ trigger: 'startup' });
      }, 2500);
    }

    this.quotaTimer = setInterval(() => {
      this.syncQuota({ trigger: 'periodic' });
    }, DEFAULT_QUOTA_INTERVAL_MS);
  }

  stop() {
    this.running = false;
    if (this.pollTimer) clearInterval(this.pollTimer);
    if (this.quotaTimer) clearInterval(this.quotaTimer);
    if (this.appProbeTimer) clearInterval(this.appProbeTimer);
    if (this.stopRefreshTimer) clearTimeout(this.stopRefreshTimer);
    if (this.startupQuotaTimer) clearTimeout(this.startupQuotaTimer);
    if (this.watcher) {
      try {
        this.watcher.close();
      } catch (_err) {
        // ignore
      }
    }
    this.pollTimer = null;
    this.quotaTimer = null;
    this.appProbeTimer = null;
    this.stopRefreshTimer = null;
    this.startupQuotaTimer = null;
    this.watcher = null;
  }

  async probeAppRunning() {
    if (!this.running) return;
    const gate = await checkAntigravityProcessGate();
    if (!this.running) return;
    if (this.appRunning !== gate.running) {
      this.appRunning = gate.running;
      this.onUpdate();
    }
  }

  loadQuotaCache() {
    try {
      const raw = fs.readFileSync(this.cachePath, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && parsed.payload && Number.isFinite(parsed.syncedAtMs)) {
        const q = parseAgyUsagePayload(parsed.payload, Date.now(), parsed.syncedAtMs);
        if (q.ok) {
          this.rawQuotaPayload = parsed.payload;
          this.lastQuotaSuccessMs = parsed.syncedAtMs;
          this.quota = q;
        }
      }
    } catch (_err) {
      // 无缓存或损坏则静默忽略
    }
  }

  saveQuotaCache(payload, syncedAtMs) {
    try {
      fs.mkdirSync(path.dirname(this.cachePath), { recursive: true });
      const tmp = `${this.cachePath}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify({ syncedAtMs, payload }), 'utf8');
      fs.renameSync(tmp, this.cachePath);
    } catch (_err) {
      // 忽略缓存落盘失败
    }
  }

  initEventCursor() {
    try {
      const stat = fs.statSync(this.eventsPath);
      this.fileOffset = stat.isFile() ? stat.size : 0;
    } catch (_err) {
      this.fileOffset = 0;
    }
  }

  startEventWatcher() {
    try {
      const dir = path.dirname(this.eventsPath);
      const base = path.basename(this.eventsPath).toLowerCase();
      fs.mkdirSync(dir, { recursive: true });
      this.watcher = fs.watch(dir, (_evtType, fileName) => {
        if (!this.running) return;
        if (!fileName || String(fileName).toLowerCase() === base) {
          this.drainNewEvents();
        }
      });
      this.watcher.on('error', () => {});
    } catch (_err) {
      // 仅依赖 800ms 轮询兜底
    }
  }

  drainNewEvents() {
    let stat;
    try {
      stat = fs.statSync(this.eventsPath);
    } catch (_err) {
      return;
    }
    if (!stat.isFile()) return;
    if (stat.size < this.fileOffset) {
      this.fileOffset = 0;
      this.lineRemainder = '';
    }
    if (stat.size === this.fileOffset) return;

    const toRead = Math.min(stat.size - this.fileOffset, 128 * 1024);
    let chunk = '';
    try {
      const fd = fs.openSync(this.eventsPath, 'r');
      try {
        const buf = Buffer.alloc(toRead);
        const bytesRead = fs.readSync(fd, buf, 0, toRead, this.fileOffset);
        this.fileOffset += bytesRead;
        chunk = buf.slice(0, bytesRead).toString('utf8');
      } finally {
        fs.closeSync(fd);
      }
    } catch (_err) {
      return;
    }

    const combined = this.lineRemainder + chunk;
    const lines = combined.split('\n');
    this.lineRemainder = lines.pop() || '';

    for (const rawLine of lines) {
      const trimmed = rawLine.trim();
      if (!trimmed) continue;
      try {
        const rec = JSON.parse(trimmed);
        // 收到真事件说明 Antigravity 一定在运行
        if (this.appRunning !== true) this.appRunning = true;
        this.tracker.ingestEvent(rec);
      } catch (_err) {
        // 忽略损坏行
      }
    }
  }

  schedulePostStopQuotaRefresh() {
    if (!this.running) return;
    if (this.stopRefreshTimer) clearTimeout(this.stopRefreshTimer);
    this.stopRefreshTimer = setTimeout(() => {
      this.stopRefreshTimer = null;
      const now = Date.now();
      if (now - this.lastQuotaSuccessMs < STOP_REFRESH_MIN_GAP_MS) return;
      this.syncQuota({ trigger: 'post-stop' });
    }, STOP_REFRESH_DELAY_MS);
  }

  requestManualQuotaRefresh() {
    const now = Date.now();
    if (this.quotaSyncing) return { accepted: false, reason: 'syncing' };
    if (now - this.lastManualRefreshMs < MANUAL_REFRESH_COOLDOWN_MS) {
      return { accepted: false, reason: 'cooldown' };
    }
    this.lastManualRefreshMs = now;
    this.syncQuota({ trigger: 'manual' });
    return { accepted: true, reason: 'ok' };
  }

  async syncQuota({ trigger = 'periodic' } = {}) {
    if (!this.running || this.quotaSyncing) return;
    const now = Date.now();
    if (trigger !== 'manual' && now - this.lastQuotaSyncAttemptMs < 30 * 1000) return;

    // 门控前置标记 syncing，彻底消除「同步中 ↔ 旧时间」文字抽搐
    this.quotaSyncing = true;
    this.lastQuotaSyncAttemptMs = now;
    this.onUpdate();

    try {
      const gate = await checkAntigravityProcessGate();
      if (!this.running) return;
      this.appRunning = gate.running;
      if (!gate.safe) {
        return;
      }

      const res = await queryAgyUsageCli();
      if (!this.running) return;
      if (res.ok && res.body) {
        const syncedAt = Date.now();
        const parsed = parseAgyUsagePayload(res.body, syncedAt, syncedAt);
        if (parsed.ok) {
          this.rawQuotaPayload = res.body;
          this.lastQuotaSuccessMs = syncedAt;
          this.quota = parsed;
          this.saveQuotaCache(res.body, syncedAt);
        }
      }
    } finally {
      this.quotaSyncing = false;
      if (this.running) this.onUpdate();
    }
  }

  focusAppWindow() {
    return focusAntigravityWindow();
  }

  getSnapshot(nowMs = Date.now()) {
    const live = this.tracker.getLiveMeta();
    const quotaBase = this.rawQuotaPayload
      ? parseAgyUsagePayload(this.rawQuotaPayload, nowMs, this.lastQuotaSuccessMs)
      : this.quota;

    return {
      id: this.id,
      displayName: this.displayName,
      brandColor: this.brandColor,
      appRunning: this.appRunning,
      ...live,
      quota: {
        ...quotaBase,
        syncing: this.quotaSyncing,
        syncAgeText: this.quotaSyncing
          ? '同步中'
          : formatSyncAge(quotaBase.syncedAtMs, nowMs),
      },
    };
  }
}

module.exports = {
  AGY_QUOTA_CRIT_REMAINING,
  AntigravityActivityTracker,
  AntigravityProvider,
  mapAntigravityModel,
  formatIsoCompactReset,
  formatSyncAge,
  formatDurationCompact,
  parseAgyUsagePayload,
  getAgyEventsPath,
  getAgyQuotaCachePath,
  focusAntigravityWindow,
};

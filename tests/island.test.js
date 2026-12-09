'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const { sanitizeSettings, loadSettings, saveSettings } = require('../src/settings');
const { ProviderHub } = require('../src/provider-hub');
const {
  AntigravityActivityTracker,
  mapAntigravityModel,
  formatIsoCompactReset,
  formatSyncAge,
  parseAgyUsagePayload,
} = require('../src/providers/antigravity');
const {
  HOOK_NAMESPACE,
  getHookStatus,
  installHook,
  uninstallHook,
  autoInstallHookIfSafe,
} = require('../src/hooks/hook-installer');
const { readTailModelFromTranscript, appendEventRecord } = require('../src/hooks/agy-hook');

function makeTempDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

test('mapAntigravityModel 精准映射具体型号并过滤 auto', () => {
  assert.equal(mapAntigravityModel('gemini-4-neon-high'), 'Neon');
  assert.equal(mapAntigravityModel('Gemini 4 Hydrogen (Medium)'), 'Hydrogen');
  assert.equal(mapAntigravityModel('gemini-4-carbon-low'), 'Carbon');
  assert.equal(mapAntigravityModel('gemini-2.5-flash'), 'Flash 2.5');
  assert.equal(mapAntigravityModel('claude-opus-4-6'), 'Opus 4.6');
  assert.equal(mapAntigravityModel('auto'), null);
  assert.equal(mapAntigravityModel(''), null);
});

test('parseAgyUsagePayload 提取 Gemini 5h/7d 额度并正确判定 <=20% 柔红预警', () => {
  const now = Date.parse('2026-12-10T00:00:00.000Z');
  const payload = {
    command: {
      data: {
        groups: [
          {
            name: 'Gemini Models',
            buckets: [
              { window: '5h', remaining_fraction: 0.18, reset_time: '2026-12-10T02:53:00.000Z' },
              { window: 'weekly', remaining_fraction: 0.84, reset_time: '2026-12-15T14:00:00.000Z' },
            ],
          },
          {
            name: 'Third-Party Models',
            buckets: [
              { window: '5h', remaining_fraction: 0.50, reset_time: '2026-12-10T01:00:00.000Z' },
            ],
          },
        ],
      },
    },
  };

  const parsed = parseAgyUsagePayload(payload, now, now);
  assert.equal(parsed.ok, true);
  assert.equal(parsed.fiveHour.remainingPct, 18);
  assert.equal(parsed.fiveHour.level, 'crit');
  assert.equal(parsed.fiveHour.resetText, '2时53分后');
  assert.equal(parsed.sevenDay.remainingPct, 84);
  assert.equal(parsed.sevenDay.level, 'ok');
  assert.equal(parsed.sevenDay.resetText, '5天14时后');
});

test('formatSyncAge 与 formatIsoCompactReset 覆盖边界文本', () => {
  const base = Date.parse('2026-12-10T00:00:00.000Z');
  assert.equal(formatSyncAge(null, base), '未同步');
  assert.equal(formatSyncAge(base - 15_000, base), '刚刚');
  assert.equal(formatSyncAge(base - 5 * 60_000, base), '5分钟前');
  assert.equal(formatSyncAge(base - 2 * 3600_000, base), '2小时前');
  assert.equal(formatIsoCompactReset('2026-12-09T23:59:00.000Z', base), '即将重置');
  assert.equal(formatIsoCompactReset('2026-12-10T00:25:00.000Z', base), '25分钟后');
});

test('AntigravityActivityTracker 多步工具链保持踩奶不闪回 thinking，支持并发与完成通知', () => {
  let clock = 1_000_000;
  const events = [];
  let stopCompletedCount = 0;

  const tracker = new AntigravityActivityTracker({
    nowFn: () => clock,
    onEvent: (e) => events.push(e),
    onStopComplete: () => { stopCompletedCount += 1; },
  });

  tracker.ingestEvent({ ts: clock, event: 'PreInvocation', cid: 'c1', model: 'gemini-4-neon-high' });
  let meta = tracker.getLiveMeta();
  assert.equal(meta.active, true);
  assert.equal(meta.model, 'Neon');
  assert.equal(meta.phase, 'thinking');
  assert.equal(events.length, 1);
  assert.equal(events[0].type, 'agent-started');

  clock += 1200;
  tracker.ingestEvent({ ts: clock, event: 'PostToolUse', cid: 'c1', tool: 'read_file' });
  meta = tracker.getLiveMeta();
  assert.equal(meta.phase, 'working');
  assert.equal(meta.toolSteps, 1);

  // 多步工具链再次 PreInvocation 时应保持 working 不闪回 thinking
  clock += 800;
  tracker.ingestEvent({ ts: clock, event: 'PreInvocation', cid: 'c1' });
  meta = tracker.getLiveMeta();
  assert.equal(meta.phase, 'working');

  // 第二个并发会话进入
  clock += 500;
  tracker.ingestEvent({ ts: clock, event: 'PreInvocation', cid: 'c2', model: 'gemini-4-hydrogen-medium' });
  meta = tracker.getLiveMeta();
  assert.equal(meta.count, 2);

  // 取消 c2 不发完成通知
  clock += 1000;
  tracker.ingestEvent({ ts: clock, event: 'Stop', cid: 'c2', terminationReason: 'USER_CANCELED' });
  assert.equal(tracker.getLiveMeta().count, 1);
  assert.equal(events.length, 1);
  assert.equal(stopCompletedCount, 0);

  // 正常完成 c1 触发完成通知 + 额度防抖刷新钩子
  clock += 2500;
  tracker.ingestEvent({ ts: clock, event: 'Stop', cid: 'c1', terminationReason: 'COMPLETED' });
  assert.equal(tracker.getLiveMeta().active, false);
  assert.equal(stopCompletedCount, 1);
  assert.equal(events.length, 2);
  assert.equal(events[1].type, 'agent-done');
  assert.equal(events[1].ok, true);
  assert.equal(events[1].title, 'Neon 任务完成');
  assert.match(events[1].subtitle, /1 步工具/);
});

test('AntigravityActivityTracker 异常结束触发 crit 通知且自动清理过期会话', () => {
  let clock = 2_000_000;
  const events = [];
  const tracker = new AntigravityActivityTracker({
    nowFn: () => clock,
    staleTimeoutMs: 5000,
    onEvent: (e) => events.push(e),
  });

  tracker.ingestEvent({ ts: clock, event: 'PreInvocation', cid: 'err1', model: 'gemini-4-carbon-high' });
  clock += 3000;
  tracker.ingestEvent({ ts: clock, event: 'Stop', cid: 'err1', terminationReason: 'MAX_TOKEN_BUDGET_EXCEEDED' });
  assert.equal(events[1].ok, false);
  assert.equal(events[1].level, 'crit');
  assert.equal(events[1].title, 'Carbon 达输出上限');

  tracker.ingestEvent({ ts: clock, event: 'PreInvocation', cid: 'stale1', model: 'gemini-4-neon-high' });
  clock += 6000;
  assert.equal(tracker.pruneStale(clock), true);
  assert.equal(tracker.getLiveMeta().active, false);
});

test('hook-installer 原子安全挂载、完整保留其他配置、共存保护与无损卸载', () => {
  const tmpRoot = makeTempDir('aij-hook-test-');
  const dataDir = path.join(tmpRoot, 'data');
  const hooksPath = path.join(tmpRoot, 'hooks.json');
  const sourceDir = path.join(__dirname, '..', 'src', 'hooks');

  try {
    // 1. 模拟已存在 orca-status 与 apple-dynamic-island 共存
    const initialHooks = {
      'orca-status': { Stop: [{ type: 'command', command: 'C:/orca/stop.cmd', timeout: 10 }] },
      'apple-dynamic-island': { Stop: [{ type: 'command', command: 'D:/old/agy-hook.cmd', timeout: 5 }] },
    };
    fs.writeFileSync(hooksPath, JSON.stringify(initialHooks, null, 2), 'utf8');

    // 共存保护：检测到 apple-dynamic-island 时 autoInstallHookIfSafe 必须跳过，绝不擅动 hooks.json
    const autoSkip = autoInstallHookIfSafe({ hooksPath, dataDir, sourceDir });
    assert.equal(autoSkip.action, 'skipped');
    assert.equal(autoSkip.reason, 'coexist-guard');
    assert.deepEqual(JSON.parse(fs.readFileSync(hooksPath, 'utf8')), initialHooks);

    // 2. 手动调用 installHook：只新增 antigravity-island-joule，完整保留旧配置且生成 .bak 备份
    const inst = installHook({ hooksPath, dataDir, sourceDir });
    assert.equal(inst.ok, true);
    assert.equal(fs.existsSync(`${hooksPath}.bak`), true);

    const afterInstall = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
    assert.deepEqual(afterInstall['orca-status'], initialHooks['orca-status']);
    assert.deepEqual(afterInstall['apple-dynamic-island'], initialHooks['apple-dynamic-island']);
    assert.ok(afterInstall[HOOK_NAMESPACE]);
    assert.equal(afterInstall[HOOK_NAMESPACE].PreToolUse, undefined); // 绝不挂载 PreToolUse
    assert.ok(fs.existsSync(path.join(dataDir, 'hooks', 'agy-hook.js')));
    assert.ok(fs.existsSync(path.join(dataDir, 'hooks', 'agy-hook.cmd')));

    const st = getHookStatus({ hooksPath, dataDir });
    assert.equal(st.installed, true);
    assert.equal(st.healthy, true);

    // 3. 安全卸载：只移除自己的 key，旧配置纹丝不动
    const uninst = uninstallHook({ hooksPath });
    assert.equal(uninst.ok, true);
    assert.equal(uninst.removed, true);
    const afterUninstall = JSON.parse(fs.readFileSync(hooksPath, 'utf8'));
    assert.equal(afterUninstall[HOOK_NAMESPACE], undefined);
    assert.deepEqual(afterUninstall['orca-status'], initialHooks['orca-status']);
    assert.deepEqual(afterUninstall['apple-dynamic-island'], initialHooks['apple-dynamic-island']);

    // 4. 干净的新用户环境（无旧岛共存）：autoInstallHookIfSafe 应自动开箱即用挂载
    const cleanHooksPath = path.join(tmpRoot, 'clean-hooks.json');
    const autoOk = autoInstallHookIfSafe({ hooksPath: cleanHooksPath, dataDir, sourceDir });
    assert.equal(autoOk.action, 'installed');
    assert.equal(autoOk.status.installed, true);
    assert.equal(autoOk.status.healthy, true);
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('agy-hook 尾部 transcript 模型解析与事件追加落盘', () => {
  const tmpRoot = makeTempDir('aij-agy-hook-');
  try {
    const transcript = path.join(tmpRoot, 'transcript.jsonl');
    fs.writeFileSync(
      transcript,
      `${JSON.stringify({ type: 'meta', model: 'gemini-4-neon-high' })}\n${JSON.stringify({ type: 'msg' })}\n`,
      'utf8'
    );
    assert.equal(readTailModelFromTranscript(transcript), 'gemini-4-neon-high');

    const evPath = path.join(tmpRoot, 'agy-events.jsonl');
    appendEventRecord(evPath, { ts: 123, event: 'PreInvocation', model: 'Neon' });
    const lines = fs.readFileSync(evPath, 'utf8').trim().split('\n');
    assert.equal(lines.length, 1);
    assert.equal(JSON.parse(lines[0]).model, 'Neon');
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

test('settings 原子持久化与 ProviderHub 统一快照汇聚', () => {
  const tmpRoot = makeTempDir('aij-set-');
  try {
    const setPath = path.join(tmpRoot, 'settings.json');
    const saved = saveSettings({ formMode: 'notch', autoHide: false, soundOnDone: false }, setPath);
    assert.equal(saved.formMode, 'notch');
    assert.equal(saved.autoHide, false);
    assert.equal(saved.soundOnDone, false);
    assert.equal(saved.notifyOnDone, true);

    const loaded = loadSettings(setPath);
    assert.deepEqual(loaded, saved);
    assert.equal(sanitizeSettings({ formMode: 'invalid' }).formMode, 'float');

    let latest = null;
    const mockProvider = {
      id: 'antigravity',
      setCallbacks(cbs) { this._cbs = cbs; },
      start() {},
      stop() {},
      getSnapshot() { return { id: 'antigravity', active: true, model: 'Neon' }; },
      requestManualQuotaRefresh() { return { accepted: true, reason: 'ok' }; },
    };
    const hub = new ProviderHub({
      providers: [mockProvider],
      onUpdate: (snap) => { latest = snap; },
    });
    hub.setHookStatusProvider(() => ({ installed: true, healthy: true }));
    hub.start();
    assert.equal(latest.anyActive, true);
    assert.equal(latest.primary.model, 'Neon');
    assert.equal(latest.hook.healthy, true);
    assert.equal(hub.refreshQuota().accepted, true);
    hub.stop();
  } finally {
    fs.rmSync(tmpRoot, { recursive: true, force: true });
  }
});

'use strict';

/**
 * 统一 AI Provider 适配器契约（为未来扩展 Claude / Codex / Gemini / DeepSeek 等预留）
 *
 * 每个 Provider 只需实现以下最小接口：
 * - id: string                     唯一标识（如 'antigravity'）
 * - displayName: string            展示名称（如 'Antigravity'）
 * - brandColor: string             品牌主色（如 '#9B85E0'）
 * - start() / stop()               启停监控循环
 * - getSnapshot(nowMs)             返回标准 ProviderSnapshot
 * - requestManualQuotaRefresh()    手动触发低频安全额度刷新
 * - focusAppWindow()               一键切回该 AI 客户端窗口
 */

function createEmptyQuotaWindow() {
  return {
    remainingPct: null,
    resetIso: null,
    resetText: null,
    level: 'muted',
  };
}

function createEmptyProviderSnapshot({ id, displayName, brandColor }) {
  return {
    id,
    displayName,
    brandColor,
    appRunning: null, // boolean | null (null=尚未探测)
    active: false,
    count: 0,
    model: null,
    phase: null,      // 'thinking' | 'working' | null
    startedAtMs: null,
    toolSteps: 0,
    lastFinishedAtMs: 0,
    quota: {
      ok: false,
      state: '等待同步',
      syncedAtMs: null,
      syncing: false,
      syncAgeText: '未同步',
      fiveHour: createEmptyQuotaWindow(),
      sevenDay: createEmptyQuotaWindow(),
    },
  };
}

module.exports = {
  createEmptyQuotaWindow,
  createEmptyProviderSnapshot,
};

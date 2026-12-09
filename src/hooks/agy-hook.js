'use strict';

// 轻量只读旁路 Hook（仅挂接 SessionStart / PreInvocation / PostToolUse / PostInvocation / Stop）
// 绝不拦截或修改权限策略，任何异常静默放行，确保毫秒级返回、零阻塞 Antigravity。
const fs = require('fs');
const os = require('os');
const path = require('path');

function getEventsPath() {
  const override = (process.env.AIJ_AGY_EVENTS_PATH || '').trim();
  if (override) return override;
  const dataDir = (process.env.AIJ_DATA_DIR || '').trim();
  if (dataDir) return path.join(dataDir, 'agy-events.jsonl');
  const localApp = (process.env.LOCALAPPDATA || '').trim();
  if (localApp) return path.join(localApp, 'AntigravityIslandJoule', 'agy-events.jsonl');
  return path.join(os.tmpdir(), 'antigravity-island-joule-agy-events.jsonl');
}

function readTailModelFromTranscript(transcriptPath) {
  if (!transcriptPath || typeof transcriptPath !== 'string') return '';
  try {
    const stat = fs.statSync(transcriptPath);
    if (!stat.isFile() || stat.size <= 0) return '';
    const maxBytes = 16 * 1024;
    const offset = Math.max(0, stat.size - maxBytes);
    const fd = fs.openSync(transcriptPath, 'r');
    try {
      const buf = Buffer.alloc(stat.size - offset);
      fs.readSync(fd, buf, 0, buf.length, offset);
      const lines = buf.toString('utf8').split('\n');
      for (let i = lines.length - 1; i >= 0; i--) {
        const line = lines[i].trim();
        if (!line || !line.includes('"model"')) continue;
        try {
          const obj = JSON.parse(line);
          if (obj && typeof obj.model === 'string' && obj.model.trim()) {
            return obj.model.trim();
          }
        } catch (_err) {
          // 跳过可能被截断的首行
        }
      }
    } finally {
      fs.closeSync(fd);
    }
  } catch (_err) {
    // 忽略读取异常
  }
  return '';
}

function appendEventRecord(eventsPath, record) {
  const dir = path.dirname(eventsPath);
  fs.mkdirSync(dir, { recursive: true });
  const line = `${JSON.stringify(record)}\n`;
  fs.appendFileSync(eventsPath, line, 'utf8');

  // 超过 96 KB 时轻量裁剪，仅保留最近 80 条，避免磁盘膨胀
  try {
    const stat = fs.statSync(eventsPath);
    if (stat.size > 96 * 1024) {
      const text = fs.readFileSync(eventsPath, 'utf8');
      const lines = text.split('\n').filter(Boolean);
      const kept = lines.slice(-80).join('\n') + '\n';
      fs.writeFileSync(eventsPath, kept, 'utf8');
    }
  } catch (_err) {
    // 忽略裁剪竞争
  }
}

function writeHookResponse(eventName) {
  if (eventName === 'Stop') {
    process.stdout.write('{"decision":""}\n');
  } else {
    process.stdout.write('{}\n');
  }
}

function main() {
  let raw = '';
  try {
    raw = fs.readFileSync(0, 'utf8');
  } catch (_err) {
    writeHookResponse('');
    return;
  }

  let payload = null;
  try {
    payload = JSON.parse(raw);
  } catch (_err) {
    writeHookResponse('');
    return;
  }

  const eventName = payload && typeof payload.hookEventName === 'string' ? payload.hookEventName : '';
  try {
    if (eventName && eventName !== 'PreToolUse') {
      let model = payload && typeof payload.modelName === 'string' ? payload.modelName.trim() : '';
      if (!model || model.toLowerCase() === 'auto') {
        const fromLog = readTailModelFromTranscript(payload.transcriptPath);
        if (fromLog) model = fromLog;
      }

      const record = {
        ts: Date.now(),
        event: eventName,
        cid: typeof payload.conversationId === 'string' ? payload.conversationId : '',
        model,
        invocationNum: Number.isInteger(payload.invocationNum) ? payload.invocationNum : null,
        stepIdx: Number.isInteger(payload.stepIdx) ? payload.stepIdx : null,
        tool: payload.toolCall && typeof payload.toolCall.name === 'string' ? payload.toolCall.name : '',
        terminationReason: typeof payload.terminationReason === 'string' ? payload.terminationReason : '',
        fullyIdle: typeof payload.fullyIdle === 'boolean' ? payload.fullyIdle : null,
        error: typeof payload.error === 'string' && payload.error ? payload.error.slice(0, 120) : '',
      };
      appendEventRecord(getEventsPath(), record);
    }
  } catch (_err) {
    // 旁路只读记录失败绝不影响主流程
  }

  writeHookResponse(eventName);
}

if (require.main === module) {
  main();
}

module.exports = {
  getEventsPath,
  readTailModelFromTranscript,
  appendEventRecord,
};

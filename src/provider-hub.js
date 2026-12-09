'use strict';

/**
 * ProviderHub：多 AI 适配器统一汇聚层。
 * 当前 Antigravity 专用版只注册 AntigravityProvider；
 * 未来接入 Claude / Codex / DeepSeek 时，只需在此注册新适配器即可平滑扩展。
 */
class ProviderHub {
  constructor({ providers = [], onUpdate, onEvent } = {}) {
    this.providers = new Map();
    this.primaryId = null;
    this.onUpdate = onUpdate || (() => {});
    this.onEvent = onEvent || (() => {});
    this.running = false;
    this.hookStatusProvider = null;

    for (const p of providers) {
      this.register(p);
    }
  }

  register(provider) {
    if (!provider || !provider.id) return;
    this.providers.set(provider.id, provider);
    if (!this.primaryId) this.primaryId = provider.id;

    if (typeof provider.setCallbacks === 'function') {
      provider.setCallbacks({
        onUpdate: () => this.emitSnapshot(),
        onEvent: (evt) => this.onEvent({ providerId: provider.id, ...evt }),
      });
    }
  }

  setHookStatusProvider(fn) {
    this.hookStatusProvider = typeof fn === 'function' ? fn : null;
  }

  getProvider(id = this.primaryId) {
    return this.providers.get(id) || null;
  }

  start() {
    if (this.running) return;
    this.running = true;
    for (const p of this.providers.values()) {
      if (typeof p.start === 'function') p.start();
    }
    this.emitSnapshot();
  }

  stop() {
    if (!this.running) return;
    this.running = false;
    for (const p of this.providers.values()) {
      if (typeof p.stop === 'function') p.stop();
    }
  }

  refreshQuota(providerId = this.primaryId) {
    const p = this.getProvider(providerId);
    if (!p || typeof p.requestManualQuotaRefresh !== 'function') {
      return { accepted: false, reason: 'not-supported' };
    }
    return p.requestManualQuotaRefresh();
  }

  focusWindow(providerId = this.primaryId) {
    const p = this.getProvider(providerId);
    if (!p || typeof p.focusAppWindow !== 'function') {
      return Promise.resolve({ focused: false });
    }
    return p.focusAppWindow();
  }

  getSnapshot(nowMs = Date.now()) {
    const providersObj = {};
    let primary = null;
    let anyActive = false;

    for (const [id, p] of this.providers.entries()) {
      const snap = typeof p.getSnapshot === 'function' ? p.getSnapshot(nowMs) : null;
      if (snap) {
        providersObj[id] = snap;
        if (id === this.primaryId) primary = snap;
        if (snap.active) anyActive = true;
      }
    }

    const hookStatus = this.hookStatusProvider ? this.hookStatusProvider() : null;

    return {
      ts: nowMs,
      primaryId: this.primaryId,
      anyActive,
      primary,
      providers: providersObj,
      hook: hookStatus,
    };
  }

  emitSnapshot() {
    if (!this.running) return;
    this.onUpdate(this.getSnapshot(Date.now()));
  }
}

module.exports = {
  ProviderHub,
};

'use strict';

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('islandBridge', {
  setInteractive(flag) {
    ipcRenderer.send('island:set-hit', Boolean(flag));
  },
  reportUiState(state) {
    ipcRenderer.send('island:ui-state', state);
  },
  updateSettings(patch) {
    ipcRenderer.send('island:update-settings', patch);
  },
  focusAntigravityWindow() {
    return ipcRenderer.invoke('island:focus-provider', 'antigravity');
  },
  refreshQuota() {
    return ipcRenderer.invoke('island:refresh-quota', 'antigravity');
  },
  toggleHook(enable) {
    return ipcRenderer.invoke('island:toggle-hook', Boolean(enable));
  },
  getCustomSound(slot) {
    return ipcRenderer.invoke('island:get-sound', slot);
  },
  getMeta() {
    return ipcRenderer.invoke('island:get-meta');
  },
  quit() {
    ipcRenderer.send('island:quit');
  },
  onSnapshot(cb) {
    ipcRenderer.on('island:snapshot', (_e, snapshot) => cb(snapshot));
  },
  onSettings(cb) {
    ipcRenderer.on('island:settings', (_e, settings) => cb(settings));
  },
  onEvent(cb) {
    ipcRenderer.on('island:event', (_e, evt) => cb(evt));
  },
  onCommand(cb) {
    ipcRenderer.on('island:command', (_e, payload) => cb(payload));
  },
});

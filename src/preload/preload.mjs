// Authored as ESM, shipped as CommonJS: Electron cannot load an ESM preload
// into a sandboxed renderer, so `npm run build` bundles this to
// dist/preload/preload.cjs. It holds no logic and never exposes ipcRenderer.
import { contextBridge, ipcRenderer } from 'electron';
import { API, MENU_COMMANDS, MENU_EVENT } from '../shared/channels.mjs';

const pos = { platform: process.platform };
for (const [group, methods] of Object.entries(API)) {
  pos[group] = {};
  for (const method of methods) {
    const channel = `${group}.${method}`;
    pos[group][method] = (payload) => ipcRenderer.invoke(channel, payload);
  }
}

/** Subscribes to native menu commands. Returns an unsubscribe function. */
pos.onMenuCommand = (callback) => {
  const listener = (_event, command) => {
    if (MENU_COMMANDS.includes(command)) callback(command);
  };
  ipcRenderer.on(MENU_EVENT, listener);
  return () => ipcRenderer.removeListener(MENU_EVENT, listener);
};

contextBridge.exposeInMainWorld('pos', pos);

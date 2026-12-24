import { join } from 'node:path';
import { BrowserWindow } from 'electron';

const PRELOAD = join(import.meta.dirname, '../../dist/preload/preload.cjs');

// Both platforms draw their own window controls over our header: traffic
// lights on macOS, minimise/maximise/close on Windows.
const TITLE_BAR = process.platform === 'darwin'
  ? { titleBarStyle: 'hiddenInset', trafficLightPosition: { x: 18, y: 18 } }
  : { titleBarStyle: 'hidden', titleBarOverlay: { color: '#f4f7f7', symbolColor: '#17302e', height: 40 } };

export function createMainWindow({ url, isPackaged }) {
  const window = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 1080,
    minHeight: 700,
    show: false,
    backgroundColor: '#f4f7f7',
    ...TITLE_BAR,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      webviewTag: false,
      spellcheck: false,
      devTools: !isPackaged,
    },
  });
  window.once('ready-to-show', () => window.show());
  window.loadURL(url);
  return window;
}

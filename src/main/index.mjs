import { join } from 'node:path';
import { app, BrowserWindow, dialog, ipcMain, nativeTheme } from 'electron';
import { openDatabase } from '../db/driver.mjs';
import { migrate } from '../db/migrate.mjs';
import { createStore } from '../db/repositories/index.mjs';
import { seed } from '../db/seed.mjs';
import { createHandlers, createSession } from './ipc/handlers.mjs';
import { registerIpc } from './ipc/registry.mjs';
import { installMenu } from './menu.mjs';
import { createPhotos } from './photos.mjs';
import { createReceipts } from './receipts.mjs';
import { lockDownWebContents, registerAppScheme, serveApp } from './security/harden.mjs';
import { APP_ORIGIN, isTrustedSender, originOf } from './security/policy.mjs';
import { createServices } from './services/index.mjs';
import { createMainWindow } from './window.mjs';

// The dev server is only ever honoured in an unpackaged build.
const devServerUrl = app.isPackaged ? undefined : process.env.POS_DEV_SERVER_URL;
const rendererUrl = devServerUrl ?? `${APP_ORIGIN}/`;

let mainWindow = null;
let db = null;

function openMainWindow() {
  mainWindow = createMainWindow({ url: rendererUrl, isPackaged: app.isPackaged });
  mainWindow.on('closed', () => { mainWindow = null; });
}

function start() {
  nativeTheme.themeSource = 'light';

  db = openDatabase(join(app.getPath('userData'), 'pos.db'));
  migrate(db);
  seed(db);

  const services = createServices({ store: createStore(db) });
  const session = createSession(services.auth.byId);
  const getWindow = () => mainWindow;
  serveApp({ root: join(app.getAppPath(), 'dist', 'renderer'), loadPhoto: services.catalog.photo });
  registerIpc({
    ipcMain,
    session,
    handlers: createHandlers({
      services,
      session,
      receipts: createReceipts({ getWindow }),
      photos: createPhotos({ catalog: services.catalog, getWindow }),
    }),
    isTrustedSender: (event) => isTrustedSender(event, mainWindow?.webContents, originOf(rendererUrl)),
  });

  installMenu({ getWindow, isPackaged: app.isPackaged });
  openMainWindow();
}

// A second instance would be a second writer to the same drawer.
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  // Must match appId so Windows groups the taskbar icon with its shortcut.
  app.setAppUserModelId('com.example.konbini-pos');
  app.enableSandbox();
  registerAppScheme();
  lockDownWebContents();

  app.on('second-instance', () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
  app.on('activate', () => {
    if (db && BrowserWindow.getAllWindows().length === 0) openMainWindow();
  });
  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit();
  });
  // Closing checkpoints the WAL back into pos.db.
  app.on('will-quit', () => db?.close());

  app.whenReady().then(start).catch((error) => {
    console.error(error);
    dialog.showErrorBox('Konbini POS could not start', 'The register database could not be opened. No data was changed.');
    app.exit(1);
  });
}

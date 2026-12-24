import { Menu } from 'electron';
import { MENU_EVENT } from '../shared/channels.mjs';

/**
 * Native menu. Its accelerators are the app's keyboard shortcuts. Windows hides
 * the menu bar under the custom title bar, but the accelerators still work.
 */
export function installMenu({ getWindow, isPackaged }) {
  const isMac = process.platform === 'darwin';
  const command = (label, name, accelerator) => ({
    id: name,
    label,
    accelerator,
    click: () => getWindow()?.webContents.send(MENU_EVENT, name),
  });

  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      ...(isMac ? [{ role: 'appMenu' }] : []),
      {
        label: 'Register',
        submenu: [
          command('Find Product…', 'search', 'CmdOrCtrl+K'),
          command('Take Payment…', 'pay', 'CmdOrCtrl+Return'),
          command('Clear Cart', 'clear', 'CmdOrCtrl+Shift+Backspace'),
          { type: 'separator' },
          command('Lock Register', 'lock', 'CmdOrCtrl+L'),
          { type: 'separator' },
          { role: isMac ? 'close' : 'quit' },
        ],
      },
      { role: 'editMenu' },
      {
        label: 'View',
        submenu: [
          command('Dashboard', 'dashboard', 'CmdOrCtrl+1'),
          command('Checkout', 'checkout', 'CmdOrCtrl+2'),
          command('Sales', 'sales', 'CmdOrCtrl+3'),
          command('Inventory', 'inventory', 'CmdOrCtrl+4'),
          command('Shift', 'shift', 'CmdOrCtrl+5'),
          { type: 'separator' },
          { role: 'togglefullscreen' },
          ...(isPackaged ? [] : [{ role: 'reload' }, { role: 'toggleDevTools' }]),
        ],
      },
      { role: 'windowMenu' },
    ]),
  );
}

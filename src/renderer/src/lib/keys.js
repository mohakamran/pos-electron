export const isMac = window.pos.platform === 'darwin';

/** The platform's main shortcut key: Command on macOS, Control on Windows. */
export const hasMod = (event) => (isMac ? event.metaKey : event.ctrlKey);

const MAC_KEYS = { Enter: '↩', Backspace: '⌫' };
export const shortcut = (key) => (isMac ? `⌘${MAC_KEYS[key] ?? key}` : `Ctrl+${key}`);

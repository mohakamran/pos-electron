// The complete renderer-callable surface: window.pos.<group>.<method>(payload).
// Preload exposes exactly this, and main refuses to start unless every entry
// has a schema and an access rule. Kept free of imports so preload stays tiny.
export const API = Object.freeze({
  auth: ['users', 'current', 'login', 'logout'],
  catalog: ['meta', 'lookup', 'search', 'list', 'save', 'adjustStock', 'movements', 'choosePhoto', 'removePhoto'],
  sales: ['checkout', 'list', 'get', 'quoteRefund', 'refund', 'void'],
  shifts: ['current', 'open', 'close'],
  reports: ['dashboard'],
  receipts: ['print', 'exportPdf'],
});

export const CHANNELS = Object.freeze(
  Object.entries(API).flatMap(([group, methods]) => methods.map((method) => `${group}.${method}`)),
);

/** The only main-to-renderer event. */
export const MENU_EVENT = 'menu.command';
export const MENU_COMMANDS = Object.freeze([
  'search', 'pay', 'clear', 'lock', 'dashboard', 'checkout', 'sales', 'inventory', 'shift',
]);

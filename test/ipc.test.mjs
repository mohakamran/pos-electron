import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createHandlers, createSession } from '../src/main/ipc/handlers.mjs';
import { registerIpc } from '../src/main/ipc/registry.mjs';
import { CSP, isAllowedExternalUrl, isTrustedSender } from '../src/main/security/policy.mjs';
import { receiptHtml } from '../src/main/receipt-html.mjs';
import { CHANNELS } from '../src/shared/channels.mjs';
import { createRegister } from './helpers.mjs';

let pos, session, call, log, trusted;
beforeEach(() => {
  pos = createRegister();
  session = createSession(pos.services.auth.byId);
  log = vi.fn();
  trusted = true;
  const channels = new Map();
  registerIpc({
    ipcMain: { handle: (name, fn) => channels.set(name, fn) },
    handlers: createHandlers({ services: pos.services, session, receipts: {}, photos: { choose: vi.fn() } }),
    isTrustedSender: () => trusted,
    session,
    log,
  });
  call = (channel, payload) => channels.get(channel)({}, payload);
});

describe('IPC pipeline', () => {
  it('refuses untrusted senders before anything else', async () => {
    trusted = false;
    for (const channel of CHANNELS) expect((await call(channel)).error.code).toBe('FORBIDDEN_SENDER');
  });

  it('exposes only sign-in channels to a signed-out renderer', async () => {
    const open = [];
    for (const channel of CHANNELS) {
      if ((await call(channel)).error?.code !== 'UNAUTHENTICATED') open.push(channel);
    }
    expect(open).toEqual(['auth.users', 'auth.current', 'auth.login', 'auth.logout']);
  });

  it('keeps manager actions from cashiers', async () => {
    session.start(pos.cashier.id);
    const blocked = [];
    for (const channel of CHANNELS) {
      if ((await call(channel)).error?.code === 'FORBIDDEN') blocked.push(channel);
      if (channel === 'auth.logout') session.start(pos.cashier.id);
    }
    expect(blocked).toEqual(['catalog.save', 'catalog.adjustStock', 'catalog.choosePhoto', 'catalog.removePhoto', 'sales.quoteRefund', 'sales.refund', 'sales.void']);
  });

  it('drops the session as soon as the user is deactivated', async () => {
    session.start(pos.cashier.id);
    pos.db.prepare('UPDATE users SET is_active = 0 WHERE id = ?').run(pos.cashier.id);
    expect((await call('sales.list', { limit: 1, beforeId: null })).error.code).toBe('UNAUTHENTICATED');
  });

  it('rejects malformed payloads', async () => {
    session.start(pos.manager.id);
    const good = pos.request([['RB-001', 1]]);
    const bad = [
      { ...good, clientTxnUuid: 'nope' },
      { ...good, expectedTotalMinor: 162.5 },
      { ...good, lines: [] },
      { ...good, lines: [{ ...good.lines[0], qty: -1 }] },
      { ...good, lines: [{ ...good.lines[0], unitPriceMinor: 1 }] },
      { ...good, tenders: [{ method: 'cash', amountMinor: Number.NaN }] },
      { ...good, extra: true },
      null,
    ];
    for (const payload of bad) expect((await call('sales.checkout', payload)).error.code).toBe('VALIDATION');
    expect((await call('sales.checkout', good)).ok).toBe(true);
  });

  it('never leaks internals', async () => {
    session.start(pos.cashier.id);
    pos.db.exec('DROP TABLE audit_log; DROP TABLE product_barcodes');
    const result = await call('catalog.lookup', { code: '20000000' });
    expect(result).toEqual({ ok: false, error: { code: 'INTERNAL', message: 'Something went wrong. Nothing was saved.' } });
    expect(log).toHaveBeenCalledOnce();
  });

  it('will not start with a channel missing its rules', () => {
    expect(() => registerIpc({ ipcMain: { handle() {} }, handlers: {}, session })).toThrow(/needs a handler/);
  });
});

describe('policy', () => {
  const mainFrame = { url: 'app://pos/index.html' };
  const contents = { mainFrame };
  const check = (event) => isTrustedSender(event, contents, 'app://pos');

  it('trusts only the main frame on the app origin', () => {
    expect(check({ sender: contents, senderFrame: mainFrame })).toBe(true);
    expect(check({ sender: contents, senderFrame: { url: 'app://pos/' } })).toBe(false); // iframe
    expect(check({ sender: {}, senderFrame: mainFrame })).toBe(false); // other window
    expect(check({ sender: contents, senderFrame: null })).toBe(false); // destroyed frame
    for (const url of ['https://evil.example/', 'app://evil/', 'app://pos.evil/']) {
      const frame = { url };
      const navigated = { mainFrame: frame };
      expect(isTrustedSender({ sender: navigated, senderFrame: frame }, navigated, 'app://pos')).toBe(false);
    }
  });

  it('opens only allow-listed https links', () => {
    expect(isAllowedExternalUrl('https://www.sqlite.org/wal.html')).toBe(true);
    for (const url of [
      'http://www.sqlite.org/', 'https://www.sqlite.org.evil.example/', 'https://www.sqlite.org@evil.example/',
      'https://user@www.sqlite.org/', 'file:///etc/passwd', 'javascript:alert(1)', 'not a url',
    ]) expect(isAllowedExternalUrl(url)).toBe(false);
  });

  it('has a CSP without unsafe sources', () => {
    expect(CSP).toContain("default-src 'self'");
    expect(CSP).not.toMatch(/unsafe-|\*|https?:/);
  });

  it('keeps hardened window flags', () => {
    const source = readFileSync(new URL('../src/main/window.mjs', import.meta.url), 'utf8');
    for (const flag of ['contextIsolation: true', 'nodeIntegration: false', 'sandbox: true', 'webSecurity: true']) {
      expect(source).toContain(flag);
    }
  });

  it('escapes product names in receipts', () => {
    pos.db.prepare('UPDATE products SET name = ? WHERE sku = ?').run('<img src=x onerror=1>', 'RB-001');
    const { sale } = pos.services.sales.checkout(pos.cashier, pos.request([['RB-001', 1]]));
    expect(receiptHtml(sale)).not.toContain('<img');
  });
});

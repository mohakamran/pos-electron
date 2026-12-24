// Drives the built app through a full shift in a throwaway profile.
// Run with `npm run test:e2e`. Set POS_E2E_SHOTS=<dir> to keep screenshots.
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { _electron } from 'playwright-core';
import { DEMO_USERS } from '../../src/db/seed.mjs';

const shots = process.env.POS_E2E_SHOTS;
if (shots) mkdirSync(shots, { recursive: true });
const pinOf = (role) => DEMO_USERS.find((u) => u.role === role).pin;

test('a full shift at the register', { timeout: 60_000 }, async (t) => {
  const profile = mkdtempSync(join(tmpdir(), 'pos-e2e-'));
  const app = await _electron.launch({ args: ['.', `--user-data-dir=${profile}`] });
  t.after(async () => {
    await app.close();
    rmSync(profile, { recursive: true, force: true, maxRetries: 10 });
  });
  const page = await app.firstWindow();
  page.setDefaultTimeout(3000);
  const problems = [];
  page.on('console', (m) => ['error', 'warning'].includes(m.type()) && problems.push(m.text()));
  page.on('pageerror', (e) => problems.push(e.message));

  const shot = async (name) => shots && page.screenshot({ path: join(shots, `${name}.png`) });
  const see = (text) => page.getByText(text).first().waitFor();
  const button = (name) => page.getByRole('button', { name });
  const menu = (id) => app.evaluate(({ Menu }, item) => Menu.getApplicationMenu().getMenuItemById(item).click(), id);
  const signIn = async (role) => {
    await page.getByRole('radio', { name: new RegExp(role, 'i') }).click();
    await page.getByLabel('PIN').fill(pinOf(role));
    await page.keyboard.press('Enter');
    await page.getByLabel('Scan or search').waitFor();
  };
  const scan = async (text) => {
    await page.getByLabel('Scan or search').fill(text);
    await page.keyboard.press('Enter');
  };

  // Each step builds on the last, so stop at the first failure.
  const step = async (name, run) => {
    try {
      await run();
      t.diagnostic(`ok: ${name}`);
    } catch (error) {
      await shot('failure');
      error.message = `${name}: ${error.message}`;
      throw error;
    }
  };

  await step('sign in and open a shift', async () => {
    await page.getByRole('radio', { name: /manager/i }).waitFor();
    await page.getByLabel('PIN').fill('0000');
    await page.keyboard.press('Enter');
    await see('That PIN is not right.');
    await shot('01-login');
    await signIn('cashier');
    await shot('02-checkout-empty');
    await button('Open a shift to sell').click();
    await page.getByLabel('Starting float').fill('30,000');
    await shot('03-open-shift');
    await page.keyboard.press('Enter');
    await see(/Shift open since/);
  });

  await step('scan, discount and split tender by keyboard', async () => {
    const barcode = await page.evaluate(async () =>
      (await window.pos.catalog.list()).data.find((p) => p.sku === 'RB-001').barcodes[0]);
    await scan(barcode);
    await scan('2*AL-001');
    await scan('dr-007');
    await scan('29999999999999');
    await see(/No product has barcode/);
    await scan('5*DR-007');
    await see(/Only 4 of Sports Drink/);
    await scan('melon');
    await see('Melon Pan');
    await page.keyboard.press('+');
    await page.keyboard.press('ControlOrMeta+d');
    await page.getByLabel(/Percent off/).fill('10');
    await page.keyboard.press('Enter');
    // 150 + 158 + (276 - 28) at 8%, 436 at 10%: 556 + 436 + 44 + 44
    await page.locator('.total').getByText('¥1,080').waitFor();
    await shot('04-cart');

    await menu('pay');
    await page.keyboard.press('ArrowDown');
    await page.getByLabel('Amount').fill('500');
    await page.keyboard.press('Enter');
    await see('Left to pay');
    await page.getByRole('radio', { name: 'Cash' }).click();
    await page.getByLabel('Amount').fill('1000');
    await button('Complete sale, ¥420 change').waitFor();
    await shot('05-payment');
    await page.getByLabel('Amount').press('Enter');
    await see('Sale complete');
    await page.locator('.pay-total').getByText('¥420').waitFor();
    await shot('06-receipt');
  });

  await step('export the receipt as PDF', async () => {
    const filePath = join(profile, 'receipt.pdf');
    await app.evaluate(({ dialog }, path) => {
      dialog.showSaveDialog = async () => ({ canceled: false, filePath: path });
    }, filePath);
    await button('Save PDF…').click();
    await button('Save PDF…').and(page.locator(':enabled')).waitFor();
    assert.equal(readFileSync(filePath).subarray(0, 5).toString(), '%PDF-');
    if (shots) {
      const { copyFileSync } = await import('node:fs');
      copyFileSync(filePath, join(shots, 'receipt.pdf'));
    }
    await button(/Next customer/).click();
    await see('No items yet');
    await menu('dashboard');
    await see('Top sellers today');
    await page.locator('.stat', { hasText: 'Net sales' }).getByText('¥1,080').waitFor();
    await shot('06b-dashboard');
  });

  await step('cashier cannot refund, manager can', async () => {
    await menu('sales');
    await see('Refunds and voids need a manager to sign in.');
    assert.equal(await button('Refund…').isDisabled(), true);
    const direct = await page.evaluate(() =>
      window.pos.sales.void({ clientTxnUuid: crypto.randomUUID(), saleId: 1, reason: 'x' }));
    assert.equal(direct.error.code, 'FORBIDDEN');

    await menu('lock');
    await signIn('manager');
    await menu('sales');
    await button('Refund…').click();
    await page.getByLabel('Quantity of Melon Pan to refund').fill('1');
    await page.getByLabel('Reason').fill('Damaged packaging');
    await see('Refund, tax included');
    await shot('07-refund');
    await button(/^Refund ¥/).click();
    await see(/Refund of R-000001/);
    await see('Part refunded');
    await shot('08-sales');
  });

  await step('adjust stock', async () => {
    await menu('inventory');
    await page.getByRole('radio', { name: /Low stock/ }).click();
    await shot('09-inventory');
    await page.getByRole('row', { name: /Face Masks/ }).getByRole('button', { name: 'Stock' }).click();
    await page.getByLabel('Quantity').fill('20');
    await see('Leaves 22');
    await shot('10-stock');
    await button('Save stock change').click();
    await page.getByRole('row', { name: /Face Masks/ }).waitFor({ state: 'detached' });
    await page.getByRole('radio', { name: 'All', exact: true }).click();
    await page.getByRole('row', { name: /Onigiri, Salmon/ }).getByRole('button', { name: 'Edit' }).click();
    await shot('11-product');
    await app.evaluate(({ dialog }, path) => {
      dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
    }, resolve('build/icon.png'));
    await button('Add photo…').click();
    const photo = page.getByRole('row', { name: /Onigiri, Salmon/ }).locator('img');
    await photo.waitFor();
    await page.waitForFunction((img) => img.complete && img.naturalWidth === 480, await photo.elementHandle());
  });

  await step('close the shift with a variance', async () => {
    await menu('shift');
    // 30,000 float + 580 cash sale; the refund went back to the card.
    await see('¥30,580');
    await page.getByLabel('Counted cash').fill('30500');
    await see('¥80 short');
    await shot('12-close-shift');
    await button('Close shift').click();
    await see('Variance');
    await button('Done').click();
    await see('No shift open');
  });

  assert.deepEqual(problems, []);

  // Last, because these probes log violations and leave Playwright waiting on
  // the navigation that the app blocks.
  await step('renderer is isolated and the CSP is live', async () => {
    const env = await page.evaluate(async () => ({
      node: typeof window.require + typeof window.process + typeof window.module,
      api: Object.keys(window.pos).sort(),
      // In a timer, because DevTools evaluation itself is exempt from the CSP.
      evalBlocked: await new Promise((resolve) => {
        setTimeout(() => { try { resolve(!Function('return true')()); } catch { resolve(true); } });
      }),
      fetchBlocked: await fetch('https://www.sqlite.org/').then(() => false, () => true),
      origin: location.origin,
    }));
    assert.deepEqual(env, {
      node: 'undefinedundefinedundefined',
      api: ['auth', 'catalog', 'onMenuCommand', 'platform', 'receipts', 'reports', 'sales', 'shifts'],
      evalBlocked: true,
      fetchBlocked: true,
      origin: 'app://pos',
    });
    const before = page.url();
    await page.evaluate(() => { location.href = 'https://www.sqlite.org/'; });
    await page.waitForTimeout(200);
    assert.equal(page.url(), before);
    const status = await page.evaluate(() => fetch('app://pos/..%2f..%2fpackage.json').then((r) => r.status));
    assert.equal(status, 404);
  });
});

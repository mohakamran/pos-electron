// Launches the packaged app from release/ and makes one sale. This covers what
// the source build cannot: asar integrity, fuses and the bundled SQLite binary.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as wait } from 'node:timers/promises';
import { chromium } from 'playwright-core';
import { DEMO_USERS } from '../../src/db/seed.mjs';

const PORT = 9377;
const EXECUTABLE = {
  darwin: 'release/mac-arm64/Konbini POS.app/Contents/MacOS/Konbini POS',
  win32: 'release/win-unpacked/Konbini POS.exe',
}[process.platform];

async function connect() {
  for (let attempt = 0; attempt < 60; attempt++) {
    try {
      const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
      const page = browser.contexts()[0]?.pages()[0];
      if (page) return page;
    } catch {
      // Not listening yet.
    }
    await wait(500);
  }
  throw new Error('The packaged app did not open a window');
}

test('the packaged app can make a sale', { timeout: 60_000 }, async (t) => {
  const profile = mkdtempSync(join(tmpdir(), 'pos-packaged-'));
  const child = spawn(EXECUTABLE, [`--user-data-dir=${profile}`, `--remote-debugging-port=${PORT}`], { stdio: 'ignore' });
  t.after(async () => {
    child.kill();
    await once(child, 'exit');
    rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  const page = await connect();
  page.setDefaultTimeout(10_000);
  await page.getByRole('radio', { name: /manager/i }).click();
  await page.getByLabel('PIN').fill(DEMO_USERS.find((u) => u.role === 'manager').pin);
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: 'Open a shift to sell' }).click();
  await page.getByLabel('Starting float').fill('5000');
  await page.keyboard.press('Enter');
  await page.getByText(/Shift open since/).waitFor();
  await page.getByLabel('Scan or search').fill('RB-001');
  await page.keyboard.press('Enter');
  await page.getByRole('button', { name: /^Pay/ }).click();
  await page.getByRole('button', { name: 'Complete sale' }).click();
  await page.getByText('Sale complete').waitFor();
  assert.ok(existsSync(join(profile, 'pos.db')));
});

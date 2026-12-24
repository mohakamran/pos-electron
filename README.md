<p align="center"><img src="docs/images/icon.png" width="96" alt=""></p>

# Konbini POS

A fast checkout register for convenience stores. It runs on macOS and Windows, works without an internet connection, and keeps everything in one SQLite file on the machine.

![Checkout screen](docs/images/checkout.png)

Scan or type an item, take cash, card or QR in any combination, and hand over the receipt. Managers get refunds, stock control and a view of the day.

> This is a demo. Card and QR payments are simulated, and the app never asks for card details.

## What it does

- **Checkout:** barcode, SKU and name lookup, line discounts, 8% and 10% tax, split payments, exact change, receipts to print or save as PDF
- **Inventory:** products, barcodes, photos, low-stock warnings, and a history of every stock change
- **Shifts:** opening float, expected against counted cash, and the difference on closing
- **Refunds and voids:** full or partial, always recorded as new entries, never by deleting a sale
- **Dashboard:** today's sales against the same time yesterday, top sellers, low stock

| Payment | Dashboard |
| --- | --- |
| ![Payment](docs/images/payment.png) | ![Dashboard](docs/images/dashboard.png) |
| **Sales and refunds** | **Inventory** |
| ![Sales](docs/images/sales.png) | ![Inventory](docs/images/inventory.png) |

## Download

Get the latest version from the [releases page](https://github.com/mohakamran/pos-electron/releases/latest): a `.dmg` for Macs with Apple silicon, or an `.exe` for Windows (`x64` suits most PCs).

The builds are not signed with a paid certificate, so macOS and Windows warn you the first time. The release notes explain how to open the app.

## Signing in

The app creates two demo users the first time it starts. The same PINs work in the installed builds and in development.

| User | Role | PIN | Can do |
| --- | --- | --- | --- |
| Aiko Tanaka | Manager | `2468` | Everything |
| Ren Sato | Cashier | `1357` | Sell, open and close shifts, view stock and sales |

Open a shift from the checkout screen before the first sale. Five wrong PINs lock a user out for a minute.

These PINs are public. Change them in [`src/db/seed.mjs`](src/db/seed.mjs) before the first launch if you plan to use this for real.

## Running from source

You need [Node.js](https://nodejs.org) 22 or later. Nothing has to be compiled.

```bash
git clone https://github.com/mohakamran/pos-electron.git
cd pos-electron
npm install
npm start
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Development mode with hot reload |
| `npm start` | Production build, run locally |
| `npm run check` | Lint and unit tests |
| `npm run test:e2e` | Drives the real app through a full shift |
| `npm run dist:mac` | `.dmg` and `.zip` for Apple silicon |
| `npm run dist:win` | Installers for Windows x64 and arm64 |
| `npm run test:packaged` | Launches the packaged app and makes a sale |
| `npm run dist:release` | Signed and notarized macOS build |

Packages are written to `release/`. Every push is also tested and packaged on macOS and Windows by [GitHub Actions](https://github.com/mohakamran/pos-electron/actions), and the installers are attached to each run.

## Tech stack

| Part | Choice | Why |
| --- | --- | --- |
| Desktop | Electron 45 | One codebase for macOS and Windows |
| Interface | React 19, Vite 8, plain CSS | Small bundle, no UI framework |
| Database | SQLite through better-sqlite3 13 | Synchronous transactions, and ready-made binaries for each platform |
| Validation | Zod 4 | Checks every message that crosses into the main process |
| PINs | Node `crypto` (scrypt) | No extra dependency |
| Tests | Vitest, Playwright, ESLint | Unit, concurrency and full-app tests |
| Packaging | electron-builder | `.dmg`, `.zip` and Windows installers |

The language is modern JavaScript (ES modules) throughout.

## How it fits together

```mermaid
flowchart LR
  UI["React screens"] -->|window.pos| P["Preload bridge"]
  P -->|IPC| R["Registry: sender, role, schema"]
  R --> S["Services"]
  S --> D["Repositories"]
  D --> DB[("SQLite")]
```

The interface has no access to Node, the disk or the database. It calls a fixed list of functions, and the main process checks each call before running it.

```
src/
  main/          main process: window, menu, security, IPC, services
  preload/       the window.pos bridge
  renderer/      React interface
  db/            driver, migrations, repositories, demo data
  shared/        pricing, money, error codes, schemas
test/            unit, concurrency and end-to-end tests
docs/            database, functions and security reference
```

More detail:

- [Database](docs/database.md): tables, indexes, migrations and notes for MySQL users
- [Functions](docs/functions.md): everything the interface can call, and the services behind it
- [Security](docs/security.md): controls, how they are tested, and known limits

## Keyboard

| Action | macOS | Windows |
| --- | --- | --- |
| Find a product | ⌘K | Ctrl+K |
| Take payment | ⌘↩ | Ctrl+Enter |
| Discount the selected line | ⌘D | Ctrl+D |
| Remove the selected line | ⌘⌫ | Ctrl+Backspace |
| Clear the order | ⇧⌘⌫ | Ctrl+Shift+Backspace |
| Switch screens | ⌘1 to ⌘5 | Ctrl+1 to Ctrl+5 |
| Lock the register | ⌘L | Ctrl+L |

With the search box empty, ↑ and ↓ choose a line, and + and − change its quantity. Type `3*DR-001` to add three at once.

## Rules it never breaks

**Money**
- Amounts are integers in minor units. Yen has none, so 1 is one yen. `CURRENCY` in `src/shared/money.mjs` sets this.
- Prices exclude tax. Tax is rounded half up, once per rate on the receipt, not per line.
- Main reads prices from the database. The renderer sends the total it showed, and main refuses the sale if that total is out of date.

**Transactions**
- Checkout, refunds, voids, stock changes and shift close each run in one `BEGIN IMMEDIATE` transaction. Any error rolls all of it back.
- Stock is checked and reduced by a single `UPDATE … WHERE stock_qty + delta >= 0`, with a `CHECK` constraint behind it.
- Each cart has a `client_txn_uuid`. Retrying the same request returns the original receipt. Reusing the key for a different request is refused.

**Ledger**
- Sales are never edited or deleted. Refunds and voids are linked rows with negative amounts, so `SUM()` is always net. Triggers block `UPDATE` and `DELETE`, even for raw SQL.
- Partial refunds are computed cumulatively, so they add up to exactly the original sale.
- Refunds go back to card, then QR, then cash, up to what each one paid.

## Signing the builds

**macOS.** `dist:mac` signs ad hoc, which runs on the Mac that built it. On another Mac, Gatekeeper blocks it. For distribution, install a "Developer ID Application" certificate, set `APPLE_API_KEY`, `APPLE_API_KEY_ID` and `APPLE_API_ISSUER`, change `appId`, and run `npm run dist:release`. The hardened runtime uses `build/entitlements.mac.plist`, which grants JIT only.

**Windows.** The installers are unsigned, so SmartScreen warns on first run. Add a code-signing certificate under `win.signtoolOptions` in `electron-builder.yml` before distributing.

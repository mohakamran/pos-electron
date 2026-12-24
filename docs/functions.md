# Functions

The interface calls these through `window.pos`. For example:

```js
const result = await window.pos.catalog.lookup({ code: 'DR-001' });
if (result.ok) console.log(result.data.name);
else console.log(result.error.code, result.error.message);
```

Every call returns `{ ok: true, data }` or `{ ok: false, error: { code, message, details } }`. Input shapes are defined in [`src/shared/schemas/index.mjs`](../src/shared/schemas/index.mjs), and unknown fields are rejected.

## Calls

### auth

| Function | Input | Who | What it does |
| --- | --- | --- | --- |
| `auth.users` | None | Anyone | Active staff for the sign-in screen |
| `auth.current` | None | Anyone | The signed-in user, or null |
| `auth.login` | `userId, pin` | Anyone | Signs in, or fails with `INVALID_PIN` or `LOCKED_OUT` |
| `auth.logout` | None | Anyone | Locks the register |

### catalog

| Function | Input | Who | What it does |
| --- | --- | --- | --- |
| `catalog.meta` | None | Signed in | Categories and tax rates |
| `catalog.lookup` | `code` | Signed in | Exact match on barcode, then SKU |
| `catalog.search` | `query, categoryId, limit` | Signed in | Products by name, SKU or barcode prefix |
| `catalog.list` | None | Signed in | Every product, including those not for sale |
| `catalog.save` | `id` (null to create) and product fields | Manager | Creates or updates a product |
| `catalog.adjustStock` | `productId, delta, reason, note` | Manager | Changes stock and records why |
| `catalog.movements` | `productId` | Signed in | Last 50 stock changes |
| `catalog.choosePhoto` | `productId` | Manager | Opens a file picker and stores a resized copy |
| `catalog.removePhoto` | `productId` | Manager | Goes back to the icon |

### sales

| Function | Input | Who | What it does |
| --- | --- | --- | --- |
| `sales.checkout` | `clientTxnUuid, expectedTotalMinor, lines, tenders` | Signed in | Records a sale and returns the receipt |
| `sales.list` | `limit, beforeId` | Signed in | Newest first, for paging |
| `sales.get` | `saleId` | Signed in | One full receipt |
| `sales.quoteRefund` | `saleId, lines` | Manager | What a refund would pay back, without saving |
| `sales.refund` | `clientTxnUuid, saleId, lines, restock, reason` | Manager | Refunds chosen quantities |
| `sales.void` | `clientTxnUuid, saleId, reason` | Manager | Reverses a whole sale from the current shift |

### shifts

| Function | Input | Who | What it does |
| --- | --- | --- | --- |
| `shifts.current` | None | Signed in | The open shift and its running totals, or null |
| `shifts.open` | `startingFloatMinor` | Signed in | Opens a shift |
| `shifts.close` | `shiftId, countedCashMinor, note` | Signed in | Closes it and records the variance |

### reports

| Function | Input | Who | What it does |
| --- | --- | --- | --- |
| `reports.dashboard` | None | Signed in | Today, the same period yesterday, and top sellers |

### receipts

| Function | Input | Who | What it does |
| --- | --- | --- | --- |
| `receipts.print` | `saleId` | Signed in | Opens the system print dialog |
| `receipts.exportPdf` | `saleId` | Signed in | Asks where to save, then writes a PDF |

`window.pos.onMenuCommand(callback)` reports native menu choices and returns a function that stops listening. `window.pos.platform` is `darwin` or `win32`.

## Error codes

| Code | Meaning |
| --- | --- |
| `VALIDATION` | The input has the wrong shape |
| `FORBIDDEN_SENDER` | The call did not come from the main window |
| `UNAUTHENTICATED` | Nobody is signed in |
| `FORBIDDEN` | A manager is needed |
| `INVALID_PIN` | Wrong PIN |
| `LOCKED_OUT` | Too many wrong PINs |
| `NOT_FOUND` | The product or receipt does not exist |
| `CONFLICT` | The SKU or barcode is already used |
| `NO_OPEN_SHIFT` | Open a shift first |
| `SHIFT_ALREADY_OPEN` | Only one shift can be open |
| `INSUFFICIENT_STOCK` | Not enough stock. Nothing was saved |
| `TOTAL_CHANGED` | A price changed since the cart was shown |
| `PAYMENT_MISMATCH` | Payments are short, or a card or QR payment is over |
| `IDEMPOTENCY_CONFLICT` | That transaction ID was used for a different request |
| `NOT_REFUNDABLE` | Already refunded, or not eligible |
| `INSUFFICIENT_DRAWER_CASH` | The drawer does not hold enough cash |
| `DB_BUSY` | The database stayed locked for 5 seconds |
| `INTERNAL` | Unexpected. Details go to the log, not the screen |

## Shared pricing functions

Used by both the interface, for its preview, and the main process, which has the final say.

| Function | File | What it does |
| --- | --- | --- |
| `mulDiv(a, b, divisor)` | `shared/money.mjs` | Exact integer multiply and divide, rounding half up |
| `formatMoney(minor)` | `shared/money.mjs` | Minor units to display text |
| `parseMoney(text)` | `shared/money.mjs` | Typed text to minor units, or null |
| `priceLine(line)` | `shared/pricing.mjs` | One line after its discount |
| `priceCart(items)` | `shared/pricing.mjs` | Lines, tax per rate, subtotal and total |
| `settleTenders(total, tenders)` | `shared/pricing.mjs` | Whether payments cover the total, and the change due |

## Adding a call

1. Add the name to `src/shared/channels.mjs`.
2. Add its schema to `src/shared/schemas/index.mjs`.
3. Add who may call it, and what it runs, to `src/main/ipc/handlers.mjs`.

The app refuses to start if any of the three is missing.

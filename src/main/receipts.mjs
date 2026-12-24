import { writeFile } from 'node:fs/promises';
import { BrowserWindow, dialog } from 'electron';
import { receiptNo } from '../shared/pricing.mjs';
import { receiptHtml } from './receipt-html.mjs';

const MM_PER_INCH = 25.4;

async function withReceiptWindow(sale, use) {
  const window = new BrowserWindow({
    show: false,
    width: 320,
    height: 800,
    webPreferences: {
      partition: 'receipts',
      javascript: false,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      devTools: false,
    },
  });
  try {
    await window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(receiptHtml(sale))}`);
    return await use(window.webContents);
  } finally {
    window.destroy();
  }
}

/** Continuous 80 mm roll: the page is made tall enough for the content. */
function renderPdf(sale) {
  const heightMm = 68 + sale.lines.length * 13 + sale.taxes.length * 5 + sale.payments.length * 9;
  return withReceiptWindow(sale, (contents) =>
    contents.printToPDF({
      printBackground: true,
      pageSize: { width: 80 / MM_PER_INCH, height: heightMm / MM_PER_INCH },
      margins: { top: 0, bottom: 0, left: 0, right: 0 },
    }),
  );
}

export function createReceipts({ getWindow }) {
  return {
    /** Opens the native print panel. Resolves to whether something was printed. */
    print: (sale) =>
      withReceiptWindow(
        sale,
        (contents) =>
          new Promise((resolve) => {
            contents.print({ silent: false }, (success) => resolve({ printed: success }));
          }),
      ),
    exportPdf: async (sale) => {
      const { canceled, filePath } = await dialog.showSaveDialog(getWindow(), {
        defaultPath: `${receiptNo(sale.id)}.pdf`,
        filters: [{ name: 'PDF', extensions: ['pdf'] }],
      });
      if (canceled || !filePath) return { saved: false };
      await writeFile(filePath, await renderPdf(sale));
      return { saved: true };
    },
  };
}

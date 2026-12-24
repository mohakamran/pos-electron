import { parentPort, workerData } from 'node:worker_threads';
import { createRegister } from './helpers.mjs';

const { filename, attempts, gate, sharedUuid } = workerData;
const pos = createRegister({ filename, openShift: false });
const requests = Array.from({ length: attempts }, () => {
  const request = pos.request([['AL-003', 1]]);
  return sharedUuid ? { ...request, clientTxnUuid: sharedUuid } : request;
});
parentPort.postMessage('ready');
Atomics.wait(new Int32Array(gate), 0, 0);

const outcomes = requests.map((request) => {
  try {
    return pos.services.sales.checkout(pos.cashier, request).replayed ? 'replayed' : 'sold';
  } catch (error) {
    return error.code ?? error.message;
  }
});
pos.db.close();
parentPort.postMessage(outcomes);

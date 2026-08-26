'use strict';

import { parentPort } from 'node:worker_threads';

const encoder = new TextEncoder();

parentPort.on('message', ([id, value, maxOutputBytes]) => {
  try {
    const json = JSON.stringify(value);
    const output = encoder.encode(json);
    if (maxOutputBytes > 0 && output.byteLength > maxOutputBytes) {
      parentPort.postMessage([id, 1, `JSON stringify output exceeds ${maxOutputBytes} bytes`]);
      return;
    }
    // TextEncoder creates an independently owned ArrayBuffer, safe to transfer.
    parentPort.postMessage([id, 0, output.buffer, output.byteLength], [output.buffer]);
  } catch (error) {
    parentPort.postMessage([id, 1, error?.message || String(error)]);
  }
});

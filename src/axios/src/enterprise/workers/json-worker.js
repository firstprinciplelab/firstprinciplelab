'use strict';

import { parentPort } from 'node:worker_threads';

parentPort.on('message', (message) => {
  const { id, operation, value } = message;
  try {
    const result = operation === 'parse'
      ? JSON.parse(Buffer.from(value).toString('utf8'))
      : JSON.stringify(value);
    parentPort.postMessage({ id, ok: true, result });
  } catch (error) {
    parentPort.postMessage({ id, ok: false, error: { name: error?.name, message: error?.message, stack: error?.stack } });
  }
});

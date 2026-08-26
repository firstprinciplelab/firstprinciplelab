'use strict';
import { parentPort } from 'node:worker_threads';

parentPort.on('message', (message) => {
  const { id, operation, payload, options } = message;
  try {
    if (operation === 'parse') {
      const bytes = new Uint8Array(payload);
      const text = new TextDecoder(options?.encoding || 'utf-8', { fatal: options?.fatal === true }).decode(bytes);
      const value = text.length ? JSON.parse(text) : null;
      parentPort.postMessage({ id, ok: true, value });
      return;
    }
    if (operation === 'stringify') {
      const value = JSON.stringify(payload, null, options?.spaces || 0);
      parentPort.postMessage({ id, ok: true, value });
      return;
    }
    throw new Error(`Unknown JSON worker operation: ${operation}`);
  } catch (error) {
    parentPort.postMessage({ id, ok: false, error: { name: error?.name || 'Error', message: error?.message || String(error), stack: error?.stack || null } });
  }
});

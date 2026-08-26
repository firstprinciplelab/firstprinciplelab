'use strict';
import { parentPort } from 'node:worker_threads';

parentPort.on('message', ([id, value, options]) => {
  try {
    const bigint = options?.bigint || 'error';
    const replacer = bigint === 'string'
      ? (_key, item) => typeof item === 'bigint' ? item.toString() : item
      : undefined;
    const output = JSON.stringify(value, replacer, options?.spaces || 0);
    parentPort.postMessage([id, 1, output]);
  } catch (error) {
    parentPort.postMessage([id, 0, error?.message || 'JSON serialization failed']);
  }
});

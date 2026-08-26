'use strict';

import { parentPort } from 'node:worker_threads';
import v8 from 'node:v8';

function exactTransfer(buffer) {
  const source = Buffer.isBuffer(buffer) ? buffer : Buffer.from(buffer);
  const copy = new Uint8Array(source.length);
  copy.set(source);
  return copy;
}

parentPort.on('message', (message) => {
  const { id, operation, codec, value, payload } = message || {};
  try {
    if (operation === 'encode') {
      let encoded;
      if (codec === 'json') encoded = Buffer.from(JSON.stringify(value), 'utf8');
      else if (codec === 'structured') encoded = v8.serialize(value);
      else throw new Error(`Unsupported cache worker codec [${codec}].`);
      const output = exactTransfer(encoded);
      parentPort.postMessage({ id, ok: true, payload: output.buffer }, [output.buffer]);
      return;
    }
    if (operation === 'decode') {
      const bytes = Buffer.from(payload);
      let decoded;
      if (codec === 'json') decoded = JSON.parse(bytes.toString('utf8'));
      else if (codec === 'structured') decoded = v8.deserialize(bytes);
      else throw new Error(`Unsupported cache worker codec [${codec}].`);
      parentPort.postMessage({ id, ok: true, value: decoded });
      return;
    }
    throw new Error(`Unsupported cache worker operation [${operation}].`);
  } catch (error) {
    parentPort.postMessage({
      id,
      ok: false,
      error: { name: error?.name || 'Error', message: error?.message || String(error), stack: error?.stack || null },
    });
  }
});

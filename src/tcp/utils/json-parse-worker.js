// src/tcp/utils/json-parse-worker.js
import { parentPort } from 'node:worker_threads';
import { Buffer } from 'node:buffer';

function parseFromArrayBuffer(ab, offset, length) {
  const s = Buffer.from(ab, offset, length).toString('utf-8');
  return s ? JSON.parse(s) : Object.create(null);
}

parentPort.on('message', (msg) => {
  // msg: [id, arrayBuffer, offset, length]
  const [id, ab, offset, length] = msg;

  try {
    const parsed = parseFromArrayBuffer(ab, offset, length);
    parentPort.postMessage([id, 0, parsed]); // 0 = ok
  } catch (e) {
    const errMsg = e && e.message ? e.message : String(e);
    parentPort.postMessage([id, 1, errMsg]); // 1 = error
  }
});

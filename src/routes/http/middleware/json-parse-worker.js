import { parentPort } from "node:worker_threads";
import { Buffer } from "node:buffer";

// Message format from main thread:
// [id, ArrayBuffer, byteOffset, byteLength]
//
// Response format:
// [id, 1, value] on success
// [id, 0, errorMessage] on failure

parentPort.on("message", (msg) => {
  const id = msg[0] >>> 0;

  try {
    const ab = msg[1];
    const off = msg[2] | 0;
    const len = msg[3] | 0;

    // Fast decode in worker thread
    const str = Buffer.from(ab, off, len).toString("utf8");
    const value = str ? JSON.parse(str) : Object.create(null);

    parentPort.postMessage([id, 1, value]);
  } catch (e) {
    parentPort.postMessage([id, 0, (e && e.message) ? e.message : "Invalid JSON"]);
  }
});



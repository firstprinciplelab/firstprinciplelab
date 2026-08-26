'use strict';

// src/hash/workers/hash-worker.js

import crypto from "crypto";
import { parentPort } from "worker_threads";

// hash-worker.js
// Offloads the CPU-bound pbkdf2Sync call into a Worker thread.
// moved import for { parentPort }// moved import for crypto

parentPort.on('message', ({ password, salt, iterations, keylen, digest }) => {
  const derived = crypto
    .pbkdf2Sync(password, salt, iterations, keylen, digest)
    .toString('hex');
  parentPort.postMessage(derived);
});

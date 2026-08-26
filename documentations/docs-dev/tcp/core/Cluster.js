'use strict';

// src/tcp/core/Cluster.js
import cluster from 'node:cluster';
import os from 'node:os';
import { EventEmitter } from 'node:events';

export const clusterIpc = new EventEmitter();

function isObj(x) {
  return !!x && typeof x === 'object' && !Array.isArray(x);
}

/**
 * Worker -> Primary -> Other workers fanout
 */
export function publishToCluster(msg) {
  if (!process.send) return false;

  const out = isObj(msg) ? { ...msg } : { cmd: 'UNKNOWN' };
  if (cluster.isWorker && cluster.worker) out.__fromWorkerId = cluster.worker.id;

  try {
    process.send(out);
    return true;
  } catch {
    return false;
  }
}

// Worker-side inbound fanout handler
if (process && typeof process.on === 'function') {
  process.on('message', (msg) => {
    if (!isObj(msg) || typeof msg.cmd !== 'string') return;
    clusterIpc.emit(msg.cmd, msg);
  });
}

/**
 * Start cluster.
 * - entryPointCallback runs in EACH worker.
 * - options.workers, options.respawn
 */
export function startCluster(entryPointCallback, options = {}) {
  const workers = Math.max(1, Number(options.workers || os.cpus().length));
  const respawn = options.respawn !== false;

  if (cluster.isPrimary) {
    const live = new Map(); // id -> worker

    const forkOne = () => {
      const w = cluster.fork(options.env || process.env);
      live.set(w.id, w);

      w.on('message', (msg) => {
        if (!isObj(msg) || typeof msg.cmd !== 'string') return;

        // Fan out to all OTHER workers
        for (const ww of live.values()) {
          if (!ww.isConnected()) continue;
          if (msg.__fromWorkerId && ww.id === msg.__fromWorkerId) continue;
          try { ww.send(msg); } catch {}
        }
      });

      w.on('exit', () => {
        live.delete(w.id);
        if (respawn) forkOne();
      });
    };

    for (let i = 0; i < workers; i++) forkOne();
    return;
  }

  // Worker
  entryPointCallback();
}

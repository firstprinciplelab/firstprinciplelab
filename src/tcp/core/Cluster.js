'use strict';

import cluster from 'node:cluster';
import os from 'node:os';
import { EventEmitter } from 'node:events';
import { TcpClusterError, TcpTimeoutError } from '../errors/TcpError.js';

function isObject(value) { return value !== null && typeof value === 'object' && !Array.isArray(value); }
function isTcpMessage(message) { return isObject(message) && typeof message.cmd === 'string' && (message.__rawnodeTcp === true || message.cmd.startsWith('TCP:')); }

let installed = false;
let processMessageHandler = null;

class ClusterIpcBus extends EventEmitter {
  on(event, listener) { installClusterIpc(); return super.on(event, listener); }
  addListener(event, listener) { installClusterIpc(); return super.addListener(event, listener); }
  once(event, listener) { installClusterIpc(); return super.once(event, listener); }
}

export const clusterIpc = new ClusterIpcBus();
clusterIpc.setMaxListeners(Math.max(64, Number(process.env.RAWNODE_TCP_CLUSTER_MAX_LISTENERS) || 1024));

export function installClusterIpc() {
  if (installed || typeof process?.on !== 'function') return false;
  installed = true;
  processMessageHandler = (message) => {
    if (!isTcpMessage(message)) return;
    clusterIpc.emit(message.cmd, message);
    clusterIpc.emit('*', message);
  };
  process.on('message', processMessageHandler);
  return true;
}

export function disposeClusterIpc() {
  if (!installed) return false;
  process.off('message', processMessageHandler);
  processMessageHandler = null;
  installed = false;
  return true;
}

export function clusterIpcStatus() {
  return { installed, listeners: clusterIpc.eventNames().reduce((sum, name) => sum + clusterIpc.listenerCount(name), 0), maxListeners: clusterIpc.getMaxListeners() };
}

export function publishToCluster(message, options = {}) {
  if (typeof process.send !== 'function') return false;
  const output = isObject(message) ? { ...message } : { cmd: 'TCP:UNKNOWN' };
  if (typeof output.cmd !== 'string' || !output.cmd.startsWith('TCP:')) output.cmd = `TCP:${String(output.cmd || 'UNKNOWN')}`;
  output.__rawnodeTcp = true;
  output.__namespace = output.__namespace || options.namespace || 'default';
  if (cluster.isWorker && cluster.worker) output.__fromWorkerId = cluster.worker.id;
  const maxBytes = Number(options.maxBytes) || 1024 * 1024;
  try {
    const bytes = Buffer.byteLength(JSON.stringify(output));
    if (bytes > maxBytes) return false;
    return process.send(output, options.sendHandle, options.sendOptions, options.callback) !== false;
  } catch { return false; }
}

function timeoutAfter(ms, message, options = {}) {
  return new Promise((_, reject) => {
    const timer = setTimeout(() => reject(new TcpTimeoutError(message, { code: options.code || 'TCP_CLUSTER_TIMEOUT' })), ms);
    if (options.unrefTimers) timer.unref?.();
    options.capture?.(timer);
  });
}

export function startCluster(entryPointCallback, options = {}) {
  if (typeof entryPointCallback !== 'function') throw new TypeError('startCluster requires an entry point callback');
  const workers = Math.max(1, Number(options.workers || os.availableParallelism?.() || os.cpus().length));
  const respawn = options.respawn !== false;
  const maxRestarts = Math.max(0, Number(options.maxRestarts) || 20);
  const restartWindowMs = Math.max(1000, Number(options.restartWindowMs) || 60_000);
  const backoffBaseMs = Math.max(0, Number(options.backoffBaseMs) || 100);
  const readyTimeoutMs = Math.max(1, Number(options.readyTimeoutMs) || 30_000);
  const drainTimeoutMs = Math.max(1, Number(options.drainTimeoutMs) || 15_000);
  const namespace = options.namespace || 'default';
  const unrefTimers = options.unrefTimers === true;

  if (cluster.isPrimary) {
    const live = new Map();
    const readyWorkers = new Set();
    const drainedWorkers = new Set();
    const restarts = [];
    let closing = false;
    let closePromise = null;

    const forkOne = (delayMs = 0) => {
      const perform = () => {
        if (closing) return;
        const worker = cluster.fork({ ...process.env, ...(options.env || {}), RAWNODE_TCP_CLUSTER_NAMESPACE: namespace });
        live.set(worker.id, worker);
        worker.on('message', (message) => {
          if (!isTcpMessage(message)) return;
          if (message.__namespace && message.__namespace !== namespace) return;
          if (message.cmd === 'TCP:WORKER_READY') {
            readyWorkers.add(worker.id);
            clusterIpc.emit('workerReady', { worker, message });
          }
          if (message.cmd === 'TCP:WORKER_DRAINED') {
            drainedWorkers.add(worker.id);
            clusterIpc.emit('workerDrained', { worker, message });
            try { worker.disconnect(); } catch {}
          }
          for (const peer of live.values()) {
            if (!peer.isConnected() || peer.id === worker.id) continue;
            try { peer.send({ ...message, __rawnodeTcp: true, __fromWorkerId: worker.id, __namespace: namespace }); } catch {}
          }
        });
        worker.on('exit', (code, signal) => {
          live.delete(worker.id);
          readyWorkers.delete(worker.id);
          drainedWorkers.delete(worker.id);
          clusterIpc.emit('workerExit', { workerId: worker.id, code, signal, intentional: closing || worker.exitedAfterDisconnect });
          if (closing || !respawn || worker.exitedAfterDisconnect) return;
          const now = Date.now();
          while (restarts.length && now - restarts[0] > restartWindowMs) restarts.shift();
          if (restarts.length >= maxRestarts) {
            clusterIpc.emit('crashLoop', { restarts: restarts.length, windowMs: restartWindowMs });
            return;
          }
          restarts.push(now);
          forkOne(Math.min(5000, backoffBaseMs * 2 ** Math.min(restarts.length, 6)));
        });
      };
      if (delayMs > 0) {
        const timer = setTimeout(perform, delayMs);
        if (unrefTimers) timer.unref?.();
      } else perform();
    };

    for (let index = 0; index < workers; index++) forkOne();

    const controller = {
      workers: live,
      readyWorkers,
      get size() { return live.size; },
      get readyCount() { return readyWorkers.size; },
      async ready({ timeoutMs = readyTimeoutMs } = {}) {
        if (readyWorkers.size >= workers) return controller;
        let timer = null;
        let onReady = null;
        const wait = new Promise((resolve) => {
          onReady = () => {
            if (readyWorkers.size < workers) return;
            resolve(controller);
          };
          clusterIpc.on('workerReady', onReady);
        });
        try { return await Promise.race([wait, timeoutAfter(timeoutMs, 'TCP cluster readiness timed out', { code: 'TCP_CLUSTER_READY_TIMEOUT', unrefTimers, capture: (value) => { timer = value; } })]); }
        finally { if (timer) clearTimeout(timer); if (onReady) clusterIpc.off('workerReady', onReady); }
      },
      broadcast(message) {
        let accepted = 0;
        for (const worker of live.values()) {
          try { if (worker.isConnected() && worker.send({ ...message, __rawnodeTcp: true, __namespace: namespace }) !== false) accepted++; } catch {}
        }
        return accepted;
      },
      close({ signal = 'SIGTERM', timeoutMs = drainTimeoutMs } = {}) {
        if (closePromise) return closePromise;
        closePromise = (async () => {
          closing = true;
          const targetIds = Array.from(live.keys());
          for (const worker of live.values()) {
            try { worker.send({ cmd: 'TCP:CLUSTER_DRAIN', __rawnodeTcp: true, __namespace: namespace }); } catch {}
          }
          const deadline = Date.now() + timeoutMs;
          while (live.size > 0 && Date.now() < deadline) {
            await new Promise((resolve) => {
              const timer = setTimeout(resolve, 25);
              if (unrefTimers) timer.unref?.();
            });
          }
          for (const worker of live.values()) {
            try { worker.process.kill(signal); } catch {}
          }
          return { requested: targetIds.length, drained: targetIds.filter((id) => drainedWorkers.has(id)).length, remaining: live.size };
        })();
        return closePromise;
      },
    };
    return controller;
  }

  installClusterIpc();
  let resource = null;
  let drainPromise = null;
  const onDrain = (message) => {
    if (message?.__namespace && message.__namespace !== namespace) return;
    if (drainPromise) return;
    drainPromise = (async () => {
      try { await resource?.close?.({ graceful: true, timeoutMs: drainTimeoutMs }); }
      catch (error) { clusterIpc.emit('workerError', error); }
      finally {
        publishToCluster({ cmd: 'TCP:WORKER_DRAINED', __namespace: namespace }, { namespace });
        try { process.disconnect?.(); } catch {}
        process.exitCode = 0;
      }
    })();
  };
  clusterIpc.on('TCP:CLUSTER_DRAIN', onDrain);

  Promise.resolve(entryPointCallback()).then((value) => {
    resource = value;
    publishToCluster({ cmd: 'TCP:WORKER_READY', __namespace: namespace }, { namespace });
  }).catch((error) => {
    clusterIpc.emit('workerError', error);
    process.exitCode = 1;
  });
  return null;
}

export function assertClusterPublish(accepted, options = {}) {
  if (accepted === false) throw new TcpClusterError('Cluster transport rejected the message', { code: 'TCP_CLUSTER_NOT_ADMITTED', meta: options });
  return accepted;
}

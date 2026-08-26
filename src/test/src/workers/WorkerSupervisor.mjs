'use strict';

import { Worker } from 'node:worker_threads';
import { performance } from 'node:perf_hooks';
import { serializeError, WorkerFailure } from '../runtime/errors.mjs';

const PROTOCOL_VERSION = 1;

function boundedAppend(current, chunk, limit) {
  const addition = Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk));
  const combined = Buffer.concat([Buffer.from(current), addition]);
  if (combined.length <= limit) return { text: combined.toString(), truncated: false };
  return { text: combined.subarray(combined.length - limit).toString(), truncated: true };
}


function workerConfiguration(config) {
  const rawnode = config.rawnode && typeof config.rawnode === 'object'
    ? {
        ...config.rawnode,
        application: typeof config.rawnode.application === 'function'
          ? null
          : config.rawnode.application,
      }
    : config.rawnode;

  const transferable = {
    ...config,
    // These lifecycle concerns are owned by the parent control plane.
    globalSetup: null,
    globalTeardown: null,
    plugins: [],
    projects: [],
    reporters: [],
    reporterOptions: {},
    rawnode,
  };

  try {
    return structuredClone(transferable);
  } catch (cause) {
    throw new WorkerFailure(
      'RawNode Test configuration contains a value that cannot be transferred to a worker. '
      + 'Move executable fixture/application setup into a setup module and reference it by path.',
      { cause },
    );
  }
}

function workerEnvironment(config) {
  const allowlist = config.security.envAllowlist;
  if (!Array.isArray(allowlist)) return { ...process.env, RAWNODE_TEST_WORKER: '1' };
  const env = { RAWNODE_TEST_WORKER: '1' };
  for (const key of allowlist) if (process.env[key] !== undefined) env[key] = process.env[key];
  for (const key of ['PATH', 'HOME', 'USERPROFILE', 'TMPDIR', 'TEMP', 'TMP', 'NODE_OPTIONS', 'SystemRoot']) {
    if (process.env[key] !== undefined) env[key] ??= process.env[key];
  }
  return env;
}

export class WorkerSupervisor {
  constructor(configuration, options = {}) {
    this.config = configuration;
    this.onEvent = options.onEvent || (async () => {});
    this.signal = options.signal;
    this.active = new Set();
    this.sequence = 0;
    this.workerConfig = workerConfiguration(configuration);
  }

  async runFile(file, snapshots, { mode = 'run', workerLabel = null } = {}) {
    const startedAt = performance.now();
    const label = workerLabel || `rnt:${file}`;
    const worker = new Worker(new URL('./worker-entry.mjs', import.meta.url), {
      type: 'module',
      workerData: {
        protocolVersion: PROTOCOL_VERSION,
        runNonce: `${Date.now()}-${process.pid}-${++this.sequence}`,
        file,
        mode,
        config: this.workerConfig,
        snapshots,
      },
      stdout: true,
      stderr: true,
      env: workerEnvironment(this.config),
      resourceLimits: {
        maxOldGenerationSizeMb: this.config.worker.maxOldGenerationSizeMb,
        maxYoungGenerationSizeMb: this.config.worker.maxYoungGenerationSizeMb,
        stackSizeMb: this.config.worker.stackSizeMb,
      },
      name: label,
    });
    this.active.add(worker);
    await this.onEvent({ type: 'worker:start', payload: { file, label, threadId: worker.threadId }, context: { fileId: file, workerId: worker.threadId } });

    let stdout = '';
    let stderr = '';
    let outputTruncated = false;
    const limit = this.config.worker.maxOutputBytes;
    worker.stdout?.on('data', (chunk) => {
      const next = boundedAppend(stdout, chunk, limit);
      stdout = next.text;
      outputTruncated ||= next.truncated;
    });
    worker.stderr?.on('data', (chunk) => {
      const next = boundedAppend(stderr, chunk, limit);
      stderr = next.text;
      outputTruncated ||= next.truncated;
    });

    let settled = false;
    let pendingResult = null;
    let gotResult = false;
    let messageSequence = 0;
    let eventChain = Promise.resolve();
    let timer = null;
    let abortHandler = null;
    const hardTimeout = this.config.worker.hardTimeoutMs || this.config.timeouts.file || 0;

    const outcome = await new Promise((resolve) => {
      const finish = async (value) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (abortHandler) this.signal?.removeEventListener('abort', abortHandler);
        this.active.delete(worker);
        try { await eventChain; } catch {}
        resolve({
          file,
          durationMs: performance.now() - startedAt,
          stdout,
          stderr,
          outputTruncated,
          ...value,
        });
      };

      const fail = (error, details = {}) => {
        eventChain = eventChain.then(() => this.onEvent({
          type: 'worker:crash',
          payload: { file, error: serializeError(error), ...details },
          context: { fileId: file, workerId: worker.threadId },
        })).catch(() => {});
        return finish({
          infrastructureError: serializeError(error),
          passed: 0,
          failed: 0,
          skipped: 0,
          todo: 0,
          total: 0,
          tests: [],
          ...details,
        });
      };

      worker.on('message', (message) => {
        try {
          if (!message || message.protocolVersion !== PROTOCOL_VERSION) {
            throw new WorkerFailure('Malformed worker protocol message.', { details: { message } });
          }
          if (!Number.isInteger(message.sequence) || message.sequence <= messageSequence) {
            throw new WorkerFailure('Worker message sequence is invalid.', { details: { sequence: message.sequence, previous: messageSequence } });
          }
          messageSequence = message.sequence;
          let estimated;
          try { estimated = Buffer.byteLength(JSON.stringify(message)); }
          catch (cause) { throw new WorkerFailure('Worker protocol message cannot be serialized for validation.', { cause }); }
          if (estimated > this.config.worker.maxMessageBytes) {
            throw new WorkerFailure(`Worker message exceeds ${this.config.worker.maxMessageBytes} bytes.`, { details: { estimated } });
          }
          if (message.kind === 'event') {
            eventChain = eventChain.then(() => this.onEvent(message.event));
          } else if (message.kind === 'result') {
            if (gotResult) throw new WorkerFailure('Worker sent more than one terminal result.');
            gotResult = true;
            pendingResult = { ...message.result };
          } else if (message.kind === 'manifest') {
            if (gotResult) throw new WorkerFailure('Worker sent more than one terminal result.');
            gotResult = true;
            pendingResult = { manifest: message.manifest, passed: 0, failed: 0, skipped: 0, todo: 0, total: message.manifest.length, tests: [] };
          } else if (message.kind === 'fatal') {
            void worker.terminate();
            fail(new WorkerFailure(`Worker failed while running ${file}.`, { details: message.error }));
          } else {
            throw new WorkerFailure(`Unknown worker message kind '${message.kind}'.`);
          }
        } catch (error) {
          void worker.terminate();
          fail(error);
        }
      });

      worker.once('error', (error) => {
        fail(new WorkerFailure(`Worker error in ${file}: ${error.message}`, { cause: error }));
      });

      worker.once('exit', (code) => {
        if (settled) return;
        eventChain = eventChain.then(() => this.onEvent({
          type: 'worker:exit',
          payload: { file, code, threadId: worker.threadId },
          context: { fileId: file, workerId: worker.threadId },
        })).catch(() => {});
        if (!gotResult) {
          fail(new WorkerFailure(`Worker exited without a result for ${file}.`, { details: { code, stderr } }), { exitCode: code });
        } else if (code !== 0) {
          fail(new WorkerFailure(`Worker exited with code ${code} after reporting a result for ${file}.`, { details: { code, stderr } }), { exitCode: code });
        } else {
          finish({ ...pendingResult, exitCode: code });
        }
      });

      if (hardTimeout > 0) {
        timer = setTimeout(() => {
          const error = new WorkerFailure(`Worker hard timeout exceeded after ${hardTimeout}ms for ${file}.`, { details: { hardTimeout } });
          void worker.terminate();
          fail(error, { timedOut: true });
        }, hardTimeout);
        timer.unref?.();
      }

      if (this.signal) {
        abortHandler = () => {
          const error = this.signal.reason || new WorkerFailure(`Worker cancelled for ${file}.`, { code: 'RNT_WORKER_CANCELLED' });
          void worker.terminate();
          fail(error, { cancelled: true });
        };
        if (this.signal.aborted) abortHandler();
        else this.signal.addEventListener('abort', abortHandler, { once: true });
      }
    });

    return outcome;
  }

  async terminateAll() {
    const workers = Array.from(this.active);
    this.active.clear();
    await Promise.allSettled(workers.map((worker) => worker.terminate()));
  }
}

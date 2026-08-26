'use strict';

import {
  mongoErrorLabels,
  RawMongoAbortError,
  RawMongoError,
  RawMongoTimeoutError,
} from './errors.js';

const RETRYABLE_LABELS = new Set([
  'RetryableWriteError',
  'TransientTransactionError',
  'UnknownTransactionCommitResult',
  'SystemOverloadedError',
]);

const RETRYABLE_CODES = new Set([
  6, 7, 89, 91, 189, 262, 9001,
  10107, 11600, 11602, 13435, 13436,
  63, 150, 13388, 234, 133,
]);


/**
 * Immutable retry budget shared by nested execution layers. It prevents
 * server selection, checkout, command execution, and backoff from each
 * inventing an independent retry allowance.
 */
export class RetryBudget {
  constructor(options = {}) {
    this.maxAttempts = Math.max(1, Number(options.maxAttempts ?? ((options.retries ?? 0) + 1)) | 0);
    this.deadline = options.deadline || null;
    this.startedAt = Number(options.startedAt || Date.now());
    this.attempt = Math.max(0, Number(options.attempt || 0) | 0);
    this.history = Object.freeze(Array.isArray(options.history) ? options.history.slice() : []);
    Object.freeze(this);
  }

  get retries() { return Math.max(0, this.maxAttempts - 1); }
  get attemptsRemaining() { return Math.max(0, this.maxAttempts - this.attempt - 1); }
  get exhausted() { return this.attempt >= this.maxAttempts || this.deadline?.expired?.() === true; }

  assertAvailable(phase = 'retry') {
    this.deadline?.throwIfExpired?.(phase, { attempt: this.attempt, maxAttempts: this.maxAttempts });
    if (this.attempt >= this.maxAttempts) {
      throw new RawMongoTimeoutError('MongoDB retry budget exhausted', {
        code: 'RAWMONGO_RETRY_BUDGET_EXHAUSTED',
        phase,
        retryable: false,
        details: { attempt: this.attempt, maxAttempts: this.maxAttempts },
      });
    }
    return this;
  }

  next(entry = null) {
    const history = entry == null ? this.history : [...this.history, Object.freeze({ ...entry })];
    return new RetryBudget({
      maxAttempts: this.maxAttempts,
      deadline: this.deadline,
      startedAt: this.startedAt,
      attempt: this.attempt + 1,
      history,
    });
  }

  snapshot() {
    return Object.freeze({
      maxAttempts: this.maxAttempts,
      retries: this.retries,
      attempt: this.attempt,
      attemptsRemaining: this.attemptsRemaining,
      exhausted: this.exhausted,
      startedAt: this.startedAt,
      history: this.history,
    });
  }
}

export function sleep(ms, signal = null, deadline = null) {
  if (!ms || ms <= 0) return Promise.resolve();
  const remaining = deadline?.finite ? deadline.remainingMS() : Number.POSITIVE_INFINITY;
  if (remaining <= 0) {
    return Promise.reject(new RawMongoTimeoutError('MongoDB retry budget exhausted', {
      code: 'RAWMONGO_DEADLINE_EXCEEDED',
      phase: 'retryBackoff',
      retryable: false,
    }));
  }
  const delay = Math.min(ms, remaining);
  return new Promise((resolve, reject) => {
    let timer = null;
    let settled = false;
    const cleanup = () => {
      if (timer) clearTimeout(timer);
      signal?.removeEventListener?.('abort', onAbort);
    };
    const finish = (fn, value) => {
      if (settled) return;
      settled = true;
      cleanup();
      fn(value);
    };
    const onAbort = () => finish(reject, new RawMongoAbortError('MongoDB retry backoff aborted', { phase: 'retryBackoff' }));
    if (signal?.aborted) return onAbort();
    timer = setTimeout(() => finish(resolve), delay);
    timer.unref?.();
    signal?.addEventListener?.('abort', onAbort, { once: true });
  });
}

export function isRetryableMongoError(error) {
  if (!error) return false;
  if (error.retryable === true) return true;
  for (const label of mongoErrorLabels(error)) if (RETRYABLE_LABELS.has(label)) return true;
  const code = Number(error.mongoCode ?? error.code ?? error.cause?.code);
  if (Number.isFinite(code) && RETRYABLE_CODES.has(code)) return true;
  const message = String(error.message || '');
  return /ECONNRESET|ECONNREFUSED|EPIPE|ETIMEDOUT|ENETUNREACH|socket|network|not master|not primary|primary stepped down|node is recovering|shutdown in progress/i.test(message);
}

export function shouldRetryCommand(command, options = {}) {
  if (!command || typeof command !== 'object') return false;
  if (options.session?.inTransaction || options.retry === false) return false;
  const name = Object.keys(command).find((key) => key[0] !== '$');
  if (!name) return false;
  const retryableRead = ['find', 'aggregate', 'count', 'distinct', 'listCollections', 'listIndexes', 'dbStats', 'collStats'].includes(name)
    && !command.pipeline?.some?.((stage) => stage?.$out || stage?.$merge);
  const retryableWrite = ['insert', 'update', 'delete', 'findAndModify'].includes(name);
  if (retryableRead) return options.retryReads === true || options.retry === true;
  if (retryableWrite) return options.retryWrites === true || options.retry === true;
  return options.retry === true;
}

function retryDelay(attempt, baseDelayMS, maxDelayMS, jitter) {
  const exponential = Math.min(maxDelayMS, baseDelayMS * (2 ** attempt));
  if (jitter === false || jitter === 0) return exponential;
  const ratio = typeof jitter === 'number' && Number.isFinite(jitter) ? Math.max(0, Math.min(1, jitter)) : 0.2;
  const spread = exponential * ratio;
  return Math.max(0, Math.round(exponential - spread + Math.random() * spread * 2));
}

export async function withRetry(operation, options = {}) {
  if (typeof operation !== 'function') throw new TypeError('withRetry(operation, options) expects a function.');
  const retries = Math.max(0, Number(options.retries ?? 0) | 0);
  const baseDelayMS = Math.max(0, Number(options.baseDelayMS ?? options.baseDelayMs ?? 25) | 0);
  const maxDelayMS = Math.max(baseDelayMS, Number(options.maxDelayMS ?? options.maxDelayMs ?? 1000) | 0);
  const errors = [];
  const history = [];
  const startedAt = Date.now();

  for (let attempt = 0; attempt <= retries; attempt++) {
    options.deadline?.throwIfExpired?.('retryAttempt', { attempt });
    if (options.signal?.aborted) {
      throw new RawMongoAbortError('MongoDB operation aborted before retry attempt', { phase: 'retry' });
    }
    try {
      return await operation({
        attempt,
        previousErrors: errors.slice(),
        history: history.slice(),
        budget: Object.freeze({ retries, attemptsRemaining: retries - attempt, startedAt }),
      });
    } catch (error) {
      errors.push(error);
      const entry = Object.freeze({
        attempt,
        at: Date.now(),
        code: error?.code || null,
        mongoCode: error?.mongoCode ?? null,
        labels: mongoErrorLabels(error),
        delivery: error?.delivery || null,
        server: error?.server || null,
        message: error?.message || String(error),
      });
      history.push(entry);

      const info = Object.freeze({
        attempt,
        nextAttempt: attempt + 1,
        errors: errors.slice(),
        history: history.slice(),
        budget: Object.freeze({ retries, attemptsRemaining: retries - attempt, startedAt }),
      });
      const retryable = typeof options.retryOn === 'function'
        ? await options.retryOn(error, attempt, errors.slice(), info)
        : isRetryableMongoError(error);

      if (!retryable || attempt >= retries) {
        const chosen = typeof options.chooseError === 'function'
          ? options.chooseError(errors.slice(), history.slice())
          : null;
        const finalError = chosen || error;
        if (finalError instanceof RawMongoError && !finalError.retryHistory?.length) finalError.retryHistory = history.slice();
        throw finalError;
      }

      const delayMS = retryDelay(attempt, baseDelayMS, maxDelayMS, options.jitter);
      await options.onRetry?.(error, Object.freeze({ ...info, delayMS }));
      await sleep(delayMS, options.signal, options.deadline);
    }
  }

  const chosen = typeof options.chooseError === 'function'
    ? options.chooseError(errors.slice(), history.slice())
    : null;
  throw chosen || errors[errors.length - 1];
}

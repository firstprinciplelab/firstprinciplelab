'use strict';

// src/redis/utils/queue.js

/**
 * FastQueueError
 *
 * Structured error used only for explicit enterprise features:
 * - bounded queue overflow
 * - closed queue push
 * - drain callback failures
 *
 * Default unbounded FastQueue usage does not throw from push().
 */
export class FastQueueError extends Error {
  constructor(message, options = {}) {
    super(message);
    this.name = 'FastQueueError';
    this.code = options.code || 'FAST_QUEUE_ERROR';
    this.length = options.length;
    this.limit = options.limit;
    this.strategy = options.strategy;
    this.cause = options.cause;
  }
}

const OVERFLOW_REJECT = 'reject';
const OVERFLOW_DROP_OLDEST = 'drop-oldest';
const OVERFLOW_DROP_NEWEST = 'drop-newest';
const OVERFLOW_THROW = 'throw';

const VALID_OVERFLOW = new Set([
  OVERFLOW_REJECT,
  OVERFLOW_DROP_OLDEST,
  OVERFLOW_DROP_NEWEST,
  OVERFLOW_THROW,
]);

const DEFAULT_OPTIONS = Object.freeze({
  // 0 means unbounded, preserving legacy behavior.
  maxLength: 0,

  // In bounded mode:
  // - reject: return false, do not enqueue
  // - drop-oldest: shift one old item, enqueue new item
  // - drop-newest: return false, do not enqueue
  // - throw: throw FastQueueError
  overflow: OVERFLOW_REJECT,

  // Disabled by default to keep the hot path simple.
  nodePool: false,
  maxPoolSize: 1024,

  // Disabled by default. If enabled, push/shift/clear/drain counters are tracked.
  metrics: false,
});

function toNonNegativeInteger(value, fallback) {
  if (value === undefined || value === null || value === false) return fallback;

  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) {
    throw new FastQueueError('FastQueue option must be a non-negative integer', {
      code: 'FAST_QUEUE_INVALID_LIMIT',
      length: n,
    });
  }

  return Math.floor(n);
}

function normalizeOptions(options = {}) {
  const opts = options && typeof options === 'object' ? options : {};

  const maxLength = toNonNegativeInteger(opts.maxLength, DEFAULT_OPTIONS.maxLength);
  const maxPoolSize = toNonNegativeInteger(opts.maxPoolSize, DEFAULT_OPTIONS.maxPoolSize);

  const overflow = opts.overflow || DEFAULT_OPTIONS.overflow;
  if (!VALID_OVERFLOW.has(overflow)) {
    throw new FastQueueError(`Invalid FastQueue overflow strategy: ${overflow}`, {
      code: 'FAST_QUEUE_INVALID_LIMIT',
      strategy: overflow,
    });
  }

  return {
    maxLength,
    overflow,
    nodePool: opts.nodePool === true,
    maxPoolSize,
    metrics: opts.metrics === true,
  };
}

function createMetrics() {
  return {
    pushes: 0,
    shifts: 0,
    clears: 0,
    drains: 0,
    drainItems: 0,
    overflows: 0,
    dropped: 0,
    rejected: 0,
    maxLengthSeen: 0,
    pooledNodes: 0,
    reusedNodes: 0,
  };
}

function cloneMetrics(m, queue) {
  return {
    enabled: !!queue._metrics,
    pushes: m ? m.pushes : 0,
    shifts: m ? m.shifts : 0,
    clears: m ? m.clears : 0,
    drains: m ? m.drains : 0,
    drainItems: m ? m.drainItems : 0,

    // These are tracked even when metrics are disabled because they are useful
    // and only change on rare overflow/pool paths.
    overflows: queue._overflows,
    dropped: queue._dropped,
    rejected: queue._rejected,

    maxLengthSeen: queue._maxLengthSeen,
    currentLength: queue.length,
    pooledNodes: queue._poolSize,
    reusedNodes: queue._reusedNodes,
  };
}

function normalizeLimit(limit, fallback) {
  if (limit === undefined || limit === null) return fallback;
  if (limit === Infinity) return Infinity;

  const n = Number(limit);
  if (!Number.isFinite(n) || n < 0) return fallback;
  return Math.floor(n);
}

/**
 * FastQueue
 *
 * A tiny, zero-dependency, O(1) linked-list queue.
 *
 * Compatibility guarantees:
 * - public head
 * - public tail
 * - public length
 * - node shape { value, next }
 * - push(value)
 * - shift()
 * - clear()
 *
 * Designed for Redis pending reply alignment, pipelines, reconnect/error draining,
 * and future RawNode hot-path queues.
 */
export class FastQueue {
  constructor(options = {}) {
    const opts = normalizeOptions(options);

    // Public compatibility surface.
    this.head = null;
    this.tail = null;
    this.length = 0;

    // Options.
    this.maxLength = opts.maxLength;
    this.overflow = opts.overflow;

    // Internal state.
    this._closed = false;

    // Optional node pooling.
    this._poolEnabled = opts.nodePool;
    this._maxPoolSize = opts.maxPoolSize;
    this._free = null;
    this._poolSize = 0;
    this._reusedNodes = 0;

    // Metrics.
    this._metrics = opts.metrics ? createMetrics() : null;
    this._maxLengthSeen = 0;
    this._overflows = 0;
    this._dropped = 0;
    this._rejected = 0;
  }

  /**
   * Adds an item to the end of the queue.
   *
   * Legacy success return behavior is preserved: push() returns undefined.
   *
   * In bounded mode:
   * - reject/drop-newest return false when the item is not enqueued
   * - drop-oldest enqueues after removing one old item
   * - throw raises FastQueueError
   *
   * Time Complexity: O(1)
   */
  push(value) {
    if (this._closed) {
      throw new FastQueueError('FastQueue is closed', {
        code: 'FAST_QUEUE_CLOSED',
        length: this.length,
      });
    }

    if (this.maxLength > 0 && this.length >= this.maxLength) {
      const overflowResult = this._handleOverflow();
      if (overflowResult === false) return false;
    }

    let node;

    if (this._poolEnabled && this._free) {
      node = this._free;
      this._free = node.next;
      this._poolSize--;
      this._reusedNodes++;
      node.value = value;
      node.next = null;
    } else {
      node = { value, next: null };
    }

    if (this.tail) {
      this.tail.next = node;
    } else {
      this.head = node;
    }

    this.tail = node;
    this.length++;

    if (this.length > this._maxLengthSeen) this._maxLengthSeen = this.length;

    if (this._metrics) this._metrics.pushes++;

    // Preserve old successful push() return behavior.
    return undefined;
  }

  /**
   * Removes and returns the item from the front of the queue.
   *
   * Empty queue behavior is preserved: returns undefined.
   *
   * Time Complexity: O(1)
   */
  shift() {
    const node = this.head;
    if (!node) return undefined;

    const value = node.value;
    const next = node.next;

    this.head = next;
    if (!next) this.tail = null;

    this.length--;

    this._releaseNode(node);

    if (this._metrics) this._metrics.shifts++;

    return value;
  }

  /**
   * Clears the queue and proactively releases node references.
   *
   * This is O(N), intentionally. clear() is used mostly for disconnect/error
   * paths where memory safety matters more than pretending the chain vanished.
   */
  clear() {
    let node = this.head;

    this.head = null;
    this.tail = null;
    this.length = 0;

    while (node) {
      const next = node.next;
      this._releaseNode(node);
      node = next;
    }

    if (this._metrics) this._metrics.clears++;
  }

  /**
   * Returns the next value without removing it.
   */
  peek() {
    return this.head ? this.head.value : undefined;
  }

  /**
   * Returns true when the queue is empty.
   */
  isEmpty() {
    return this.length === 0;
  }

  /**
   * Returns the current queue length.
   */
  size() {
    return this.length;
  }

  /**
   * Drains all values, calling fn(value, index) for each.
   *
   * If fn throws, the queue still continues draining to avoid retaining pending
   * Redis promise handlers. The first error is thrown after the queue is empty.
   */
  drain(fn) {
    return this.drainUntil(fn, Infinity);
  }

  /**
   * Drains up to limit values.
   *
   * If fn(value, index) returns false, draining stops after that value.
   * If fn throws, draining continues up to limit, then throws FastQueueError.
   */
  drainUntil(fn, limit = Infinity) {
    const max = normalizeLimit(limit, Infinity);
    const hasFn = typeof fn === 'function';

    let count = 0;
    let firstError = null;

    while (this.head && count < max) {
      const value = this.shift();

      if (hasFn) {
        try {
          const result = fn(value, count);
          count++;

          if (result === false) break;
          continue;
        } catch (err) {
          if (!firstError) firstError = err;
          count++;
          continue;
        }
      }

      count++;
    }

    if (this._metrics) {
      this._metrics.drains++;
      this._metrics.drainItems += count;
    }

    if (firstError) {
      throw new FastQueueError('FastQueue drain callback failed', {
        code: 'FAST_QUEUE_DRAIN_ERROR',
        cause: firstError,
      });
    }

    return count;
  }

  /**
   * Clears the queue while calling fn(value, index) for each value.
   *
   * Useful for safe error/disconnect cleanup.
   */
  clearWith(fn) {
    const hasFn = typeof fn === 'function';

    let node = this.head;
    let count = 0;
    let firstError = null;

    this.head = null;
    this.tail = null;
    this.length = 0;

    while (node) {
      const next = node.next;
      const value = node.value;

      if (hasFn) {
        try {
          fn(value, count);
        } catch (err) {
          if (!firstError) firstError = err;
        }
      }

      this._releaseNode(node);
      node = next;
      count++;
    }

    if (this._metrics) {
      this._metrics.clears++;
      this._metrics.drains++;
      this._metrics.drainItems += count;
    }

    if (firstError) {
      throw new FastQueueError('FastQueue clearWith callback failed', {
        code: 'FAST_QUEUE_DRAIN_ERROR',
        cause: firstError,
      });
    }

    return count;
  }

  /**
   * Alias for generic draining.
   */
  drainValues(fn, limit = Infinity) {
    return this.drainUntil(fn, limit);
  }

  /**
   * Redis pending queue helper:
   * drains all values and calls value.reject(err) when available.
   */
  rejectAll(err) {
    return this.clearWith((value) => {
      if (value && typeof value.reject === 'function') {
        value.reject(err);
      }
    });
  }

  /**
   * Redis pending queue helper:
   * drains all values and calls value.resolve(result) when available.
   */
  resolveAll(result) {
    return this.clearWith((value) => {
      if (value && typeof value.resolve === 'function') {
        value.resolve(result);
      }
    });
  }

  /**
   * Non-mutating inspection helper.
   *
   * Use a limit for very large queues.
   */
  toArray(limit = Infinity) {
    const max = normalizeLimit(limit, Infinity);
    const out = [];

    let node = this.head;
    let count = 0;

    while (node && count < max) {
      out.push(node.value);
      node = node.next;
      count++;
    }

    return out;
  }

  /**
   * Non-mutating iteration helper.
   */
  forEach(fn, limit = Infinity) {
    if (typeof fn !== 'function') return 0;

    const max = normalizeLimit(limit, Infinity);

    let node = this.head;
    let count = 0;

    while (node && count < max) {
      fn(node.value, count);
      node = node.next;
      count++;
    }

    return count;
  }

  /**
   * Yields queue values without mutating the queue.
   *
   * Be careful using this on very large queues in hot paths.
   */
  *values(limit = Infinity) {
    const max = normalizeLimit(limit, Infinity);

    let node = this.head;
    let count = 0;

    while (node && count < max) {
      yield node.value;
      node = node.next;
      count++;
    }
  }

  /**
   * Yields raw nodes without mutating the queue.
   *
   * This intentionally exposes the compatibility node shape { value, next }.
   * Do not mutate nodes while Redis is using the queue.
   */
  *nodes(limit = Infinity) {
    const max = normalizeLimit(limit, Infinity);

    let node = this.head;
    let count = 0;

    while (node && count < max) {
      yield node;
      node = node.next;
      count++;
    }
  }

  /**
   * Default iterator yields values.
   */
  [Symbol.iterator]() {
    return this.values();
  }

  /**
   * Returns a low-cost snapshot of queue state.
   */
  snapshot() {
    return {
      length: this.length,
      empty: this.length === 0,
      closed: this._closed,
      bounded: this.maxLength > 0,
      maxLength: this.maxLength,
      overflow: this.overflow,
      hasHead: this.head !== null,
      hasTail: this.tail !== null,
      poolEnabled: this._poolEnabled,
      pooledNodes: this._poolSize,
      maxPoolSize: this._maxPoolSize,
      maxLengthSeen: this._maxLengthSeen,
    };
  }

  /**
   * Returns metrics.
   *
   * If metrics are disabled, hot-path counters remain zero, but current length,
   * overflow counters, and pool counters are still reported.
   */
  metrics() {
    return cloneMetrics(this._metrics, this);
  }

  /**
   * Enables or disables hot-path metrics.
   */
  enableMetrics(enabled = true) {
    if (enabled) {
      if (!this._metrics) this._metrics = createMetrics();
    } else {
      this._metrics = null;
    }

    return this;
  }

  /**
   * Resets metrics and rare-path counters.
   */
  resetMetrics() {
    if (this._metrics) this._metrics = createMetrics();

    this._maxLengthSeen = this.length;
    this._overflows = 0;
    this._dropped = 0;
    this._rejected = 0;
    this._reusedNodes = 0;

    return this;
  }

  /**
   * Prevents future push() calls until open() is called.
   *
   * This is additive. Existing code never calls close(), so legacy behavior is unchanged.
   */
  close() {
    this._closed = true;
    return this;
  }

  /**
   * Re-opens a queue after close().
   */
  open() {
    this._closed = false;
    return this;
  }

  /**
   * Drops all pooled nodes.
   *
   * Does not affect queued values.
   */
  clearPool() {
    let node = this._free;

    while (node) {
      const next = node.next;
      node.value = undefined;
      node.next = null;
      node = next;
    }

    this._free = null;
    this._poolSize = 0;

    return this;
  }

  _handleOverflow() {
    this._overflows++;
    if (this._metrics) this._metrics.overflows++;

    if (this.overflow === OVERFLOW_THROW) {
      throw new FastQueueError('FastQueue maximum length exceeded', {
        code: 'FAST_QUEUE_OVERFLOW',
        length: this.length,
        limit: this.maxLength,
        strategy: this.overflow,
      });
    }

    if (this.overflow === OVERFLOW_DROP_OLDEST) {
      // Dangerous for Redis pending queues, safe only for generic lossy queues.
      const dropped = this.shift();
      void dropped;

      this._dropped++;
      if (this._metrics) this._metrics.dropped++;

      return true;
    }

    if (this.overflow === OVERFLOW_DROP_NEWEST) {
      this._dropped++;
      if (this._metrics) this._metrics.dropped++;
      return false;
    }

    // Default bounded behavior: reject newest without throwing.
    this._rejected++;
    if (this._metrics) this._metrics.rejected++;
    return false;
  }

  _releaseNode(node) {
    // Critical memory safety: never retain user values.
    node.value = undefined;

    if (this._poolEnabled && this._poolSize < this._maxPoolSize) {
      node.next = this._free;
      this._free = node;
      this._poolSize++;
      return;
    }

    // Break the chain so accidental external references do not retain the queue.
    node.next = null;
  }
}

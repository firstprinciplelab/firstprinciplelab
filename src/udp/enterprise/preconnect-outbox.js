import { EventEmitter } from 'node:events';
import { BoundedRingQueue } from './ring-queue.js';
import { UdpEnterpriseError, UdpErrorCode } from './errors.js';

/**
 * Bounded pre-connect queue. `enqueue()` returns an honest admission result and
 * `sendOrQueue()` never reports success for a message that was rejected.
 */
export class PreconnectOutbox extends EventEmitter {
  #queue;
  #closed = false;
  #flushing = null;

  constructor(options = {}) {
    super();
    this.#queue = new BoundedRingQueue(options);
  }

  get length() { return this.#queue.length; }
  get bytes() { return this.#queue.bytes; }
  get closed() { return this.#closed; }

  enqueue(message, options = {}) {
    if (this.#closed) {
      return Object.freeze({
        accepted: false,
        queued: false,
        sent: false,
        code: UdpErrorCode.CLOSED,
        reason: 'closed',
      });
    }
    const result = this.#queue.tryPush(message, options);
    const normalized = Object.freeze({
      accepted: result.accepted,
      queued: result.accepted,
      sent: false,
      code: result.code,
      reason: result.reason,
      queuedItems: result.queuedItems,
      queuedBytes: result.queuedBytes,
    });
    if (!result.accepted) this.emit('overflow', normalized, message);
    return normalized;
  }

  async sendOrQueue(message, {
    ready,
    send,
    bytes = undefined,
  } = {}) {
    if (typeof send !== 'function') throw new TypeError('send must be a function');
    const isReady = typeof ready === 'function' ? Boolean(await ready()) : Boolean(ready);
    if (!isReady) return this.enqueue(message, { bytes });

    const result = await send(message);
    if (result === false || (result && typeof result === 'object' && result.accepted === false)) {
      return Object.freeze({
        accepted: false,
        queued: false,
        sent: false,
        code: result?.code ?? UdpErrorCode.SEND_REJECTED,
        reason: result?.reason ?? 'send_rejected',
      });
    }
    return Object.freeze({ accepted: true, queued: false, sent: true, code: null, reason: null });
  }

  flush(send, { signal } = {}) {
    if (typeof send !== 'function') return Promise.reject(new TypeError('send must be a function'));
    if (this.#flushing) return this.#flushing;
    this.#flushing = this.#drain(send, signal).finally(() => { this.#flushing = null; });
    return this.#flushing;
  }

  async #drain(send, signal) {
    let sent = 0;
    while (!this.#queue.isEmpty) {
      if (signal?.aborted) throw signal.reason ?? new DOMException('Aborted', 'AbortError');
      const message = this.#queue.peek();
      let result;
      try {
        result = await send(message);
      } catch (cause) {
        const error = new UdpEnterpriseError(
          UdpErrorCode.SEND_REJECTED,
          'Queued UDP message could not be sent',
          { cause },
        );
        this.emit('sendError', error, message);
        throw error;
      }
      if (result === false || (result && typeof result === 'object' && result.accepted === false)) {
        const rejected = Object.freeze({
          sent,
          remaining: this.#queue.length,
          accepted: false,
          code: result?.code ?? UdpErrorCode.SEND_REJECTED,
          reason: result?.reason ?? 'send_rejected',
        });
        this.emit('blocked', rejected, message);
        return rejected;
      }
      this.#queue.shift();
      sent += 1;
      this.emit('sent', message);
    }
    return Object.freeze({ sent, remaining: 0, accepted: true, code: null, reason: null });
  }

  close(reason = 'closed') {
    if (this.#closed) return 0;
    this.#closed = true;
    const dropped = this.#queue.clear((message) => this.emit('dropped', message, reason));
    this.emit('close', reason, dropped);
    return dropped;
  }
}

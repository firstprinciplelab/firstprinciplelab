'use strict';

// src/redis/dispatch/CommandTicket.js
const STATE = Object.freeze({
  CREATED: 'created',
  ADMITTED: 'admitted',
  COMMITTED: 'committed',
  WRITTEN: 'written',
  TIMED_OUT: 'timed_out',
  ABORTED: 'aborted',
  RESOLVED: 'resolved',
  REJECTED: 'rejected',
  LATE_REPLY: 'late_reply_discarded',
});

let NEXT_ID = 0;

function nextId() {
  NEXT_ID = NEXT_ID >= Number.MAX_SAFE_INTEGER ? 1 : NEXT_ID + 1;
  return NEXT_ID;
}

export class CommandTicket {
  constructor(options = {}) {
    this.id = nextId();
    this.command = options.command;
    this.argsPreview = options.argsPreview;
    this.metadata = options.metadata || null;
    this.createdAt = Date.now();
    this.admittedAt = 0;
    this.committedAt = 0;
    this.writtenAt = 0;
    this.completedAt = 0;
    this.delivery = 'not_admitted';
    this.state = STATE.CREATED;
    this.attributes = null;
    this._callerSettled = false;
    this._wireSettled = false;
    this._timer = null;
    this._abortHandler = null;
    this._signal = null;
    this._hooks = options.hooks || null;

    this.promise = new Promise((resolve, reject) => {
      this._resolveCaller = resolve;
      this._rejectCaller = reject;
    });
  }

  configureTimeout(timeoutMs, signal, errorFactory) {
    if (signal?.aborted) {
      this.abort(errorFactory?.('abort') || createTicketError('Redis command aborted.', 'REDIS_COMMAND_ABORTED', this));
      return this;
    }

    if (Number(timeoutMs) > 0) {
      this._timer = setTimeout(() => {
        this.timeout(errorFactory?.('timeout') || createTicketError(
          `Redis command timed out after ${timeoutMs}ms.`,
          'REDIS_COMMAND_TIMEOUT',
          this,
        ));
      }, Number(timeoutMs));
      if (optionsUnref(this._hooks) && typeof this._timer.unref === 'function') this._timer.unref();
    }

    if (signal) {
      this._signal = signal;
      this._abortHandler = () => {
        this.abort(errorFactory?.('abort') || createTicketError('Redis command aborted.', 'REDIS_COMMAND_ABORTED', this));
      };
      signal.addEventListener('abort', this._abortHandler, { once: true });
    }

    return this;
  }

  admitted(info = {}) {
    if (this.state !== STATE.CREATED) return this;
    this.state = STATE.ADMITTED;
    this.admittedAt = Date.now();
    this.delivery = info.delivery || 'queued';
    this._hooks?.onState?.(this, 'admitted', info);
    return this;
  }

  committed(info = {}) {
    if (this._wireSettled) return this;
    this.state = STATE.COMMITTED;
    this.committedAt = Date.now();
    this.delivery = info.delivery || 'possibly_written';
    this._hooks?.onState?.(this, 'committed', info);
    return this;
  }

  written(info = {}) {
    if (this._wireSettled) return this;
    if (this.state !== STATE.TIMED_OUT && this.state !== STATE.ABORTED) this.state = STATE.WRITTEN;
    this.writtenAt = Date.now();
    this.delivery = info.delivery || 'written_reply_missing';
    this._hooks?.onState?.(this, 'written', info);
    return this;
  }

  resolveWire(value, attributes = null) {
    if (this._wireSettled) return { late: true, ignored: true };
    this._wireSettled = true;
    this.completedAt = Date.now();
    this.attributes = attributes;
    this.delivery = 'reply_received';

    if (this._callerSettled) {
      this.state = STATE.LATE_REPLY;
      this._releaseHeavyReferences();
      this._cleanup();
      this._hooks?.onLateReply?.(this, value, attributes);
      return { late: true, ignored: true };
    }

    this._callerSettled = true;
    this.state = STATE.RESOLVED;
    const resolveCaller = this._resolveCaller;
    this._releaseHeavyReferences();
    this._cleanup();
    resolveCaller?.(value);
    this._hooks?.onResolved?.(this, value, attributes);
    return { late: false, ignored: false };
  }

  rejectWire(error, info = {}) {
    if (this._wireSettled) return { late: true, ignored: true };
    this._wireSettled = true;
    this.completedAt = Date.now();
    this.delivery = info.delivery || this.delivery || 'not_written';

    if (this._callerSettled) {
      this._cleanup();
      this._hooks?.onLateError?.(this, error, info);
      return { late: true, ignored: true };
    }

    this._callerSettled = true;
    this.state = STATE.REJECTED;
    const rejectCaller = this._rejectCaller;
    const wrapped = augmentError(error, this, info);
    this._releaseHeavyReferences();
    this._cleanup();
    rejectCaller?.(wrapped);
    this._hooks?.onRejected?.(this, wrapped, info);
    return { late: false, ignored: false };
  }

  timeout(error) {
    if (this._callerSettled) return false;
    this._callerSettled = true;
    this.state = STATE.TIMED_OUT;
    const wrapped = augmentError(error, this, {
      delivery: this.delivery,
      ambiguous: this.committedAt > 0,
    });
    const rejectCaller = this._rejectCaller;
    rejectCaller?.(wrapped);
    this._cleanupTimerAndSignal();
    this._resolveCaller = null;
    this._rejectCaller = null;
    this._releaseHeavyReferences();
    this._hooks?.onTimeout?.(this, wrapped);
    return true;
  }

  abort(error) {
    if (this._callerSettled) return false;
    this._callerSettled = true;
    this.state = STATE.ABORTED;
    const wrapped = augmentError(error, this, {
      delivery: this.delivery,
      ambiguous: this.committedAt > 0,
    });
    const rejectCaller = this._rejectCaller;
    rejectCaller?.(wrapped);
    this._cleanupTimerAndSignal();
    this._resolveCaller = null;
    this._rejectCaller = null;
    this._releaseHeavyReferences();
    this._hooks?.onAbort?.(this, wrapped);
    return true;
  }

  isCallerSettled() { return this._callerSettled; }
  isWireSettled() { return this._wireSettled; }
  get abandoned() { return this.isCancelledBeforeCommit(); }
  get consumerSettled() { return this._callerSettled; }
  get replyConsumed() { return this._wireSettled; }
  get tombstone() { return this._callerSettled && !this._wireSettled && this.committedAt > 0; }

  // CommandEnvelope compatibility. These aliases let the transport own command
  // admission while preserving the original public ticket lifecycle.
  markOffline() { return this.admitted({ delivery: 'queued_offline' }); }
  markCommitted() { return this.committed({ delivery: 'committed' }); }
  markWriteStarted() { return this.written({ delivery: 'possibly_written' }); }
  markPossiblyWritten() { return this.markWriteStarted(); }
  resolveReply(value, attributes = null) { return this.resolveWire(value, attributes).late === false; }
  rejectReply(error) { return this.rejectWire(error, { delivery: 'reply_received', ambiguous: false }).late === false; }
  rejectTransport(error, delivery = 'not_written') {
    return this.rejectWire(error, { delivery, ambiguous: delivery === 'possibly_written' }).late === false;
  }

  isCancelledBeforeCommit() {
    return this.committedAt === 0 && (this.state === STATE.TIMED_OUT || this.state === STATE.ABORTED);
  }

  durationMs() {
    return (this.completedAt || Date.now()) - this.createdAt;
  }

  snapshot() {
    return {
      id: this.id,
      command: this.command,
      state: this.state,
      delivery: this.delivery,
      createdAt: this.createdAt,
      admittedAt: this.admittedAt,
      committedAt: this.committedAt,
      writtenAt: this.writtenAt,
      completedAt: this.completedAt,
      durationMs: this.durationMs(),
      callerSettled: this._callerSettled,
      wireSettled: this._wireSettled,
    };
  }

  _releaseHeavyReferences() {
    this.argsPreview = undefined;
  }

  _cleanupTimerAndSignal() {
    if (this._timer) clearTimeout(this._timer);
    this._timer = null;
    if (this._signal && this._abortHandler) {
      try { this._signal.removeEventListener('abort', this._abortHandler); } catch {}
    }
    this._signal = null;
    this._abortHandler = null;
  }

  _cleanup() {
    this._cleanupTimerAndSignal();
    this._resolveCaller = null;
    this._rejectCaller = null;
  }
}

function optionsUnref(hooks) {
  return hooks?.unrefTimers === true;
}

export function createTicketError(message, code, ticket, extra = {}) {
  const error = new Error(message);
  error.name = 'RawNodeRedisError';
  error.code = code;
  error.command = ticket?.command;
  Object.assign(error, extra);
  return error;
}

export function augmentError(error, ticket, info = {}) {
  const out = error instanceof Error ? error : new Error(String(error));
  if (!out.name || out.name === 'Error') out.name = 'RawNodeRedisError';
  if (!out.code) out.code = info.code || 'REDIS_COMMAND_ERROR';
  if (out.command === undefined) out.command = ticket?.command;
  out.ticketId = ticket?.id;
  out.delivery = info.delivery || ticket?.delivery || 'not_admitted';
  out.ambiguous = info.ambiguous === true || (ticket?.committedAt > 0 && out.delivery !== 'reply_received');
  if (ticket?.metadata) out.retryClass = ticket.metadata.retryClass;
  return out;
}

export const CommandTicketState = STATE;

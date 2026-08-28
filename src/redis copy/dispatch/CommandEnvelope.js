'use strict';

// src/redis/dispatch/CommandEnvelope.js

function byteLengthOf(chunks) {
  if (Array.isArray(chunks)) {
    let total = 0;
    for (const chunk of chunks) total += chunk?.length || 0;
    return total;
  }
  return chunks?.length || 0;
}

let NEXT_ENVELOPE_ID = 0;

export class CommandEnvelope {
  constructor(chunks, tickets = [], options = {}) {
    this.id = options.id || ++NEXT_ENVELOPE_ID;
    this.chunks = chunks;
    this.tickets = Array.isArray(tickets) ? tickets : [tickets];
    this.tickets = this.tickets.filter(Boolean);
    this.commandCount = this.tickets.length || Number(options.commandCount || 0);
    this.bytes = options.bytes ?? byteLengthOf(chunks);
    this.parts = Array.isArray(chunks) ? chunks.length : 1;
    this.state = 'created';
    this.createdAt = Date.now();
    this.offlineAt = 0;
    this.committedAt = 0;
    this.writeStartedAt = 0;
    this.writtenAt = 0;
    this.atomic = options.atomic !== false;
    this.meta = options.meta || null;
    this._onCommit = typeof options.onCommit === 'function' ? options.onCommit : null;
    this._onReject = typeof options.onReject === 'function' ? options.onReject : null;
    this._onWritten = typeof options.onWritten === 'function' ? options.onWritten : null;
    this._onExpired = typeof options.onExpired === 'function' ? options.onExpired : null;
  }

  get abandoned() {
    return this.tickets.length > 0 && this.tickets.every((ticket) => ticket?.abandoned === true);
  }

  get committed() {
    return this.committedAt > 0;
  }

  markOffline() {
    if (this.state !== 'created') return this;
    this.state = 'offline';
    this.offlineAt = Date.now();
    for (const ticket of this.tickets) ticket?.markOffline?.();
    return this;
  }

  commit() {
    if (this.state === 'committed' || this.state === 'writing' || this.state === 'written') return true;
    if (this.state === 'rejected' || this.state === 'dropped' || this.state === 'expired') return false;
    if (this.abandoned) {
      this.state = 'expired';
      this._onExpired?.(this);
      this.release();
      return false;
    }

    this.state = 'committed';
    this.committedAt = Date.now();
    for (const ticket of this.tickets) ticket?.markCommitted?.();
    this._onCommit?.(this);
    return true;
  }

  markWriteStarted() {
    if (!this.commit()) return false;
    this.state = 'writing';
    this.writeStartedAt ||= Date.now();
    for (const ticket of this.tickets) ticket?.markWriteStarted?.();
    return true;
  }

  markPossiblyWritten() {
    return this.markWriteStarted();
  }

  markWritten() {
    if (this.state === 'written') return true;
    if (!this.committed && !this.commit()) return false;
    this.state = 'written';
    this.writtenAt = Date.now();
    this._onWritten?.(this);
    return true;
  }

  reject(error, delivery = 'not_admitted', state = 'rejected') {
    if (this.state === 'rejected' || this.state === 'dropped' || this.state === 'written') return false;
    this.state = state;
    for (const ticket of this.tickets) ticket?.rejectTransport?.(error, delivery);
    this._onReject?.(this, error, delivery);
    this.release();
    return true;
  }

  drop(error, delivery = 'not_admitted') {
    return this.reject(error, delivery, 'dropped');
  }

  release() {
    this.chunks = null;
    this.meta = null;
    return this;
  }

  snapshot() {
    return {
      id: this.id,
      state: this.state,
      bytes: this.bytes,
      parts: this.parts,
      commandCount: this.commandCount,
      createdAt: this.createdAt,
      offlineAt: this.offlineAt,
      committedAt: this.committedAt,
      writeStartedAt: this.writeStartedAt,
      writtenAt: this.writtenAt,
      abandoned: this.abandoned,
      tickets: this.tickets.map((ticket) => ticket?.snapshot?.() || null),
    };
  }
}

export default CommandEnvelope;

'use strict';

import BSON from '#bson';

export class ServerSession {
  constructor() {
    this.id = { id: new BSON.UUID() };
    this.lastUse = Date.now();
    this.txnNumber = 0n;
    this.dirty = false;
  }

  nextTransactionNumber() {
    this.txnNumber += 1n;
    this.lastUse = Date.now();
    return this.txnNumber;
  }

  touch() { this.lastUse = Date.now(); return this; }

  timedOut(timeoutMinutes, now = Date.now()) {
    if (timeoutMinutes == null) return false;
    return now - this.lastUse >= Math.max(0, Number(timeoutMinutes) - 1) * 60_000;
  }
}

export class ServerSessionPool {
  constructor(client) {
    this.client = client;
    this.sessions = [];
    this.checkedOut = new Set();
    this.closed = false;
  }

  acquire() {
    const timeout = this.client?.capabilities?.().logicalSessionTimeoutMinutes ?? null;
    let session = null;
    if (!this.closed) {
      while (this.sessions.length) {
        const candidate = this.sessions.shift();
        if (!candidate.dirty && !candidate.timedOut(timeout)) { session = candidate; break; }
      }
    }
    session ||= new ServerSession();
    session.touch();
    this.checkedOut.add(session);
    return session;
  }

  release(session) {
    if (!session) return;
    this.checkedOut.delete(session);
    if (this.closed || session.dirty) return;
    const timeout = this.client?.capabilities?.().logicalSessionTimeoutMinutes ?? null;
    if (!session.timedOut(timeout)) {
      session.touch();
      this.sessions.unshift(session);
    }
  }

  discard(session) {
    if (!session) return;
    session.dirty = true;
    this.checkedOut.delete(session);
    const index = this.sessions.indexOf(session);
    if (index >= 0) this.sessions.splice(index, 1);
  }

  sessionIds({ includeCheckedOut = true } = {}) {
    const sessions = includeCheckedOut ? [...this.sessions, ...this.checkedOut] : this.sessions.slice();
    return Array.from(new Set(sessions)).filter((session) => !session.dirty).map((session) => session.id);
  }

  drainIds() {
    const ids = this.sessionIds();
    this.sessions.length = 0;
    this.checkedOut.clear();
    return ids;
  }

  close() {
    this.closed = true;
    return this.drainIds();
  }

  snapshot() {
    return Object.freeze({
      pooled: this.sessions.length,
      checkedOut: this.checkedOut.size,
      closed: this.closed,
    });
  }
}

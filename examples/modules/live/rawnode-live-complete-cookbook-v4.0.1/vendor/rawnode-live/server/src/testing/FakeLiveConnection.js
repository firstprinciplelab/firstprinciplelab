'use strict';

// src/live/src/testing/FakeLiveConnection.js

export class FakeLiveConnection {
  constructor(options = {}) {
    this.sent = [];
    this.rooms = new Set();
    this.transport = options.transport || 'test';
    this.connectionId = options.id || 'test-connection';
    this.meta = options.meta || {};
  }

  send(event, data) {
    this.sent.push([event, data]);
    return true;
  }

  emit(event, data) {
    return this.send(event, data);
  }

  rawSend(payload) {
    this.sent.push(['raw', payload]);
    return true;
  }

  join(room) {
    this.rooms.add(String(room));
    return true;
  }

  leave(room) {
    this.rooms.delete(String(room));
    return true;
  }

  id() {
    return this.connectionId;
  }

  last(event = null) {
    if (!event) return this.sent[this.sent.length - 1] || null;
    for (let i = this.sent.length - 1; i >= 0; i--) {
      if (this.sent[i]?.[0] === event) return this.sent[i];
    }
    return null;
  }

  events(event = null) {
    return event ? this.sent.filter(([name]) => name === event) : [...this.sent];
  }

  clear() {
    this.sent.length = 0;
    this.rooms.clear();
  }
}

export default FakeLiveConnection;

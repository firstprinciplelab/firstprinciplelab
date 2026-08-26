'use strict';

// src/redis/dispatch/WireReplyQueue.js
import { FastQueue } from '../utils/queue.js';

export class WireReplyQueue {
  constructor(options = {}) {
    this.queue = new FastQueue({
      nodePool: options.nodePool !== false,
      maxPoolSize: options.maxPoolSize || 4_096,
      metrics: options.metrics === true,
    });
  }

  get length() { return this.queue.length; }
  get head() { return this.queue.head; }
  get tail() { return this.queue.tail; }

  push(ticket) { return this.queue.push(ticket); }
  pushMany(tickets) {
    for (const ticket of tickets) this.queue.push(ticket);
    return this.length;
  }
  peek() { return this.queue.peek(); }
  shift() { return this.queue.shift(); }
  clear() { return this.queue.clear(); }
  rejectAll(error, delivery = 'possibly_written') {
    return this.queue.clearWith((ticket) => ticket?.rejectTransport?.(error, delivery));
  }
  toArray(limit = Infinity) { return this.queue.toArray(limit); }

  tombstoneStats(at = Date.now()) {
    let count = 0;
    let oldestCreatedAt = 0;
    let oldestCommittedAt = 0;
    let node = this.queue.head;
    while (node) {
      const ticket = node.value;
      if (ticket?.tombstone === true) {
        count++;
        const createdAt = Number(ticket.createdAt || 0);
        const committedAt = Number(ticket.committedAt || createdAt || 0);
        if (!oldestCreatedAt || (createdAt && createdAt < oldestCreatedAt)) oldestCreatedAt = createdAt;
        if (!oldestCommittedAt || (committedAt && committedAt < oldestCommittedAt)) oldestCommittedAt = committedAt;
      }
      node = node.next;
    }
    return {
      count,
      oldestCreatedAt,
      oldestCommittedAt,
      oldestAgeMs: oldestCreatedAt ? Math.max(0, at - oldestCreatedAt) : 0,
    };
  }

  snapshot() {
    return { ...this.queue.snapshot(), tombstones: this.tombstoneStats() };
  }
  metrics() { return this.queue.metrics(); }
}

export default WireReplyQueue;

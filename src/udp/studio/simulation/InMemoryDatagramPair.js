'use strict';

import { EventEmitter } from 'node:events';

function clonePacket(packet) {
  if (Buffer.isBuffer(packet)) return Buffer.from(packet);
  if (packet instanceof Uint8Array) return new Uint8Array(packet);
  if (packet && typeof packet === 'object') {
    return structuredClone(packet);
  }
  return packet;
}

class Endpoint extends EventEmitter {
  constructor(name, scheduler) {
    super();
    this.name = name;
    this.scheduler = scheduler;
    this.peer = null;
    this.closed = false;
  }

  async send(packet, metadata = {}) {
    if (this.closed) {
      throw new Error(`In-memory UDP endpoint [${this.name}] is closed.`);
    }
    return this.scheduler.transmit(this, this.peer, packet, metadata);
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    this.emit('close');
    this.removeAllListeners();
  }
}

export class DatagramScheduler {
  constructor(options = {}) {
    this.loss = Math.max(0, Math.min(1, Number(options.loss) || 0));
    this.duplicate = Math.max(0, Math.min(1, Number(options.duplicate) || 0));
    this.reorder = Math.max(0, Math.min(1, Number(options.reorder) || 0));
    this.delayMs = Math.max(0, Number(options.delayMs) || 0);
    this.random = typeof options.random === 'function' ? options.random : Math.random;
    this.pending = [];
    this.stats = {
      sent: 0,
      delivered: 0,
      lost: 0,
      duplicated: 0,
      reordered: 0,
    };
  }

  async transmit(from, to, packet, metadata = {}) {
    this.stats.sent += 1;
    if (this.random() < this.loss) {
      this.stats.lost += 1;
      return false;
    }

    const envelopes = [{
      from: from.name,
      packet: clonePacket(packet),
      metadata: { ...metadata },
    }];

    if (this.random() < this.duplicate) {
      envelopes.push({
        from: from.name,
        packet: clonePacket(packet),
        metadata: { ...metadata, duplicate: true },
      });
      this.stats.duplicated += 1;
    }

    for (const envelope of envelopes) {
      const item = [to, envelope];
      if (this.random() < this.reorder) {
        this.pending.unshift(item);
        this.stats.reordered += 1;
      } else {
        this.pending.push(item);
      }
    }

    await this.flush();
    return true;
  }

  async flush() {
    while (this.pending.length) {
      const [to, envelope] = this.pending.shift();
      if (!to || to.closed) continue;
      if (this.delayMs > 0) {
        await new Promise((resolve) => {
          const timer = setTimeout(resolve, this.delayMs);
          timer.unref?.();
        });
      }
      if (to.closed) continue;
      this.stats.delivered += 1;
      to.emit('message', clonePacket(envelope.packet), envelope.metadata);
    }
  }

  snapshot() {
    return {
      ...this.stats,
      pending: this.pending.length,
    };
  }
}

export class InMemoryDatagramPair {
  constructor(options = {}) {
    this.scheduler = new DatagramScheduler(options);
    this.server = new Endpoint('server', this.scheduler);
    this.client = new Endpoint('client', this.scheduler);
    this.server.peer = this.client;
    this.client.peer = this.server;
    this.listenerOwned = false;
    this.socketOwned = false;
    this.transportOwned = false;
  }

  close() {
    this.server.close();
    this.client.close();
  }
}

export function createInMemoryDatagramPair(options = {}) {
  return new InMemoryDatagramPair(options);
}

export default InMemoryDatagramPair;

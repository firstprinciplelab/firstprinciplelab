'use strict';

import { EventEmitter } from 'node:events';

const channels = new Map();

function listenersFor(channel) {
  let set = channels.get(channel);
  if (!set) {
    set = new Set();
    channels.set(channel, set);
  }
  return set;
}

export class FakeRedisClient extends EventEmitter {
  constructor(options = {}) {
    super();
    this.options = options;
    this.status = 'ready';
    this.ready = true;
    this.connected = true;
    this.subscriptions = new Set();
  }

  isReady() { return this.status === 'ready'; }

  async connect() {
    this.status = 'ready';
    this.ready = true;
    this.connected = true;
    queueMicrotask(() => this.emit('ready'));
    return this;
  }

  async subscribe(channel) {
    const name = String(channel);
    this.subscriptions.add(name);
    listenersFor(name).add(this);
    return 1;
  }

  async unsubscribe(channel) {
    const name = String(channel);
    this.subscriptions.delete(name);
    listenersFor(name).delete(this);
    return 1;
  }

  async publish(channel, payload) {
    const name = String(channel);
    const targets = Array.from(listenersFor(name));
    for (const target of targets) queueMicrotask(() => target.emit('message', name, payload));
    return targets.length;
  }

  async sendCommand(args) {
    const command = String(args?.[0] || '').toUpperCase();
    switch (command) {
      case 'GET': return null;
      case 'HGETALL': return {};
      case 'SMEMBERS': return [];
      case 'SCARD': return 0;
      case 'SISMEMBER': return 0;
      case 'EXISTS': return 0;
      case 'SET': return 'OK';
      case 'SADD': return 1;
      case 'SREM': return 1;
      case 'HSET': return 1;
      case 'DEL': return 1;
      case 'EXPIRE': return 1;
      case 'PEXPIRE': return 1;
      case 'PUBLISH': return this.publish(args[1], args[2]);
      default: return 1;
    }
  }

  async quit() {
    for (const channel of this.subscriptions) listenersFor(channel).delete(this);
    this.subscriptions.clear();
    this.status = 'closed';
    this.ready = false;
    this.connected = false;
    this.emit('close');
    return 'OK';
  }

  disconnect() { void this.quit(); }
  close() { void this.quit(); }
}

export function createClient(options = {}) {
  return new FakeRedisClient(options);
}
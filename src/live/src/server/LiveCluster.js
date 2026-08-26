// src/rawnode-live/src/server/LiveCluster.js
'use strict';

import { randomUUID } from 'node:crypto';

export class LiveCluster {
  constructor({ redis = null, channel = 'rawnode:live', nodeId = null, runtime = null, logger = console } = {}) {
    this.redis = redis;
    this.channel = channel;
    this.nodeId = nodeId || process.env.NODE_ID || `node-${process.pid}-${randomUUID?.() || Date.now()}`;
    this.runtime = runtime;
    this.logger = logger;
    this.started = false;
    this.seen = new Set();
    this.maxSeen = 10_000;
  }

  async start() {
    if (this.started || !this.redis?.subscribe) return false;
    this.started = true;
    await this.redis.subscribe(this.channel, (message) => this._onMessage(message));
    return true;
  }

  async stop() {
    this.started = false;
    try { await this.redis?.unsubscribe?.(this.channel); } catch {}
  }

  async publish(type, payload = {}) {
    if (!this.redis?.publish) return false;
    const envelope = {
      id: randomUUID?.() || `${Date.now()}-${Math.random()}`,
      type,
      nodeId: this.nodeId,
      sentAt: Date.now(),
      payload,
    };
    await this.redis.publish(this.channel, JSON.stringify(envelope));
    return true;
  }

  async broadcast(room, event, payload) {
    return this.publish('broadcast', { room, event, payload });
  }

  _onMessage(raw) {
    let envelope;
    try { envelope = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return; }
    if (!envelope || envelope.nodeId === this.nodeId || !envelope.id) return;
    if (this.seen.has(envelope.id)) return;
    this.seen.add(envelope.id);
    if (this.seen.size > this.maxSeen) this.seen.delete(this.seen.values().next().value);

    try {
      if (envelope.type === 'broadcast') {
        this.runtime?.metrics?.inc?.('cluster_broadcasts_received_total');
        this.runtime?.onClusterBroadcast?.(envelope.payload);
      }
    } catch (error) {
      this.logger?.warn?.('[rawnode-live] cluster message failed:', error);
    }
  }
}

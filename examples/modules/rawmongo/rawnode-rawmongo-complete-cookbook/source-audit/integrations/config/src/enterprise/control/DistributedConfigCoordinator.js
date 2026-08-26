'use strict';

import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { ConfigError } from '../errors/ConfigError.js';

function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(signal.reason || new Error('aborted'));
    const timer = setTimeout(resolve, ms);
    signal?.addEventListener('abort', () => { clearTimeout(timer); reject(signal.reason || new Error('aborted')); }, { once: true });
  });
}

export class DistributedConfigCoordinator extends EventEmitter {
  constructor(config, transport, options = {}) {
    super();
    if (!config || typeof config.applyPatchEnvelope !== 'function') throw new TypeError('Config service with applyPatchEnvelope() is required');
    if (!transport || typeof transport.publish !== 'function') throw new TypeError('Transport with publish() is required');
    this.config = config;
    this.transport = transport;
    this.options = {
      channel: options.channel || 'rawnode:config:rollout',
      nodeId: options.nodeId || process.env.NODE_ID || `${process.pid}-${crypto.randomUUID()}`,
      policy: options.policy || 'all',
      quorum: Math.max(1, Number(options.quorum) || 1),
      timeoutMs: Math.max(100, Number(options.timeoutMs) || 15_000),
    };
    this.pending = new Map();
    this.subscription = null;
    this.started = false;
  }

  async start() {
    if (this.started) return this;
    const handler = (message) => this._receive(message).catch((error) => this.emit('error', error));
    if (typeof this.transport.subscribe === 'function') this.subscription = await this.transport.subscribe(this.options.channel, handler);
    else if (typeof this.transport.on === 'function') { this.transport.on(this.options.channel, handler); this.subscription = { unsubscribe: () => this.transport.off?.(this.options.channel, handler) }; }
    else throw new TypeError('Transport must support subscribe(channel, handler) or on(channel, handler)');
    this.started = true;
    return this;
  }

  async propose(envelope, options = {}) {
    await this.start();
    const rolloutId = options.rolloutId || crypto.randomUUID();
    const expectedNodes = new Set((options.nodes || []).map(String));
    const record = { rolloutId, accepted: new Map(), rejected: new Map(), expectedNodes, createdAt: Date.now() };
    this.pending.set(rolloutId, record);
    await this._publish({ type: 'proposal', rolloutId, envelope, coordinator: this.options.nodeId, policy: options.policy || this.options.policy, quorum: options.quorum || this.options.quorum });

    const deadline = Date.now() + (options.timeoutMs || this.options.timeoutMs);
    while (Date.now() < deadline) {
      if (this._satisfied(record, options)) break;
      await sleep(25, options.signal);
    }
    const satisfied = this._satisfied(record, options);
    if (!satisfied) {
      await this._publish({ type: 'abort', rolloutId, reason: 'timeout', coordinator: this.options.nodeId });
      this.pending.delete(rolloutId);
      throw new ConfigError('Distributed config rollout did not reach its acceptance policy', { code: 'CONFIG_ROLLOUT_TIMEOUT', stage: 'rollout', details: { rolloutId, accepted: Array.from(record.accepted.keys()), rejected: Array.from(record.rejected.keys()) } });
    }
    await this._publish({ type: 'commit', rolloutId, envelope, coordinator: this.options.nodeId });
    const result = await this.config.applyPatchEnvelope(envelope, { actor: options.actor || this.options.nodeId, source: 'distributed-rollout' });
    this.pending.delete(rolloutId);
    return { ...result, rolloutId, acceptedNodes: Array.from(record.accepted.keys()), rejectedNodes: Array.from(record.rejected.keys()) };
  }

  _satisfied(record, options = {}) {
    const policy = options.policy || this.options.policy;
    if (record.rejected.size && policy === 'all') return false;
    if (policy === 'quorum') return record.accepted.size >= Math.max(1, Number(options.quorum) || this.options.quorum);
    if (record.expectedNodes.size) return Array.from(record.expectedNodes).every((node) => record.accepted.has(node));
    return record.accepted.size >= 1;
  }

  async _receive(raw) {
    const message = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!message || message.nodeId === this.options.nodeId) return;
    if (message.type === 'proposal') {
      try {
        const envelope = message.envelope;
        const beforeHash = this.config.hash?.();
        const verification = await this.config.applyPatchEnvelope(envelope, { throw: true, dryRun: true, source: 'distributed-dry-run', actor: this.options.nodeId });
        await this._publish({ type: 'accept', rolloutId: message.rolloutId, nodeId: this.options.nodeId, beforeHash, verification });
      } catch (error) {
        await this._publish({ type: 'reject', rolloutId: message.rolloutId, nodeId: this.options.nodeId, error: { code: error.code, message: error.message } });
      }
      return;
    }
    if (message.type === 'accept' || message.type === 'reject') {
      const pending = this.pending.get(message.rolloutId);
      if (!pending) return;
      (message.type === 'accept' ? pending.accepted : pending.rejected).set(String(message.nodeId), message);
      this.emit(message.type, message);
      return;
    }
    if (message.type === 'commit') {
      const result = await this.config.applyPatchEnvelope(message.envelope, { actor: message.coordinator, source: 'distributed-rollout' });
      await this._publish({ type: 'committed', rolloutId: message.rolloutId, nodeId: this.options.nodeId, version: result.version, hash: result.hash });
    }
  }

  async _publish(message) {
    const payload = { ...message, nodeId: message.nodeId || this.options.nodeId, sentAt: Date.now() };
    return this.transport.publish(this.options.channel, payload);
  }

  async close() {
    await this.subscription?.unsubscribe?.();
    this.subscription = null; this.started = false; this.pending.clear(); this.removeAllListeners();
  }
}

export default DistributedConfigCoordinator;

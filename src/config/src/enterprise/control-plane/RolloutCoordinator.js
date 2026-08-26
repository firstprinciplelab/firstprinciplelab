'use strict';

import crypto from 'node:crypto';
import { EventEmitter } from 'node:events';
import { ConfigError } from '../errors/ConfigError.js';

function deadline(ms) {
  let timer;
  const promise = new Promise((resolve) => { timer = setTimeout(() => resolve({ timeout: true }), ms); timer.unref?.(); });
  return { promise, cancel: () => clearTimeout(timer) };
}

export class RolloutCoordinator extends EventEmitter {
  constructor(options = {}) {
    super();
    if (!options.transport) throw new TypeError('rollout transport required');
    this.transport = options.transport;
    this.kernel = options.kernel;
    this.channel = options.channel || 'rawnode:config:rollout';
    this.nodeId = options.nodeId || `${process.pid}-${crypto.randomUUID()}`;
    this.policy = options.policy || 'all';
    this.quorum = Math.max(1, Number(options.quorum || 1));
    this.timeoutMs = Math.max(100, Number(options.timeoutMs || 10_000));
    this.pending = new Map();
    this.subscription = null;
    this.started = false;
  }

  async start() {
    if (this.started) return this;
    const handler = (message) => this._receive(message);
    const result = await this.transport.subscribe(this.channel, handler);
    this.subscription = result || { unsubscribe: () => this.transport.unsubscribe?.(this.channel, handler) };
    await this.subscription.ready?.();
    this.started = true;
    return this;
  }

  async propose(envelope, options = {}) {
    await this.start();
    const rolloutId = options.rolloutId || envelope.id || crypto.randomUUID();
    const expectedNodes = new Set(options.nodes || []);
    const state = { rolloutId, expectedNodes, accepted: new Map(), rejected: new Map(), phase: 'prepare', envelope };
    this.pending.set(rolloutId, state);
    await this._publish({ type: 'prepare', rolloutId, from: this.nodeId, envelope });
    const clock = deadline(options.timeoutMs || this.timeoutMs);
    try {
      while (!this._satisfied(state, options)) {
        const wake = new Promise((resolve) => { state.wake = resolve; });
        const result = await Promise.race([wake, clock.promise]);
        if (result?.timeout) break;
      }
      if (!this._satisfied(state, options)) {
        await this._publish({ type: 'abort', rolloutId, from: this.nodeId, reason: 'timeout' });
        throw new ConfigError(`Configuration rollout timed out: ${rolloutId}`, { code: 'CONFIG_ROLLOUT_TIMEOUT', stage: 'rollout', details: this._summary(state) });
      }
      state.phase = 'commit';
      await this._publish({ type: 'commit', rolloutId, from: this.nodeId, envelope });
      const local = this.kernel ? await this.kernel.commit(await this._candidate(envelope), { source: 'distributed-rollout', actor: envelope.actor || this.nodeId }) : null;
      state.phase = 'committed';
      return { ok: true, ...this._summary(state), local };
    } finally { clock.cancel(); this.pending.delete(rolloutId); }
  }

  async _receive(raw) {
    let message;
    try { message = typeof raw === 'string' ? JSON.parse(raw) : raw; } catch { return false; }
    if (!message || message.from === this.nodeId) return false;
    if (message.type === 'prepare') {
      try {
        const candidate = await this._candidate(message.envelope);
        const prepared = this.kernel ? await this.kernel.prepare(candidate, { stage: 'rollout-dry-run', source: 'distributed-rollout' }) : { candidate };
        await this._publish({ type: 'accepted', rolloutId: message.rolloutId, from: this.nodeId, hash: this.kernel?.hash?.(), candidateHash: prepared.candidate ? undefined : null });
      } catch (error) {
        await this._publish({ type: 'rejected', rolloutId: message.rolloutId, from: this.nodeId, error: { code: error.code, message: error.message } });
      }
      return true;
    }
    if (message.type === 'commit') {
      try {
        if (this.kernel) await this.kernel.commit(await this._candidate(message.envelope), { source: 'distributed-rollout', actor: message.envelope?.actor || message.from });
        await this._publish({ type: 'committed', rolloutId: message.rolloutId, from: this.nodeId, version: this.kernel?.version?.(), hash: this.kernel?.hash?.() });
      } catch (error) { await this._publish({ type: 'commit-failed', rolloutId: message.rolloutId, from: this.nodeId, error: { code: error.code, message: error.message } }); }
      return true;
    }
    const state = this.pending.get(message.rolloutId);
    if (!state) return false;
    if (message.type === 'accepted') state.accepted.set(message.from, message);
    if (message.type === 'rejected' || message.type === 'commit-failed') state.rejected.set(message.from, message);
    state.wake?.();
    this.emit(message.type, message);
    return true;
  }

  async _candidate(envelope) {
    if (typeof this.kernel?.options?.applyEnvelope === 'function') return this.kernel.options.applyEnvelope(envelope, { dryRun: true });
    let candidate = this.kernel?.snapshot?.({ raw: false }) || {};
    const tx = this.kernel?.transaction?.({ source: 'rollout-dry-run' });
    if (!tx) return envelope.snapshot || candidate;
    for (const op of envelope.operations || envelope.ops || []) {
      if (op.op === 'set' || op.op === 'replace' || op.op === 'add') tx.set(op.path, op.value);
      else if (op.op === 'delete' || op.op === 'remove' || op.op === 'del') tx.delete(op.path);
      else if (op.op === 'merge') tx.merge(op.value, op.path || '');
    }
    candidate = tx.candidate;
    tx.rollback();
    return candidate;
  }

  _satisfied(state, options = {}) {
    if (state.rejected.size && (options.allowRejections !== true)) return false;
    const accepted = state.accepted.size + 1;
    const expected = state.expectedNodes.size ? state.expectedNodes.size : Number(options.expectedCount || this.quorum);
    if ((options.policy || this.policy) === 'quorum') return accepted >= Number(options.quorum || this.quorum);
    if ((options.policy || this.policy) === 'best-effort') return accepted >= 1;
    return accepted >= Math.max(1, expected);
  }

  _summary(state) { return { rolloutId: state.rolloutId, phase: state.phase, accepted: Array.from(state.accepted.keys()), rejected: Array.from(state.rejected.entries()), expected: Array.from(state.expectedNodes) }; }
  async _publish(message) { return this.transport.publish(this.channel, JSON.stringify({ schemaVersion: 1, at: Date.now(), ...message })); }

  async close() { try { await this.subscription?.unsubscribe?.(); } catch {} this.subscription = null; this.started = false; this.pending.clear(); this.removeAllListeners(); }
}

export default RolloutCoordinator;

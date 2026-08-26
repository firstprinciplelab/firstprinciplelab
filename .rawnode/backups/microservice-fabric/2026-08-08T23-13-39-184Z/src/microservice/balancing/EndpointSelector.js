'use strict';

import { createHash, randomInt } from 'node:crypto';
import { ServiceNotFoundError } from '../errors/MicroserviceError.js';

export class EndpointSelector {
  constructor(options = {}) { this.strategy = options.strategy || 'ewma'; this.localFirst = options.localFirst !== false; this.cursor = new Map(); this.state = new Map(); }
  select(instances, options = {}) {
    let candidates = (instances || []).filter(Boolean);
    if (options.exclude?.size) candidates = candidates.filter((entry) => !options.exclude.has(entry.instanceId));
    if (options.transports?.length) candidates = candidates.filter((entry) => options.transports.some((transport) => entry.endpoint(transport)));
    if (this.localFirst && options.preferLocal !== false) { const local = candidates.filter((entry) => entry.endpoint('local')); if (local.length) candidates = local; }
    if (!candidates.length) throw new ServiceNotFoundError(options.service || 'unknown', { code: 'MICROSERVICE_NO_SELECTABLE_ENDPOINTS' });
    const strategy = options.strategy || this.strategy;
    if (strategy === 'random') return candidates[randomInt(candidates.length)];
    if (strategy === 'rendezvous') return rendezvous(candidates, options.partitionKey || options.correlationId || 'default');
    if (strategy === 'least-outstanding') return [...candidates].sort((a, b) => this.endpointState(a).outstanding - this.endpointState(b).outstanding || b.weight - a.weight)[0];
    if (strategy === 'ewma') return [...candidates].sort((a, b) => score(this.endpointState(a), a.weight) - score(this.endpointState(b), b.weight))[0];
    const key = options.service || candidates[0].service; const index = this.cursor.get(key) || 0; this.cursor.set(key, (index + 1) % candidates.length); return candidates[index % candidates.length];
  }
  endpointState(instance) { const key = instance.instanceId; let value = this.state.get(key); if (!value) { value = { outstanding: 0, ewmaMs: 1, successes: 0, failures: 0, lastFailureAt: 0 }; this.state.set(key, value); } return value; }
  begin(instance) { const state = this.endpointState(instance); state.outstanding++; return { finish: (result = {}) => { state.outstanding = Math.max(0, state.outstanding - 1); const latency = Math.max(0.01, Number(result.durationMs) || 0.01); state.ewmaMs = state.ewmaMs * 0.8 + latency * 0.2; if (result.ok === false) { state.failures++; state.lastFailureAt = Date.now(); } else state.successes++; } }; }
  snapshot() { return { strategy: this.strategy, localFirst: this.localFirst, endpoints: Object.fromEntries(this.state) }; }
}
function score(state, weight) { return (state.ewmaMs * (state.outstanding + 1)) / Math.max(0.001, Number(weight) || 1); }
function rendezvous(candidates, key) { let selected = null; let selectedScore = -1n; for (const candidate of candidates) { const digest = createHash('sha256').update(`${key}\0${candidate.instanceId}`).digest(); const value = digest.readBigUInt64BE(0) * BigInt(Math.max(1, Math.floor(candidate.weight))); if (value > selectedScore) { selectedScore = value; selected = candidate; } } return selected; }
export default EndpointSelector;

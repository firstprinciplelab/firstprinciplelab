'use strict';

import { createHash, randomInt } from 'node:crypto';
import { ServiceNotFoundError } from '../errors/MicroserviceError.js';

export class EndpointSelector {
  constructor(options = {}) {
    this.strategy = options.strategy || 'ewma';
    this.localFirst = options.localFirst !== false;
    this.healthEjectionMs = Math.max(0, Number(options.healthEjectionMs) || 0);
    this.allowEjectedFallback = options.allowEjectedFallback === true;
    this.maxEndpoints = Math.max(1, Number(options.maxEndpoints) || 10_000);
    this.cursor = new Map();
    this.state = new Map();
    this.stats = { selected: 0, ejected: 0, fallbackProbes: 0, failures: 0, successes: 0 };
  }

  select(instances, options = {}) {
    let candidates = (instances || []).filter(Boolean);
    if (options.exclude?.size) candidates = candidates.filter((entry) => !options.exclude.has(entry.instanceId));
    if (options.transports?.length) {
      candidates = candidates.filter((entry) => options.transports.some((transport) => entry.endpoint(transport)));
    }
    if (this.localFirst && options.preferLocal !== false) {
      const local = candidates.filter((entry) => entry.endpoint('local'));
      if (local.length) candidates = local;
    }

    const now = Number(options.now || Date.now());
    const allCandidates = candidates;
    const healthy = candidates.filter((entry) => this.endpointState(entry).ejectedUntil <= now);
    if (healthy.length) candidates = healthy;
    else if (allCandidates.length && (options.allowEjectedFallback ?? this.allowEjectedFallback)) {
      candidates = [leastRecentlyFailed(allCandidates, this)];
      this.stats.fallbackProbes++;
    } else if (allCandidates.length) {
      throw new ServiceNotFoundError(options.service || allCandidates[0]?.service || 'unknown', {
        code: 'MICROSERVICE_ALL_ENDPOINTS_EJECTED',
        details: {
          healthEjectionMs: this.healthEjectionMs,
          endpoints: allCandidates.map((entry) => ({
            instanceId: entry.instanceId,
            ejectedUntil: this.endpointState(entry).ejectedUntil,
          })),
        },
      });
    }

    if (!candidates.length) {
      throw new ServiceNotFoundError(options.service || 'unknown', {
        code: 'MICROSERVICE_NO_SELECTABLE_ENDPOINTS',
        details: { excluded: options.exclude?.size || 0 },
      });
    }

    const strategy = options.strategy || this.strategy;
    let selected;
    if (strategy === 'random') selected = candidates[randomInt(candidates.length)];
    else if (strategy === 'rendezvous') selected = rendezvous(candidates, options.partitionKey || options.correlationId || 'default');
    else if (strategy === 'least-outstanding') {
      selected = [...candidates].sort((a, b) => this.endpointState(a).outstanding - this.endpointState(b).outstanding || b.weight - a.weight)[0];
    } else if (strategy === 'ewma') {
      selected = [...candidates].sort((a, b) => score(this.endpointState(a), a.weight) - score(this.endpointState(b), b.weight))[0];
    } else {
      const key = options.service || candidates[0].service;
      const index = this.cursor.get(key) || 0;
      this.cursor.set(key, (index + 1) % candidates.length);
      selected = candidates[index % candidates.length];
    }
    this.stats.selected++;
    return selected;
  }

  endpointState(instance) {
    const key = instance.instanceId;
    let value = this.state.get(key);
    if (!value) {
      this.ensureCapacity();
      value = {
        outstanding: 0,
        ewmaMs: 1,
        successes: 0,
        failures: 0,
        consecutiveFailures: 0,
        lastFailureAt: 0,
        lastSuccessAt: 0,
        lastUsedAt: Date.now(),
        ejectedUntil: 0,
      };
      this.state.set(key, value);
    }
    value.lastUsedAt = Date.now();
    return value;
  }

  begin(instance) {
    const state = this.endpointState(instance);
    state.outstanding++;
    let finished = false;
    return {
      finish: (result = {}) => {
        if (finished) return false;
        finished = true;
        state.outstanding = Math.max(0, state.outstanding - 1);
        const latency = Math.max(0.01, Number(result.durationMs) || 0.01);
        state.ewmaMs = state.ewmaMs * 0.8 + latency * 0.2;
        if (result.ok === false) this.markFailure(instance, result);
        else this.markSuccess(instance, result);
        return true;
      },
    };
  }

  markFailure(instance, options = {}) {
    const state = this.endpointState(instance);
    const now = Number(options.now || Date.now());
    state.failures++;
    state.consecutiveFailures++;
    state.lastFailureAt = now;
    const duration = Math.max(0, Number(options.ejectionMs ?? this.healthEjectionMs));
    if (duration > 0) {
      const wasEjected = state.ejectedUntil > now;
      state.ejectedUntil = Math.max(state.ejectedUntil, now + duration);
      if (!wasEjected) this.stats.ejected++;
    }
    this.stats.failures++;
    return state;
  }

  markSuccess(instance, options = {}) {
    const state = this.endpointState(instance);
    state.successes++;
    state.consecutiveFailures = 0;
    state.lastSuccessAt = Number(options.now || Date.now());
    state.ejectedUntil = 0;
    this.stats.successes++;
    return state;
  }

  ensureCapacity() {
    while (this.state.size >= this.maxEndpoints) {
      let selected = null;
      for (const [key, value] of this.state) {
        if (value.outstanding > 0) continue;
        if (!selected || value.lastUsedAt < selected[1].lastUsedAt) selected = [key, value];
      }
      if (!selected) break;
      this.state.delete(selected[0]);
    }
  }

  snapshot() {
    return {
      strategy: this.strategy,
      localFirst: this.localFirst,
      healthEjectionMs: this.healthEjectionMs,
      allowEjectedFallback: this.allowEjectedFallback,
      maxEndpoints: this.maxEndpoints,
      stats: { ...this.stats },
      endpoints: Object.fromEntries(this.state),
    };
  }
}

function score(state, weight) {
  return (state.ewmaMs * (state.outstanding + 1) * (1 + state.consecutiveFailures))
    / Math.max(0.001, Number(weight) || 1);
}
function leastRecentlyFailed(candidates, selector) {
  return [...candidates].sort((a, b) => selector.endpointState(a).lastFailureAt - selector.endpointState(b).lastFailureAt)[0];
}
function rendezvous(candidates, key) {
  let selected = null;
  let selectedScore = -1n;
  for (const candidate of candidates) {
    const digest = createHash('sha256').update(`${key}\0${candidate.instanceId}`).digest();
    const value = digest.readBigUInt64BE(0) * BigInt(Math.max(1, Math.floor(candidate.weight)));
    if (value > selectedScore) { selectedScore = value; selected = candidate; }
  }
  return selected;
}

export default EndpointSelector;

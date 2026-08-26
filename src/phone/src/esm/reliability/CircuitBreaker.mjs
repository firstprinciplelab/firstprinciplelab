
'use strict';

import { CircuitOpenError } from '../errors/PhoneError.mjs';

export class CircuitBreaker {
  constructor(options = {}) {
    this.failureThreshold = Math.max(1, Number(options.failureThreshold || 5));
    this.successThreshold = Math.max(1, Number(options.successThreshold || 2));
    this.openMs = Math.max(1, Number(options.openMs || 30_000));
    this.halfOpenMaxCalls = Math.max(1, Number(options.halfOpenMaxCalls || 1));
    this.states = new Map();
  }

  _state(provider) {
    let state = this.states.get(provider);
    if (!state) {
      state = { status: 'closed', failures: 0, successes: 0, openedAt: 0, halfOpenInFlight: 0, lastError: null };
      this.states.set(provider, state);
    }
    if (state.status === 'open' && Date.now() - state.openedAt >= this.openMs) {
      state.status = 'half-open'; state.successes = 0; state.halfOpenInFlight = 0;
    }
    return state;
  }

  before(provider) {
    const state = this._state(provider);
    if (state.status === 'open') throw new CircuitOpenError(provider, { details: { openedAt: state.openedAt } });
    if (state.status === 'half-open') {
      if (state.halfOpenInFlight >= this.halfOpenMaxCalls) throw new CircuitOpenError(provider, { details: { halfOpen: true } });
      state.halfOpenInFlight += 1;
    }
    return state.status;
  }

  success(provider) {
    const state = this._state(provider);
    if (state.status === 'half-open') {
      state.halfOpenInFlight = Math.max(0, state.halfOpenInFlight - 1);
      state.successes += 1;
      if (state.successes >= this.successThreshold) Object.assign(state, { status: 'closed', failures: 0, successes: 0, openedAt: 0, lastError: null });
    } else state.failures = 0;
  }

  neutral(provider) {
    const state = this._state(provider);
    if (state.status === 'half-open') state.halfOpenInFlight = Math.max(0, state.halfOpenInFlight - 1);
  }

  failure(provider, error) {
    const state = this._state(provider);
    state.lastError = { code: error?.code, message: error?.message, at: Date.now() };
    if (state.status === 'half-open') {
      state.halfOpenInFlight = Math.max(0, state.halfOpenInFlight - 1);
      state.status = 'open'; state.openedAt = Date.now(); state.failures = this.failureThreshold;
      return;
    }
    state.failures += 1;
    if (state.failures >= this.failureThreshold) { state.status = 'open'; state.openedAt = Date.now(); }
  }

  snapshot() {
    const output = {};
    for (const [provider, state] of this.states) output[provider] = { ...state };
    return output;
  }
  reset(provider = null) { if (provider) this.states.delete(provider); else this.states.clear(); }
}

export default CircuitBreaker;

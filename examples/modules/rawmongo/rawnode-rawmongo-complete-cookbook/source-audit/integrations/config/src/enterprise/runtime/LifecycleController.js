'use strict';

import { ConfigLifecycleError } from '../errors/ConfigError.js';

const TRANSITIONS = Object.freeze({
  new: new Set(['booting', 'closing', 'closed']),
  booting: new Set(['ready', 'degraded', 'closing']),
  ready: new Set(['reloading', 'degraded', 'closing']),
  reloading: new Set(['ready', 'degraded', 'closing']),
  degraded: new Set(['reloading', 'ready', 'closing']),
  closing: new Set(['closed']),
  closed: new Set([]),
});

export class LifecycleController {
  constructor() {
    this.state = 'new';
    this.generation = 0;
    this.inFlight = new Map();
    this.lastError = null;
  }

  transition(next, options = {}) {
    if (next === this.state) return this.state;
    const allowed = TRANSITIONS[this.state] || new Set();
    if (!allowed.has(next) && options.force !== true) {
      throw new ConfigLifecycleError(`Invalid config lifecycle transition ${this.state} -> ${next}`, {
        code: 'CONFIG_LIFECYCLE_TRANSITION_INVALID',
        details: { from: this.state, to: next },
      });
    }
    this.state = next;
    return this.state;
  }

  nextGeneration() { this.generation += 1; return this.generation; }
  isCurrent(generation) { return generation === this.generation; }

  singleFlight(name, factory) {
    if (this.inFlight.has(name)) return this.inFlight.get(name);
    const promise = Promise.resolve().then(factory).finally(() => {
      if (this.inFlight.get(name) === promise) this.inFlight.delete(name);
    });
    this.inFlight.set(name, promise);
    return promise;
  }

  snapshot() {
    return Object.freeze({
      state: this.state,
      generation: this.generation,
      operations: Array.from(this.inFlight.keys()),
      lastError: this.lastError,
    });
  }
}

export default LifecycleController;

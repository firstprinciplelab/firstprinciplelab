'use strict';

import { RawMongoError } from '../errors.js';

export class RawMongoStateTransitionError extends RawMongoError {
  constructor(message, options = {}) {
    super(message, {
      name: 'RawMongoStateTransitionError',
      code: 'RAWMONGO_INVALID_STATE_TRANSITION',
      retryable: false,
      ...options,
    });
  }
}

/** Small deterministic state machine used by clients, pools, cursors and operations. */
export class StateMachine {
  constructor(options = {}) {
    this.name = String(options.name || 'rawmongo-state');
    this.state = String(options.initial || 'idle');
    this.transitions = new Map();
    this.historyLimit = Math.max(0, Number(options.historyLimit ?? 64) | 0);
    this.history = [];
    this.terminal = new Set((options.terminal || []).map(String));
    for (const [from, targets] of Object.entries(options.transitions || {})) {
      this.transitions.set(String(from), new Set((Array.isArray(targets) ? targets : [targets]).map(String)));
    }
  }

  can(next) {
    const target = String(next);
    if (target === this.state) return true;
    return this.transitions.get(this.state)?.has(target) === true;
  }

  transition(next, metadata = null) {
    const target = String(next);
    if (!this.can(target)) {
      throw new RawMongoStateTransitionError(
        `Invalid ${this.name} transition: ${this.state} -> ${target}.`,
        { details: { machine: this.name, from: this.state, to: target, metadata } },
      );
    }
    const previous = this.state;
    this.state = target;
    if (this.historyLimit > 0 && previous !== target) {
      this.history.push(Object.freeze({ from: previous, to: target, at: Date.now(), metadata }));
      if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit);
    }
    return this.state;
  }

  assert(...states) {
    const accepted = states.flat().map(String);
    if (!accepted.includes(this.state)) {
      throw new RawMongoStateTransitionError(`${this.name} is in state [${this.state}], expected one of [${accepted.join(', ')}].`, {
        details: { machine: this.name, state: this.state, expected: accepted },
      });
    }
    return this;
  }

  get terminalState() { return this.terminal.has(this.state); }
  snapshot() { return Object.freeze({ name: this.name, state: this.state, terminal: this.terminalState, history: Object.freeze(this.history.slice()) }); }
}

export default StateMachine;

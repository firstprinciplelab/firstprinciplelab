'use strict';

export class NavigatorResult {
  constructor(status, options = {}) {
    this.status = status;
    this.tokens = Object.freeze([...(options.tokens || [])].map(String));
    this.path = options.path || '';
    this.reason = options.reason || null;
    this.data = options.data || null;
    Object.freeze(this);
  }

  get selected() { return this.status === 'selected'; }
  get cancelled() { return this.status === 'cancelled'; }
  get displayed() { return this.status === 'displayed'; }

  static selected(tokens, options = {}) { return new NavigatorResult('selected', { ...options, tokens }); }
  static cancelled(reason = 'cancelled', options = {}) { return new NavigatorResult('cancelled', { ...options, reason }); }
  static displayed(data, options = {}) { return new NavigatorResult('displayed', { ...options, data }); }
}

export default NavigatorResult;

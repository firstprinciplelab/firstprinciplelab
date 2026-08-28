'use strict';

export class FaultInjector {
  constructor() { this.rules = []; }
  when(predicate, action, options = {}) {
    if (typeof predicate !== 'function' || typeof action !== 'function') throw new TypeError('FaultInjector.when() requires predicate and action functions.');
    this.rules.push({ predicate, action, remaining: options.times == null ? Infinity : Math.max(0, Number(options.times)) });
    return this;
  }
  async apply(context) {
    for (const rule of this.rules) {
      if (rule.remaining <= 0 || !rule.predicate(context)) continue;
      rule.remaining--;
      return rule.action(context);
    }
    return undefined;
  }
  clear() { this.rules.length = 0; }
}

'use strict';

function operationName(value) { return String(value || '*').trim().toUpperCase(); }
function sleep(ms) { return new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0))); }

export class FaultInjector {
  constructor(options = {}) {
    this.maxRules = Math.max(1, Number(options.maxRules) || 256);
    this.rules = [];
    this.stats = { matched: 0, failed: 0, delayed: 0, returned: 0, exhausted: 0 };
  }

  when(operation, options = {}) {
    if (this.rules.length >= this.maxRules) throw new Error(`FaultInjector rule limit exceeded [${this.maxRules}].`);
    const rule = {
      operation: operationName(operation),
      remaining: Math.max(1, Number(options.times) || 1),
      delayMs: Math.max(0, Number(options.delayMs) || 0),
      hasResult: Object.prototype.hasOwnProperty.call(options, 'result'),
      result: options.result,
      error: options.error,
      predicate: typeof options.predicate === 'function' ? options.predicate : null,
      label: options.label || null,
    };
    this.rules.push(rule);
    return this;
  }

  add(rule = {}) { return this.when(rule.operation || rule.command || '*', rule); }
  failNext(operation = '*', error = new Error('Injected fault.'), times = 1) { return this.when(operation, { error, times }); }
  delayNext(operation = '*', delayMs = 1, times = 1) { return this.when(operation, { delayMs, times }); }
  returnNext(operation = '*', result = undefined, times = 1) { return this.when(operation, { result, times }); }
  clear() { const count = this.rules.length; this.rules.length = 0; return count; }

  _take(operation, args) {
    const normalized = operationName(operation);
    const index = this.rules.findIndex((rule) => (rule.operation === '*' || rule.operation === normalized) && (!rule.predicate || rule.predicate(args, normalized)));
    if (index < 0) return null;
    const rule = this.rules[index];
    rule.remaining--;
    this.stats.matched++;
    if (rule.remaining <= 0) { this.rules.splice(index, 1); this.stats.exhausted++; }
    return rule;
  }

  run(operation, callback, context = undefined, args = []) {
    const rule = this._take(operation, args);
    if (!rule) return callback.call(context);
    const asyncTarget = callback?.constructor?.name === 'AsyncFunction';
    if (rule.error) {
      this.stats.failed++;
      if (rule.delayMs > 0) { this.stats.delayed++; return sleep(rule.delayMs).then(() => { throw rule.error; }); }
      if (asyncTarget) return Promise.reject(rule.error);
      throw rule.error;
    }
    if (rule.hasResult) {
      this.stats.returned++;
      const value = typeof rule.result === 'function' ? rule.result(...args) : rule.result;
      if (rule.delayMs > 0) { this.stats.delayed++; return sleep(rule.delayMs).then(() => value); }
      return asyncTarget ? Promise.resolve(value) : value;
    }
    if (rule.delayMs > 0) { this.stats.delayed++; return sleep(rule.delayMs).then(() => callback.call(context)); }
    return callback.call(context);
  }

  wrap(target) {
    if (!target || (typeof target !== 'object' && typeof target !== 'function')) throw new TypeError('FaultInjector.wrap() requires an object.');
    const injector = this;
    return new Proxy(target, {
      get(object, property, receiver) {
        const value = Reflect.get(object, property, receiver);
        if (typeof value !== 'function') return value;
        return function injectedMethod(...args) {
          const command = property === 'sendCommand' && Array.isArray(args[0]) ? args[0][0] : property;
          const invoke = value.constructor?.name === 'AsyncFunction'
            ? async () => Reflect.apply(value, object, args)
            : () => Reflect.apply(value, object, args);
          return injector.run(command, invoke, object, args);
        };
      },
    });
  }

  snapshot() { return Object.freeze({ rules: this.rules.map((rule) => ({ operation: rule.operation, remaining: rule.remaining, delayMs: rule.delayMs, label: rule.label })), stats: { ...this.stats } }); }
}

export default FaultInjector;

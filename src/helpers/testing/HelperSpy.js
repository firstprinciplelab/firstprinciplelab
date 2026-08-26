'use strict';

export class HelperSpy {
  constructor(implementation = (...args) => args[0]) {
    if (typeof implementation !== 'function') throw new TypeError('HelperSpy requires an implementation function.');
    this.implementation = implementation;
    this.calls = [];
    this.handler = (execution, ...args) => {
      this.calls.push(Object.freeze({ execution, args: Object.freeze([...args]), at: Date.now() }));
      return this.implementation(...args);
    };
  }
  get count() { return this.calls.length; }
  called() { return this.count > 0; }
  calledWith(...expected) { return this.calls.some((call) => expected.every((value, index) => Object.is(call.args[index], value))); }
  reset() { this.calls.length = 0; return this; }
  last() { return this.calls.at(-1) || null; }
}

export function overrideHelper(runtime, name, implementation, options = {}) {
  const original = runtime.registry.resolve(name, { required: false });
  if (original) runtime.registry.remove(original.name);
  const spy = implementation instanceof HelperSpy ? implementation : new HelperSpy(implementation);
  runtime.register({
    ...(original?.toJSON?.() || {}),
    ...options,
    name: original?.name || name,
    aliases: original ? [...original.aliases] : (options.aliases || []),
    handler: spy.handler,
    owner: options.owner || 'testing',
  }, { collisionPolicy: 'replace', aliasCollisionPolicy: 'replace' });
  runtime.compile({ freeze: false });
  return Object.freeze({
    spy,
    restore() {
      runtime.registry.remove(name);
      if (original) runtime.register(original, { collisionPolicy: 'replace', aliasCollisionPolicy: 'replace' });
      runtime.compile({ freeze: false });
    },
  });
}

export default HelperSpy;

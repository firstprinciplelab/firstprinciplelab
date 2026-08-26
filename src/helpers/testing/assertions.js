'use strict';

import assert from 'node:assert/strict';

export function assertHelperRegistered(runtime, name) { assert.equal(runtime.has(name), true, `Expected helper '${name}' to be registered.`); }
export function assertHelperNotRegistered(runtime, name) { assert.equal(runtime.has(name), false, `Expected helper '${name}' not to be registered.`); }
export function assertHelperExposed(runtime, name, target) {
  const definition = runtime.definition(name);
  assert.equal(runtime.policy.allowsExposure(definition, target), true, `Expected helper '${name}' to be exposed to '${target}'.`);
}
export function assertHelperNotExposed(runtime, name, target) {
  const definition = runtime.definition(name);
  assert.equal(runtime.policy.allowsExposure(definition, target), false, `Expected helper '${name}' not to be exposed to '${target}'.`);
}
export function assertHelperCalled(spy, count = 1) { assert.equal(spy.count, count, `Expected helper to be called ${count} time(s), received ${spy.count}.`); }
export function assertHelperCalledWith(spy, ...args) { assert.equal(spy.calledWith(...args), true, 'Expected helper to be called with the supplied arguments.'); }

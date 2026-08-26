'use strict';

let activeEffect = null;
let activeCleanup = null;

export function signal(initial) {
  let value = initial;
  const subscribers = new Set();
  const accessor = function signalAccessor(next) {
    if (arguments.length === 0) {
      if (activeEffect) subscribers.add(activeEffect);
      return value;
    }
    if (Object.is(value, next)) return value;
    value = next;
    for (const subscriber of [...subscribers]) subscriber();
    return value;
  };
  accessor.peek = () => value;
  accessor.set = (next) => accessor(next);
  accessor.update = (fn) => accessor(fn(value));
  return accessor;
}

export function computed(getter) {
  return function computedAccessor() { return getter(); };
}

export function effect(fn) {
  const runner = () => {
    const previous = activeEffect;
    activeEffect = runner;
    try { return fn(); }
    finally { activeEffect = previous; }
  };
  runner();
  return () => {};
}

export function batch(fn) { return fn(); }
export function onCleanup(fn) { activeCleanup = fn; return fn; }
export function watch(source, callback) {
  let previous = source();
  return effect(() => {
    const next = source();
    if (!Object.is(previous, next)) {
      const old = previous;
      previous = next;
      callback(next, old);
    }
  });
}
export function disposeValidationCleanup() {
  const cleanup = activeCleanup;
  activeCleanup = null;
  cleanup?.();
}

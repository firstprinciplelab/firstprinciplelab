'use strict';

import { isDeepStrictEqual } from 'node:util';
import { AssertionError } from '../runtime/errors.mjs';
import { currentExecutionContext } from '../runtime/ExecutionContext.mjs';
import { equals, formatDiff, formatValue, matchObject } from './diff.mjs';
import { asymmetricFactories } from './asymmetric.mjs';

const customMatchers = new Map();

function isPromiseLike(value) { return value && typeof value.then === 'function'; }

function getPath(object, path) {
  const parts = Array.isArray(path) ? path : String(path).split('.').filter(Boolean);
  let cursor = object;
  for (const part of parts) {
    if (cursor == null || !(part in Object(cursor))) return { found: false, value: undefined };
    cursor = cursor[part];
  }
  return { found: true, value: cursor };
}

function recordAssertion(error = null, soft = false) {
  const context = currentExecutionContext();
  if (context?.assertions) {
    context.assertions.count++;
    if (error && soft) context.assertions.softFailures.push(error);
  }
  if (error && !soft) throw error;
  return true;
}

function makeFailure(matcher, actual, expected, message, diff = undefined) {
  return new AssertionError(message || `Expectation failed: ${matcher}`, {
    matcher,
    actual,
    expected,
    diff: diff === undefined ? formatDiff(actual, expected) : diff,
  });
}

export class Expectation {
  constructor(actual, options = {}) {
    this.actual = actual;
    this.inverse = options.inverse === true;
    this.promiseMode = options.promiseMode || null;
    this.soft = options.soft === true;
  }

  get not() { return new Expectation(this.actual, { inverse: !this.inverse, promiseMode: this.promiseMode, soft: this.soft }); }
  get resolves() { return new Expectation(this.actual, { inverse: this.inverse, promiseMode: 'resolves', soft: this.soft }); }
  get rejects() { return new Expectation(this.actual, { inverse: this.inverse, promiseMode: 'rejects', soft: this.soft }); }

  _apply(matcher, expected, predicate, message) {
    const settle = (actual, value) => {
      let passed = Boolean(value?.pass ?? value);
      if (this.inverse) passed = !passed;
      if (passed) return recordAssertion(null, this.soft);
      const matcherMessage = value && typeof value === 'object' && typeof value.message === 'function'
        ? value.message()
        : undefined;
      const text = matcherMessage || (typeof message === 'function' ? message(actual, expected, this.inverse) : message);
      return recordAssertion(makeFailure(matcher, actual, expected, text), this.soft);
    };
    const execute = (actual) => {
      let outcome;
      try { outcome = predicate(actual); }
      catch (error) { return recordAssertion(error, this.soft); }
      if (isPromiseLike(outcome)) {
        return Promise.resolve(outcome).then(
          (value) => settle(actual, value),
          (error) => recordAssertion(error, this.soft),
        );
      }
      return settle(actual, outcome);
    };

    if (!this.promiseMode) return execute(this.actual);
    if (!isPromiseLike(this.actual)) {
      return Promise.resolve(recordAssertion(makeFailure(matcher, this.actual, expected, `Expected a Promise for .${this.promiseMode}.`), this.soft));
    }
    if (this.promiseMode === 'resolves') {
      return Promise.resolve(this.actual).then(execute, (error) => recordAssertion(makeFailure(matcher, error, expected, `Expected Promise to resolve, but it rejected with ${formatValue(error)}.`), this.soft));
    }
    return Promise.resolve(this.actual).then(
      (value) => recordAssertion(makeFailure(matcher, value, expected, `Expected Promise to reject, but it resolved with ${formatValue(value)}.`), this.soft),
      execute,
    );
  }

  toBe(expected) { return this._apply('toBe', expected, (actual) => Object.is(actual, expected), (actual) => `Expected ${formatValue(actual)} ${this.inverse ? 'not ' : ''}to be ${formatValue(expected)}.`); }
  toEqual(expected) { return this._apply('toEqual', expected, (actual) => equals(actual, expected)); }
  toStrictEqual(expected) { return this._apply('toStrictEqual', expected, (actual) => isDeepStrictEqual(actual, expected)); }
  toMatchObject(expected) { return this._apply('toMatchObject', expected, (actual) => matchObject(actual, expected)); }
  toBeTruthy() { return this._apply('toBeTruthy', true, (actual) => Boolean(actual)); }
  toBeFalsy() { return this._apply('toBeFalsy', false, (actual) => !actual); }
  toBeNull() { return this._apply('toBeNull', null, (actual) => actual === null); }
  toBeUndefined() { return this._apply('toBeUndefined', undefined, (actual) => actual === undefined); }
  toBeDefined() { return this._apply('toBeDefined', 'defined', (actual) => actual !== undefined); }
  toBeNaN() { return this._apply('toBeNaN', NaN, (actual) => Number.isNaN(actual)); }
  toBeInstanceOf(expected) { return this._apply('toBeInstanceOf', expected, (actual) => actual instanceof expected); }
  toBeGreaterThan(expected) { return this._apply('toBeGreaterThan', expected, (actual) => actual > expected); }
  toBeGreaterThanOrEqual(expected) { return this._apply('toBeGreaterThanOrEqual', expected, (actual) => actual >= expected); }
  toBeLessThan(expected) { return this._apply('toBeLessThan', expected, (actual) => actual < expected); }
  toBeLessThanOrEqual(expected) { return this._apply('toBeLessThanOrEqual', expected, (actual) => actual <= expected); }
  toBeCloseTo(expected, digits = 2) { return this._apply('toBeCloseTo', expected, (actual) => typeof actual === 'number' && Math.abs(actual - expected) < Math.pow(10, -digits) / 2); }
  toMatch(expected) { return this._apply('toMatch', expected, (actual) => {
    if (typeof actual !== 'string') return false;
    if (!(expected instanceof RegExp)) return actual.includes(String(expected));
    expected.lastIndex = 0;
    return expected.test(actual);
  }); }
  toContain(expected) { return this._apply('toContain', expected, (actual) => typeof actual?.includes === 'function' && actual.includes(expected)); }
  toContainEqual(expected) { return this._apply('toContainEqual', expected, (actual) => Array.isArray(actual) && actual.some((value) => equals(value, expected))); }
  toHaveLength(expected) { return this._apply('toHaveLength', expected, (actual) => actual != null && actual.length === expected); }
  toHaveProperty(path, expected = undefined) {
    const supplied = arguments.length > 1;
    return this._apply('toHaveProperty', supplied ? expected : path, (actual) => {
      const result = getPath(actual, path);
      return result.found && (!supplied || equals(result.value, expected));
    });
  }

  toThrow(expected = undefined) {
    return this._apply('toThrow', expected, (actual) => {
      let error;
      if (typeof actual === 'function') {
        try { actual(); } catch (caught) { error = caught; }
      } else if (actual instanceof Error) error = actual;
      if (!error) return false;
      if (expected === undefined) return true;
      if (typeof expected === 'string') return String(error.message || error).includes(expected);
      if (expected instanceof RegExp) return expected.test(String(error.message || error));
      if (typeof expected === 'function') return error instanceof expected;
      if (expected && typeof expected === 'object') return matchObject(error, expected);
      return false;
    });
  }

  toHaveBeenCalled() { return this._apply('toHaveBeenCalled', true, (actual) => Array.isArray(actual?.mock?.calls) && actual.mock.calls.length > 0); }
  toHaveBeenCalledTimes(expected) { return this._apply('toHaveBeenCalledTimes', expected, (actual) => actual?.mock?.calls?.length === expected); }
  toHaveBeenCalledWith(...expected) { return this._apply('toHaveBeenCalledWith', expected, (actual) => actual?.mock?.calls?.some((call) => equals(call, expected))); }
  toHaveBeenLastCalledWith(...expected) { return this._apply('toHaveBeenLastCalledWith', expected, (actual) => equals(actual?.mock?.calls?.at(-1), expected)); }
  toHaveReturned() { return this._apply('toHaveReturned', true, (actual) => actual?.mock?.results?.some((result) => result.type === 'return')); }
  toHaveReturnedWith(expected) { return this._apply('toHaveReturnedWith', expected, (actual) => actual?.mock?.results?.some((result) => result.type === 'return' && equals(result.value, expected))); }

  toMatchSnapshot(name) {
    const context = currentExecutionContext();
    if (!context?.snapshots) return recordAssertion(makeFailure('toMatchSnapshot', this.actual, name, 'Snapshot assertions require the RawNode Test execution context.'), this.soft);
    try {
      const result = context.snapshots.match(this.actual, name);
      if (this.inverse ? result.matched : !result.matched) {
        return recordAssertion(makeFailure('toMatchSnapshot', result.actual, result.expected, result.message, result.diff), this.soft);
      }
      return recordAssertion(null, this.soft);
    } catch (error) { return recordAssertion(error, this.soft); }
  }

  toMatchInlineSnapshot(expected) {
    return this._apply('toMatchInlineSnapshot', expected, (actual) => {
      const context = currentExecutionContext();
      const serialized = context?.snapshots?.serialize(actual) ?? JSON.stringify(actual, null, 2);
      return serialized === expected;
    });
  }
}

function expectationProxy(actual, options = {}) {
  return new Proxy(new Expectation(actual, options), {
    get(target, property, receiver) {
      if (Reflect.has(target, property)) return Reflect.get(target, property, receiver);
      if (customMatchers.has(property)) {
        return (...args) => {
          const matcher = customMatchers.get(property);
          return target._apply(String(property), args, (value) => matcher.call(
            { equals, isNot: target.inverse, utils: { formatDiff, formatValue } },
            value,
            ...args,
          ));
        };
      }
      return undefined;
    },
  });
}

export function expect(actual) { return expectationProxy(actual); }

expect.soft = (actual) => expectationProxy(actual, { soft: true });
expect.extend = (matchers) => { for (const [name, matcher] of Object.entries(matchers || {})) customMatchers.set(name, matcher); };
expect.assertions = (count) => {
  const context = currentExecutionContext();
  if (!context?.assertions) throw new Error('expect.assertions() must be called inside a running test.');
  context.assertions.expected = Number(count);
};
expect.hasAssertions = () => {
  const context = currentExecutionContext();
  if (!context?.assertions) throw new Error('expect.hasAssertions() must be called inside a running test.');
  context.assertions.requireAny = true;
};
Object.assign(expect, asymmetricFactories(false));
expect.not = asymmetricFactories(true);

export { equals };
export default expect;

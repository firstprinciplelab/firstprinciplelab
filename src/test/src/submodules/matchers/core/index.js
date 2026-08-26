'use strict';
const assert = require('node:assert/strict');
const { toSnapshot } = require('../../snapshots');

function same(a, b) { try { assert.deepStrictEqual(a, b); return true; } catch { return false; } }

const coreMatchers = {
  toBe(actual, expected) { return Object.is(actual, expected) === true; },
  toEqual(actual, expected) { return same(actual, expected); },
  toDeepEqual(actual, expected) { return same(actual, expected); },
  toBeDefined(actual) { return typeof actual !== 'undefined'; },
  toBeUndefined(actual) { return typeof actual === 'undefined'; },
  toBeNull(actual) { return actual === null; },
  toBeTruthy(actual) { return Boolean(actual) === true; },
  toBeFalsy(actual) { return Boolean(actual) === false; },
  toContain(actual, item) {
    if (actual && typeof actual.includes === 'function') { return actual.includes(item) === true; }
    if (Array.isArray(actual) === true) { return actual.indexOf(item) >= 0; }
    return false;
  },
  toThrow(actual, maybe) {
    try { actual(); }
    catch (e) {
      if (maybe === undefined) { return true; }
      if (typeof maybe === 'string') { return String(e.message || e).includes(maybe) === true; }
      if (maybe instanceof RegExp) { return maybe.test(String(e.message || e)) === true; }
      if (typeof maybe === 'function') { return e instanceof maybe; }
      return true;
    }
    return false;
  },
  toMatchSnapshot(actual, name) {
    return toSnapshot(actual, name) === true;
  }
};
// messages
coreMatchers.toBe._message = ({ actual, expected, isNot }) => `Expected ${repr(actual)} ${isNot ? 'not ' : ''}to be ${repr(expected)}`;
coreMatchers.toEqual._message = ({ actual, expected, isNot }) => `Expected structures ${isNot ? 'not ' : ''}to deeply equal.\nActual: ${repr(actual)}\nExpected: ${repr(expected)}`;
coreMatchers.toContain._message = ({ actual, expected, isNot }) => `Expected ${repr(actual)} ${isNot ? 'not ' : ''}to contain ${repr(expected)}`;
coreMatchers.toThrow._message = ({ expected, isNot }) => `Expected function ${isNot ? 'not ' : ''}to throw${expected ? ` (${repr(expected)})` : ''}`;
coreMatchers.toMatchSnapshot._message = () => `Snapshot did not match (re-run with --update-snapshots to update).`;

function repr(v) {
  try { return JSON.stringify(v, (_k, val) => typeof val === 'bigint' ? `${val}n` : val, 2); }
  catch { return String(v); }
}

module.exports = { coreMatchers };

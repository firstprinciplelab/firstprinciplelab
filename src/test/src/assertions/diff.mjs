'use strict';

import { inspect, isDeepStrictEqual } from 'node:util';

export function isAsymmetric(value) {
  return Boolean(value && (typeof value === 'object' || typeof value === 'function') && typeof value.asymmetricMatch === 'function');
}

function enumerableKeys(value) {
  return Reflect.ownKeys(value).filter((key) => Object.prototype.propertyIsEnumerable.call(value, key));
}

function bytesEqual(left, right) {
  if (left.byteLength !== right.byteLength) return false;
  const a = new Uint8Array(left.buffer ?? left, left.byteOffset ?? 0, left.byteLength);
  const b = new Uint8Array(right.buffer ?? right, right.byteOffset ?? 0, right.byteLength);
  for (let index = 0; index < a.length; index++) if (a[index] !== b[index]) return false;
  return true;
}

function deepEquals(actual, expected, state) {
  if (isAsymmetric(expected)) return Boolean(expected.asymmetricMatch(actual));
  if (isAsymmetric(actual)) return Boolean(actual.asymmetricMatch(expected));
  if (Object.is(actual, expected)) return true;
  if (actual === null || expected === null) return false;

  const actualType = typeof actual;
  const expectedType = typeof expected;
  if (actualType !== expectedType) return false;
  if (!['object', 'function'].includes(actualType)) return false;
  if (actualType === 'function') return false;

  const mappedExpected = state.actualToExpected.get(actual);
  if (mappedExpected !== undefined) return mappedExpected === expected;
  const mappedActual = state.expectedToActual.get(expected);
  if (mappedActual !== undefined) return mappedActual === actual;
  state.actualToExpected.set(actual, expected);
  state.expectedToActual.set(expected, actual);

  const actualTag = Object.prototype.toString.call(actual);
  const expectedTag = Object.prototype.toString.call(expected);
  if (actualTag !== expectedTag) return false;

  if (actual instanceof Date) return actual.getTime() === expected.getTime();
  if (actual instanceof RegExp) return actual.source === expected.source && actual.flags === expected.flags;
  if (typeof URL !== 'undefined' && actual instanceof URL) return actual.href === expected.href;
  if (typeof URLSearchParams !== 'undefined' && actual instanceof URLSearchParams) return actual.toString() === expected.toString();
  if (actual instanceof Error) {
    if (actual.name !== expected.name || actual.message !== expected.message) return false;
    if (!deepEquals(actual.cause, expected.cause, state)) return false;
  }
  if (actual instanceof ArrayBuffer) return bytesEqual(actual, expected);
  if (ArrayBuffer.isView(actual)) {
    if (actual.constructor !== expected.constructor) return false;
    return bytesEqual(actual, expected);
  }
  if (actual instanceof Number || actual instanceof String || actual instanceof Boolean) {
    if (!Object.is(actual.valueOf(), expected.valueOf())) return false;
  }

  if (actual instanceof Map) {
    if (actual.size !== expected.size) return false;
    const unmatched = Array.from(expected.entries());
    outer: for (const [actualKey, actualValue] of actual) {
      for (let index = 0; index < unmatched.length; index++) {
        const [expectedKey, expectedValue] = unmatched[index];
        // A candidate comparison must not poison the cycle maps when it fails.
        const candidateState = {
          actualToExpected: new Map(state.actualToExpected),
          expectedToActual: new Map(state.expectedToActual),
        };
        if (deepEquals(actualKey, expectedKey, candidateState) && deepEquals(actualValue, expectedValue, candidateState)) {
          state.actualToExpected = candidateState.actualToExpected;
          state.expectedToActual = candidateState.expectedToActual;
          unmatched.splice(index, 1);
          continue outer;
        }
      }
      return false;
    }
    return true;
  }

  if (actual instanceof Set) {
    if (actual.size !== expected.size) return false;
    const unmatched = Array.from(expected.values());
    outer: for (const actualValue of actual) {
      for (let index = 0; index < unmatched.length; index++) {
        const candidateState = {
          actualToExpected: new Map(state.actualToExpected),
          expectedToActual: new Map(state.expectedToActual),
        };
        if (deepEquals(actualValue, unmatched[index], candidateState)) {
          state.actualToExpected = candidateState.actualToExpected;
          state.expectedToActual = candidateState.expectedToActual;
          unmatched.splice(index, 1);
          continue outer;
        }
      }
      return false;
    }
    return true;
  }

  // Weak collections, promises and other opaque built-ins are only equal by identity.
  if (actual instanceof WeakMap || actual instanceof WeakSet || actual instanceof Promise) return false;

  const actualKeys = enumerableKeys(actual);
  const expectedKeys = enumerableKeys(expected);
  if (actualKeys.length !== expectedKeys.length) return false;
  for (const key of actualKeys) {
    if (!Object.prototype.propertyIsEnumerable.call(expected, key)) return false;
    if (!deepEquals(actual[key], expected[key], state)) return false;
  }
  return true;
}

/**
 * Deep equality used by toEqual(). It supports nested asymmetric matchers,
 * cyclic graphs, Map/Set values, typed arrays and common platform objects.
 * toStrictEqual() deliberately uses Node's stricter native comparator instead.
 */
export function equals(actual, expected) {
  if (isDeepStrictEqual(actual, expected)) return true;
  return deepEquals(actual, expected, {
    actualToExpected: new Map(),
    expectedToActual: new Map(),
  });
}

function inspectValue(value) {
  return inspect(value, {
    depth: 8,
    maxArrayLength: 100,
    maxStringLength: 20_000,
    breakLength: 100,
    sorted: true,
    compact: false,
  });
}

function stringDiff(actual, expected) {
  const left = String(actual).split('\n');
  const right = String(expected).split('\n');
  const maxCells = 200_000;
  if (left.length * right.length > maxCells) return `Expected:\n${expected}\nReceived:\n${actual}`;
  const table = Array.from({ length: left.length + 1 }, () => new Uint32Array(right.length + 1));
  for (let i = left.length - 1; i >= 0; i--) {
    for (let j = right.length - 1; j >= 0; j--) {
      table[i][j] = left[i] === right[j] ? table[i + 1][j + 1] + 1 : Math.max(table[i + 1][j], table[i][j + 1]);
    }
  }
  const output = [];
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) { output.push(`  ${left[i]}`); i++; j++; }
    else if (table[i + 1][j] >= table[i][j + 1]) output.push(`- ${left[i++]}`);
    else output.push(`+ ${right[j++]}`);
  }
  while (i < left.length) output.push(`- ${left[i++]}`);
  while (j < right.length) output.push(`+ ${right[j++]}`);
  return output.join('\n');
}

export function formatDiff(actual, expected) {
  if (typeof actual === 'string' && typeof expected === 'string') return stringDiff(actual, expected);
  return `Expected:\n${inspectValue(expected)}\n\nReceived:\n${inspectValue(actual)}`;
}

export function formatValue(value) { return inspectValue(value); }

export function matchObject(actual, expected) {
  if (isAsymmetric(expected)) return expected.asymmetricMatch(actual);
  if (!expected || typeof expected !== 'object') return equals(actual, expected);
  if (!actual || typeof actual !== 'object') return false;
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || expected.length > actual.length) return false;
    return expected.every((value, index) => matchObject(actual[index], value));
  }
  return Reflect.ownKeys(expected).every((key) => Object.prototype.hasOwnProperty.call(actual, key) && matchObject(actual[key], expected[key]));
}

'use strict';

// src/live/src/testing/assertions.js

export function assert(condition, message = 'Assertion failed') {
  if (!condition) throw new Error(message);
}

export function deepSubset(actual, expected, path = '') {
  if (expected === actual) return true;
  if (expected && typeof expected === 'object' && !Array.isArray(expected)) {
    assert(actual && typeof actual === 'object', `Expected object at ${path || '<root>'}`);
    for (const [key, value] of Object.entries(expected)) {
      deepSubset(actual[key], value, path ? `${path}.${key}` : key);
    }
    return true;
  }
  assert(Object.is(actual, expected), `Expected ${path || '<value>'} to be ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  return true;
}

export function htmlContains(html, needle) {
  assert(String(html || '').includes(String(needle)), `Expected HTML to contain ${JSON.stringify(String(needle))}`);
}

export function hasEvent(connection, event) {
  assert(connection?.events?.(event)?.length > 0, `Expected Live connection to emit ${event}`);
}

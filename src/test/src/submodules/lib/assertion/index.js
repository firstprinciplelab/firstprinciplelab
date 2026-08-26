'use strict';

// src/submodules/lib/assertion/index.js

/* ───────────────────────────────
   Custom Assertions Library
──────────────────────────────── */
const rawAssert = {
  equal(actual, expected, message) {
    try {
      assert.strictEqual(actual, expected, message);
    } catch (e) {
      throw new Error(`Assertion Failed: Expected ${actual} to equal ${expected}. ${message || ''}`);
    }
  },
  notEqual(actual, expected, message) {
    try {
      assert.notStrictEqual(actual, expected, message);
    } catch (e) {
      throw new Error(`Assertion Failed: Expected ${actual} to not equal ${expected}. ${message || ''}`);
    }
  },
  deepEqual(actual, expected, message) {
    try {
      assert.deepStrictEqual(actual, expected, message);
    } catch (e) {
      throw new Error(`Assertion Failed: Deep equality check failed. ${message || ''}`);
    }
  },
  ok(value, message) {
    try {
      assert.ok(value, message);
    } catch (e) {
      throw new Error(`Assertion Failed: Value is not truthy. ${message || ''}`);
    }
  }
};

module.exports = {
  rawAssert,
}

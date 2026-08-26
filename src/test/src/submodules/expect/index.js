'use strict';
const assert = require('node:assert/strict');
// const { coreMatchers } = require('../matchers/core');
// const { asyncMatchers } = require('../matchers/async');


/** Robust core matchers import (supports ./matchers and ../matchers layouts) */
/** @type {Record<string, Function>} */
let coreMatchers = {};
try {
  coreMatchers = require('./matchers/core').coreMatchers;
} catch (e1) {
  try {
    coreMatchers = require('../matchers/core').coreMatchers;
  } catch (e2) {
    coreMatchers = {};
  }
}


/** @type {Record<string, Function>} */
let asyncMatchers = {};
try {
  asyncMatchers = require('./matchers/async').asyncMatchers;
} catch (e1) {
  try {
    asyncMatchers = require('../matchers/async').asyncMatchers;
  } catch (e2) {
    asyncMatchers = {};
  }
}



class Expect {
  /**
   * @param {any} actual
   */
  constructor(actual) {
    this.actual = actual;
    this._not = false;
  }

  get not() { const e = new Expect(this.actual); e._not = this._not === false; return e; }

  /**
   * Dynamic matcher router
   */
  _call(name, ...args) {
    // const all = { ...coreMatchers, ...asyncMatchers };
    // Merge built-ins with any globals injected by register/plugins
const ext = (typeof global !== 'undefined' && global.__RNT_EXPECT_EXT) ? global.__RNT_EXPECT_EXT : {};
const all = Object.assign({}, coreMatchers || {}, asyncMatchers || {}, ext || {});

    const fn = all[name];
    if (typeof fn !== 'function') { throw new Error(`Unknown matcher: ${name}`); }
    const res = fn(this.actual, ...args);
    if (res && typeof res.then === 'function') {
      return res.then((ok) => this._finalize(ok, name, args, fn._message));
    }
    return this._finalize(res, name, args, fn._message);
  }

  _finalize(ok, name, args, messageBuilder) {
    const pass = this._not === true ? ok === false : ok === true;
    if (pass === true) { return; }
    const msg = typeof messageBuilder === 'function'
      ? messageBuilder({ actual: this.actual, expected: args[0], isNot: this._not })
      : `expect().${this._not === true ? 'not.' : ''}${name} failed`;
    const err = new Error(msg);
    throw err;
  }
}

// expose methods
const proto = Expect.prototype;
for (const m of [
  'toBe', 'toEqual', 'toDeepEqual', 'toBeDefined', 'toBeUndefined', 'toBeNull',
  'toBeTruthy', 'toBeFalsy', 'toContain', 'toThrow', 'toMatchSnapshot',
  'toBeResolved', 'toBeRejected'
]) {
  proto[m] = function(...args) { return this._call(m, ...args); };
}

module.exports = { Expect };

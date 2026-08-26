'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { Hash, LegacyHash } from '../../index.js';

const FOCUSED_V1_METHODS = Object.freeze([
  '_emitError', '_observe', '_observeDuration', '_runHooks', 'close', 'ctEqual',
  'getPepper', 'hmacSign', 'hmacVerify', 'hooks', 'needsRehash', 'passwordHash',
  'passwordVerify', 'randomBytesSafe', 'setPepper', 'stableStringify', 'stats',
  'sum', 'sumFile', 'sumStream', 'supportedAlgos', 'use',
]);

const LEGACY_APP_V1_METHODS = Object.freeze([
  '_bumpMetric', '_msSince', '_observeDuration', '_offloadPBKDF2',
  '_retryOperation', '_runHook', 'close', 'compare', 'createHashStream',
  'createPasswordHash', 'createPasswordHashAsync', 'ctEqual',
  'generateAccountVerificationToken', 'generateEmailVerificationToken',
  'generateHMAC', 'generateLoginToken', 'generateSlug',
  'generateTextMessageVerificationToken', 'generateToken', 'generateUUID',
  'getPepper', 'hashAndCompare', 'hmacSign', 'hmacVerify', 'hooks',
  'needsRehash', 'passwordHash', 'passwordVerify', 'randomBytesSafe',
  'registerPlugin', 'setAlgorithm', 'setPepper', 'stableStringify', 'stats',
  'sum', 'sumFile', 'sumStream', 'supportedAlgos', 'token',
  'unregisterPlugin', 'updateConfiguration', 'use', 'validateToken', 'verify',
  'verifyAndRehashPassword', 'verifyAndRehashPasswordAsync', 'verifyHMAC',
  'verifyPassword', 'verifyPasswordAsync', 'verifyToken',
]);

function allMethods(Class) {
  const methods = new Set();
  let prototype = Class.prototype;
  while (prototype && prototype !== Object.prototype) {
    for (const name of Object.getOwnPropertyNames(prototype)) {
      if (name !== 'constructor' && typeof prototype[name] === 'function') methods.add(name);
    }
    prototype = Object.getPrototypeOf(prototype);
  }
  return methods;
}

test('focused-v1 public and instrumented method surface is a strict superset', () => {
  const methods = allMethods(Hash);
  for (const name of FOCUSED_V1_METHODS) assert.equal(methods.has(name), true, `Hash should preserve ${name}()`);
});

test('legacy app-v1 method surface is a strict superset', () => {
  const methods = allMethods(LegacyHash);
  for (const name of LEGACY_APP_V1_METHODS) assert.equal(methods.has(name), true, `LegacyHash should preserve ${name}()`);
});

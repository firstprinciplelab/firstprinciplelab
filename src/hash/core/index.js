'use strict';

import { Hash } from '../runtime/Hash.js';
import { getDefaultHashRuntime, getCoreHashRuntime } from '../runtime/registry.js';
import password from './password/index.js';
import sumModule from './sum/index.js';
import hmac from './hmac/index.js';
import hooksModule from './hooks/index.js';
import metrics from './metrics/index.js';
import { b64url, hex, stableStringify, ctEqual, randomBytesSafe } from './enc/index.js';

export function hash() { return getDefaultHashRuntime(); }
Object.defineProperty(hash, 'instance', { enumerable: true, get: getDefaultHashRuntime });
hash.Hash = Hash;

export function supportedAlgos() { return sumModule.supportedAlgos(); }
export function stats() { return metrics.snapshot(); }
export function setFIPSOnly(flag) { getCoreHashRuntime().setFIPSOnly(flag); return api; }
export function getFIPSOnly() { return getCoreHashRuntime().getFIPSOnly(); }

export const hooks = hooksModule.register;
export const use = hooksModule.use;
export const sum = sumModule.sum;
export const sumStream = sumModule.sumStream;
export const sumFile = sumModule.sumFile;

const api = {
  Hash,
  hash,
  get hashInstance() { return getDefaultHashRuntime(); },
  password,
  sum,
  sumStream,
  sumFile,
  hmac,
  b64url,
  hex,
  stableStringify,
  ctEqual,
  randomBytesSafe,
  hooks,
  use,
  supportedAlgos,
  stats,
  setFIPSOnly,
  getFIPSOnly,
  metrics,
};

export { Hash, password, hmac, b64url, hex, stableStringify, ctEqual, randomBytesSafe };
export default api;

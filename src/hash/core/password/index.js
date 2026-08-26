'use strict';

import { getCoreHashRuntime } from '../../runtime/registry.js';

const runtime = () => getCoreHashRuntime();
const coreOptions = (options = {}) => {
  const engine = runtime();
  const overrides = engine._corePolicyOverrides || undefined;
  return { profile: 'core-v1', ...(overrides ? { policyOverrides: overrides } : {}), ...options };
};

export async function hash(password, options = {}) {
  return runtime().passwordHash(password, coreOptions(options));
}

export async function verify(password, phc, options = {}) {
  try {
    return await runtime().passwordVerify(password, phc, coreOptions(options));
  } catch (error) {
    // The historical functional verifier propagated malformed records but
    // converted operational KDF failures into a false result.
    if (isDecodeError(error)) throw error;
    return { ok: false, needsRehash: false };
  }
}

export function needsRehash(phc, policyOverride) {
  return runtime().passwordService.needsRehash(phc, {
    profile: 'core-v1',
    ...(policyOverride ? { policy: policyOverride } : {}),
  });
}

export function setPepper(secret) { runtime().setPepper(secret); return api; }
export function getPepper() { return runtime().getPepper(); }
export function setFIPSOnly(flag) { runtime().setFIPSOnly(flag); return api; }
export function getFIPSOnly() { return runtime().getFIPSOnly(); }

export const policy = new Proxy(Object.create(null), {
  get(_target, property) {
    const profile = runtime().resolvePolicy('core-v1');
    if (property === 'default') return profile.algorithm === 'pbkdf2' ? 'pbkdf2-sha256' : profile.algorithm;
    return profile[property];
  },
  set(_target, property, value) {
    // Preserve the mutable historical policy facade without changing the
    // focused default profile. Core operations receive this override.
    runtime()._corePolicyOverrides ||= Object.create(null);
    runtime()._corePolicyOverrides[property] = value;
    return true;
  },
  ownKeys() { return ['default', 'scrypt', 'pbkdf2', 'argon2id']; },
  getOwnPropertyDescriptor() { return { configurable: true, enumerable: true }; },
});

function isDecodeError(error) {
  const code = String(error?.code || error?.name || '');
  return code === 'DecodeError' || code === 'HASH_DECODE_ERROR' || code === 'OversizeError' || code === 'HASH_OVERSIZE';
}

const api = { hash, verify, needsRehash, policy, setPepper, getPepper, setFIPSOnly, getFIPSOnly };
export default api;

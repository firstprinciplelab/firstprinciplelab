'use strict';

import { deepFreeze } from '../internal/value.js';

export const COMMON_LIMITS = deepFreeze({
  maxPasswordBytes: 1024 * 1024,
  maxPhcBytes: 4096,
  maxLegacyValueBytes: 16 * 1024,
  minSaltBytes: 8,
  maxSaltBytes: 1024,
  minHashBytes: 16,
  maxHashBytes: 1024,
  maxVerificationAttempts: 4,
  maxLegacyPepperCandidates: 3,
  scrypt: {
    minLn: 10,
    maxLn: 20,
    minR: 8,
    maxR: 16,
    minP: 1,
    maxP: 8,
    maxMemoryBytes: 512 * 1024 * 1024,
  },
  pbkdf2: {
    minIterations: 100_000,
    maxIterations: 5_000_000,
  },
  argon2id: {
    minMemoryKiB: 8,
    maxMemoryKiB: 512 * 1024,
    minPasses: 1,
    maxPasses: 16,
    minParallelism: 1,
    maxParallelism: 32,
  },
});

const BASE = Object.freeze({
  version: 1,
  description: '',
  normalization: 'NFKC',
  inputMode: 'normalized-v2',
  pepperInputMode: 'raw',
  pepperMode: 'append',
  formatVersion: 1,
  includeMetadata: false,
  algorithm: 'scrypt',
  fipsRequired: false,
  testOnly: false,
  scrypt: { ln: 15, r: 8, p: 1, dkLen: 32, saltLen: 16 },
  pbkdf2: { iter: 310_000, dkLen: 32, digest: 'sha256', saltLen: 16 },
  argon2id: { memory: 65_536, passes: 3, parallelism: 1, tagLength: 32, saltLen: 16, version: 19 },
  limits: COMMON_LIMITS,
});

function profile(name, overrides = {}) {
  return deepFreeze({
    ...BASE,
    ...overrides,
    name,
    scrypt: { ...BASE.scrypt, ...(overrides.scrypt || {}) },
    pbkdf2: { ...BASE.pbkdf2, ...(overrides.pbkdf2 || {}) },
    argon2id: { ...BASE.argon2id, ...(overrides.argon2id || {}) },
    limits: {
      ...COMMON_LIMITS,
      ...(overrides.limits || {}),
      scrypt: { ...COMMON_LIMITS.scrypt, ...(overrides.limits?.scrypt || {}) },
      pbkdf2: { ...COMMON_LIMITS.pbkdf2, ...(overrides.limits?.pbkdf2 || {}) },
      argon2id: { ...COMMON_LIMITS.argon2id, ...(overrides.limits?.argon2id || {}) },
    },
  });
}

export const BUILTIN_PROFILES = deepFreeze({
  'focused-v1': profile('focused-v1', {
    description: 'Exact compatibility with the original focused Hash class.',
    normalization: 'NFKC',
    inputMode: 'focused-v1',
    pepperInputMode: 'focused-v1',
    pepperMode: 'append',
    algorithm: 'scrypt',
    scrypt: { ln: 15, r: 8, p: 1, dkLen: 32, saltLen: 16 },
  }),

  'core-v1': profile('core-v1', {
    description: 'Exact compatibility with the original functional password API.',
    normalization: 'none',
    inputMode: 'buffer-or-string-v1',
    pepperInputMode: 'raw',
    pepperMode: 'prefix-null',
    algorithm: 'scrypt',
    scrypt: { ln: 16, r: 8, p: 1, dkLen: 32, saltLen: 16 },
  }),

  'app-v1': profile('app-v1', {
    description: 'Exact compatibility with the additive PHC methods on the legacy app Hash class.',
    normalization: 'none',
    inputMode: 'buffer-or-string-v1',
    pepperInputMode: 'raw',
    pepperMode: 'append',
    algorithm: 'scrypt',
    scrypt: { ln: 15, r: 8, p: 1, dkLen: 32, saltLen: 16 },
  }),

  balanced: profile('balanced', {
    description: 'Enterprise profile for explicitly upgraded applications.',
    version: 2,
    normalization: 'NFKC',
    pepperMode: 'hmac-sha512',
    formatVersion: 2,
    includeMetadata: true,
    algorithm: 'scrypt',
    scrypt: { ln: 15, r: 8, p: 1, dkLen: 32, saltLen: 16 },
  }),

  hardened: profile('hardened', {
    description: 'Higher-cost profile for privileged accounts.',
    version: 2,
    normalization: 'NFKC',
    pepperMode: 'hmac-sha512',
    formatVersion: 2,
    includeMetadata: true,
    algorithm: 'scrypt',
    scrypt: { ln: 16, r: 8, p: 1, dkLen: 32, saltLen: 16 },
  }),

  fips: profile('fips', {
    description: 'PBKDF2-SHA-256 profile for FIPS-oriented deployments.',
    version: 2,
    normalization: 'NFKC',
    pepperMode: 'hmac-sha512',
    formatVersion: 2,
    includeMetadata: true,
    algorithm: 'pbkdf2',
    pbkdf2: { iter: 600_000, dkLen: 32, digest: 'sha256', saltLen: 16 },
    fipsRequired: true,
  }),

  argon2id: profile('argon2id', {
    description: 'Native Node.js Argon2id profile when crypto.argon2 is available.',
    version: 2,
    normalization: 'NFKC',
    pepperMode: 'argon2-secret',
    formatVersion: 2,
    includeMetadata: true,
    algorithm: 'argon2id',
    argon2id: { memory: 65_536, passes: 3, parallelism: 1, tagLength: 32, saltLen: 16, version: 19 },
  }),

  testing: profile('testing', {
    description: 'Low-cost test-only profile. Production boot rejects it.',
    version: 2,
    normalization: 'NFKC',
    pepperMode: 'hmac-sha512',
    formatVersion: 2,
    includeMetadata: true,
    algorithm: 'scrypt',
    scrypt: { ln: 10, r: 8, p: 1, dkLen: 16, saltLen: 16 },
    testOnly: true,
  }),
});

export const HASH_PROFILES = BUILTIN_PROFILES;

export function getBuiltinProfile(name) {
  return BUILTIN_PROFILES[String(name)] || null;
}

export default BUILTIN_PROFILES;

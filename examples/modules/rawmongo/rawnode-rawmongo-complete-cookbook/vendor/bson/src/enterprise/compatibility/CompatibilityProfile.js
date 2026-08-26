'use strict';

const { BSONConfigurationError } = require('../errors');

const KiB = 1024;
const MiB = 1024 * KiB;
const UNLIMITED = Number.POSITIVE_INFINITY;

function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function clone(value) {
  if (Array.isArray(value)) return value.map(clone);
  if (!isPlainObject(value)) return value;
  const output = {};
  for (const [key, child] of Object.entries(value)) output[key] = clone(child);
  return output;
}

function merge(base, override) {
  const output = clone(base);
  if (!isPlainObject(override)) return output;
  for (const [key, value] of Object.entries(override)) {
    output[key] = isPlainObject(value) && isPlainObject(output[key])
      ? merge(output[key], value)
      : clone(value);
  }
  return output;
}

function deepFreeze(value) {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const child of Object.values(value)) deepFreeze(child);
  return Object.freeze(value);
}

const compat = {
  name: 'compat',
  serialize: {
    checkKeys: false,
    serializeFunctions: false,
    ignoreUndefined: true,
    iterative: false,
    shapeCache: false,
  },
  deserialize: {
    promoteValues: true,
    promoteLongs: true,
    promoteBuffers: false,
    useBigInt64: false,
    bsonRegExp: false,
    validation: { utf8: true },
    iterative: false,
  },
  limits: {
    enabled: false,
    maxDocumentBytes: UNLIMITED,
    maxMessageBytes: UNLIMITED,
    maxDepth: UNLIMITED,
    maxKeys: UNLIMITED,
    maxArrayItems: UNLIMITED,
    maxStringBytes: UNLIMITED,
    maxBinaryBytes: UNLIMITED,
    maxWorkUnits: UNLIMITED,
  },
  security: {
    accessorPolicy: 'invoke',
    toBSONPolicy: 'invoke',
    duplicateKeyPolicy: 'last-wins',
    objectPrototype: 'default',
    canonicalArrays: false,
    randomFallback: 'legacy',
  },
  memory: {
    initialBytes: 64 * KiB,
    legacyMinimumBytes: 17 * MiB,
    maxLeaseBytes: 256 * MiB,
    maxRetainedBytes: 68 * MiB,
    maxBuffersPerBin: 4,
    zeroOnRelease: false,
  },
  workers: {
    enabled: false,
    thresholdBytes: 8 * MiB,
    size: 0,
    maxQueued: 32,
    timeoutMs: 30_000,
  },
  observability: {
    enabled: false,
    sampleRate: 0,
    slowMs: 25,
  },
  cache: {
    shapeEntries: 512,
    shapeBytes: 2 * MiB,
    projectionEntries: 512,
  },
};

const strict = merge(compat, {
  name: 'strict',
  serialize: {
    iterative: true,
    shapeCache: false,
  },
  deserialize: {
    iterative: true,
  },
  limits: {
    enabled: true,
    maxDocumentBytes: 64 * MiB,
    maxMessageBytes: 128 * MiB,
    maxDepth: 256,
    maxKeys: 100_000,
    maxArrayItems: 1_000_000,
    maxStringBytes: 32 * MiB,
    maxBinaryBytes: 64 * MiB,
    maxWorkUnits: 2_000_000,
  },
  security: {
    accessorPolicy: 'reject',
    toBSONPolicy: 'reject',
    duplicateKeyPolicy: 'reject',
    objectPrototype: 'null',
    canonicalArrays: true,
    randomFallback: 'error',
  },
});

const production = merge(strict, {
  name: 'production',
  security: {
    accessorPolicy: 'reject',
    toBSONPolicy: 'allowlist',
    duplicateKeyPolicy: 'reject',
    objectPrototype: 'default',
    canonicalArrays: true,
    randomFallback: 'error',
  },
  observability: {
    enabled: true,
    sampleRate: 0.01,
    slowMs: 25,
  },
});

const rawmongo = merge(production, {
  name: 'rawmongo',
  serialize: {
    iterative: false,
    shapeCache: false,
  },
  deserialize: {
    iterative: false,
  },
  limits: {
    maxDocumentBytes: 16 * MiB,
    maxMessageBytes: 48 * MiB,
    maxDepth: 200,
    maxStringBytes: 16 * MiB,
    maxBinaryBytes: 16 * MiB,
  },
  security: {
    accessorPolicy: 'invoke',
    toBSONPolicy: 'invoke',
    duplicateKeyPolicy: 'last-wins',
    objectPrototype: 'default',
    canonicalArrays: false,
  },
  observability: {
    enabled: true,
    sampleRate: 0.001,
    slowMs: 25,
  },
});

const web = merge(production, {
  name: 'web',
  memory: {
    initialBytes: 16 * KiB,
    legacyMinimumBytes: 1 * MiB,
    maxLeaseBytes: 64 * MiB,
    maxRetainedBytes: 16 * MiB,
  },
});

const BSON_PROFILES = deepFreeze({ compat, strict, production, rawmongo, web });

function resolveBsonProfile(profile = 'compat', overrides = {}) {
  let base;
  let name;
  if (typeof profile === 'string') {
    name = profile;
    base = BSON_PROFILES[profile];
    if (!base) throw new BSONConfigurationError(`Unknown BSON profile: ${profile}`);
  } else if (isPlainObject(profile)) {
    name = profile.name || 'custom';
    base = merge(BSON_PROFILES.compat, profile);
  } else {
    throw new BSONConfigurationError('BSON profile must be a profile name or configuration object');
  }
  const resolved = merge(base, overrides);
  resolved.name = name;
  return deepFreeze(resolved);
}

module.exports = {
  BSON_PROFILES,
  resolveBsonProfile,
  mergeBsonConfiguration: merge,
};

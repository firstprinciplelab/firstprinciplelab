'use strict';

import { Buffer } from 'node:buffer';
import { createHash } from 'node:crypto';

export const VIEW_CACHE_KEY_PREFIX = 'rnview:v2:';

const VIEW_CACHE_KEY_CACHE_MAX = 20_000;
const VIEW_CACHE_KEY_PORTABLE_MAX_BYTES = 480;
const VIEW_CACHE_KEY_TUPLE_VERSION = 2;
const VIEW_CACHE_KEY_HASH_MARKER = 'h:';

const VIEW_CACHE_KEY_CACHE = new Map();
const VIEW_CACHE_KEY_IDENTITIES = new Map();

function normalizeCompiler(value) {
  const input = String(value || 'legacy').toLowerCase();
  return input.startsWith('ir') ? 'ir' : 'legacy';
}

function identity(filePath, options = {}) {
  return {
    file: String(filePath),
    compiler: normalizeCompiler(options.compiler),
    target: String(options.target || 'ssr'),
    hydrate: options.hydrate === true,
    compilerVersion: String(options.compilerVersion || ''),
    directivesVersion: String(options.directivesVersion || ''),
    profile: String(options.profile || 'compat'),
    configuration: String(options.configurationIdentity || options.cacheIdentity || ''),
    security: String(options.securityIdentity || ''),
    tenant: options.tenant == null ? '' : String(options.tenant),
    theme: options.theme == null ? '' : String(options.theme),
    locale: options.locale == null ? '' : String(options.locale),
    buildId: options.buildId == null ? '' : String(options.buildId),
  };
}

function tupleFromIdentity(value) {
  return [
    VIEW_CACHE_KEY_TUPLE_VERSION,
    value.file,
    value.compiler,
    value.target,
    value.hydrate,
    value.compilerVersion,
    value.directivesVersion,
    value.profile,
    value.configuration,
    value.security,
    value.tenant,
    value.theme,
    value.locale,
    value.buildId,
  ];
}

function identityFromTuple(value) {
  if (
    !Array.isArray(value)
    || value[0] !== VIEW_CACHE_KEY_TUPLE_VERSION
    || value.length < 14
  ) {
    return null;
  }

  return identity(value[1], {
    compiler: value[2],
    target: value[3],
    hydrate: value[4] === true,
    compilerVersion: value[5],
    directivesVersion: value[6],
    profile: value[7],
    configurationIdentity: value[8],
    securityIdentity: value[9],
    tenant: value[10],
    theme: value[11],
    locale: value[12],
    buildId: value[13],
  });
}

function identityFromLegacyObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  if (!Object.prototype.hasOwnProperty.call(value, 'file')) return null;

  return identity(value.file, {
    compiler: value.compiler,
    target: value.target,
    hydrate: value.hydrate === true,
    compilerVersion: value.compilerVersion,
    directivesVersion: value.directivesVersion,
    profile: value.profile,
    configurationIdentity: value.configuration,
    securityIdentity: value.security,
    tenant: value.tenant,
    theme: value.theme,
    locale: value.locale,
    buildId: value.buildId,
  });
}

function digest(value) {
  return createHash('sha256')
    .update(String(value))
    .digest('base64url');
}

function remember(signature, key, cacheIdentity) {
  VIEW_CACHE_KEY_CACHE.set(signature, key);
  VIEW_CACHE_KEY_IDENTITIES.set(key, cacheIdentity);

  if (VIEW_CACHE_KEY_CACHE.size <= VIEW_CACHE_KEY_CACHE_MAX) return;

  const oldestSignature = VIEW_CACHE_KEY_CACHE.keys().next().value;
  const oldestKey = VIEW_CACHE_KEY_CACHE.get(oldestSignature);

  VIEW_CACHE_KEY_CACHE.delete(oldestSignature);
  if (oldestKey) VIEW_CACHE_KEY_IDENTITIES.delete(oldestKey);
}

function hashedKey(serialized, cacheIdentity) {
  return `${VIEW_CACHE_KEY_PREFIX}${VIEW_CACHE_KEY_HASH_MARKER}${digest(cacheIdentity.file)}:${digest(serialized)}`;
}

export function createViewCacheIdentity(filePath, options = {}) {
  return Object.freeze(identity(filePath, options));
}

export function createViewCacheKey(filePath, options = {}) {
  const cacheIdentity = Object.freeze(identity(filePath, options));
  const serialized = JSON.stringify(tupleFromIdentity(cacheIdentity));
  const cached = VIEW_CACHE_KEY_CACHE.get(serialized);

  if (cached) return cached;

  const portableKey = `${VIEW_CACHE_KEY_PREFIX}${Buffer
    .from(serialized, 'utf8')
    .toString('base64url')}`;

  const key = Buffer.byteLength(portableKey, 'utf8') <= VIEW_CACHE_KEY_PORTABLE_MAX_BYTES
    ? portableKey
    : hashedKey(serialized, cacheIdentity);

  remember(serialized, key, cacheIdentity);
  return key;
}

export function parseViewCacheKey(key) {
  const value = String(key || '');
  if (!value.startsWith(VIEW_CACHE_KEY_PREFIX)) return null;

  const remembered = VIEW_CACHE_KEY_IDENTITIES.get(value);
  if (remembered) return remembered;

  const payload = value.slice(VIEW_CACHE_KEY_PREFIX.length);

  if (payload.startsWith(VIEW_CACHE_KEY_HASH_MARKER)) {
    const [fileHash = '', identityHash = ''] = payload
      .slice(VIEW_CACHE_KEY_HASH_MARKER.length)
      .split(':', 2);

    if (!fileHash || !identityHash) return null;

    return Object.freeze({
      compact: true,
      fileHash,
      identityHash,
    });
  }

  try {
    const decoded = Buffer
      .from(payload, 'base64url')
      .toString('utf8');

    const parsed = JSON.parse(decoded);
    const cacheIdentity = Array.isArray(parsed)
      ? identityFromTuple(parsed)
      : identityFromLegacyObject(parsed);

    return cacheIdentity ? Object.freeze(cacheIdentity) : null;
  } catch {
    return null;
  }
}

export function viewCacheKeyMatchesFile(key, filePath) {
  const expected = String(filePath);
  const parsed = parseViewCacheKey(key);

  if (parsed?.file !== undefined) {
    return parsed.file === expected;
  }

  if (parsed?.compact === true && parsed.fileHash) {
    return parsed.fileHash === digest(expected);
  }

  return false;
}

export function clearViewCacheKeyCache() {
  const size = VIEW_CACHE_KEY_CACHE.size;
  VIEW_CACHE_KEY_CACHE.clear();
  VIEW_CACHE_KEY_IDENTITIES.clear();
  return size;
}

export function viewCacheKeyCacheSnapshot() {
  return Object.freeze({
    size: VIEW_CACHE_KEY_CACHE.size,
    identities: VIEW_CACHE_KEY_IDENTITIES.size,
    maxItems: VIEW_CACHE_KEY_CACHE_MAX,
    portableMaxBytes: VIEW_CACHE_KEY_PORTABLE_MAX_BYTES,
  });
}

export default createViewCacheKey;

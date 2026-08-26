'use strict';

import { Buffer } from 'node:buffer';

export const VIEW_CACHE_KEY_PREFIX = 'rnview:v2:';
const VIEW_CACHE_KEY_CACHE_MAX = 20_000;
const VIEW_CACHE_KEY_CACHE = new Map();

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

export function createViewCacheIdentity(filePath, options = {}) {
  return Object.freeze(identity(filePath, options));
}

export function createViewCacheKey(filePath, options = {}) {
  const file = String(filePath);
  const compiler = normalizeCompiler(options.compiler);
  const target = String(options.target || 'ssr');
  const hydrate = options.hydrate === true ? '1' : '0';
  const compilerVersion = String(options.compilerVersion || '');
  const directivesVersion = String(options.directivesVersion || '');
  const profile = String(options.profile || 'compat');
  const configuration = String(options.configurationIdentity || options.cacheIdentity || '');
  const security = String(options.securityIdentity || '');
  const tenant = options.tenant == null ? '' : String(options.tenant);
  const theme = options.theme == null ? '' : String(options.theme);
  const locale = options.locale == null ? '' : String(options.locale);
  const buildId = options.buildId == null ? '' : String(options.buildId);
  const signature = `${file}${compiler}${target}${hydrate}${compilerVersion}${directivesVersion}${profile}${configuration}${security}${tenant}${theme}${locale}${buildId}`;
  const cached = VIEW_CACHE_KEY_CACHE.get(signature);
  if (cached) return cached;

  const serialized = JSON.stringify({
    file, compiler, target, hydrate: hydrate === '1', compilerVersion,
    directivesVersion, profile, configuration, security, tenant, theme, locale, buildId,
  });
  const key = `${VIEW_CACHE_KEY_PREFIX}${Buffer.from(serialized, 'utf8').toString('base64url')}`;
  VIEW_CACHE_KEY_CACHE.set(signature, key);
  if (VIEW_CACHE_KEY_CACHE.size > VIEW_CACHE_KEY_CACHE_MAX) {
    VIEW_CACHE_KEY_CACHE.delete(VIEW_CACHE_KEY_CACHE.keys().next().value);
  }
  return key;
}

export function parseViewCacheKey(key) {
  const value = String(key || '');
  if (!value.startsWith(VIEW_CACHE_KEY_PREFIX)) return null;
  try {
    const parsed = JSON.parse(Buffer.from(value.slice(VIEW_CACHE_KEY_PREFIX.length), 'base64url').toString('utf8'));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch { return null; }
}

export function viewCacheKeyMatchesFile(key, filePath) {
  return parseViewCacheKey(key)?.file === String(filePath);
}

export function clearViewCacheKeyCache() {
  const size = VIEW_CACHE_KEY_CACHE.size;
  VIEW_CACHE_KEY_CACHE.clear();
  return size;
}

export function viewCacheKeyCacheSnapshot() {
  return Object.freeze({ size: VIEW_CACHE_KEY_CACHE.size, maxItems: VIEW_CACHE_KEY_CACHE_MAX });
}

export default createViewCacheKey;

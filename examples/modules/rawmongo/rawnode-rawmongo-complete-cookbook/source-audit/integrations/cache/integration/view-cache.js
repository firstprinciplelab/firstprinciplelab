'use strict';

// src/cache/integration/view-cache.js
// RawView fragment-cache integration with real @cache/@endcache compilation,
// immutable repository contexts, output limits and source/version fingerprints.

import { hashKey, stableStringify } from '../support/key.js';

function object(value) { return value && typeof value === 'object' && !Array.isArray(value) ? value : {}; }
function normalizeArgs(input) {
  const list = Array.isArray(input) ? input : [input];
  const key = list[0];
  const ttl = list[1];
  const options = object(list[2]);
  return { key, ttl, options };
}
function fragmentKey(key, options = {}) {
  const identity = {
    key,
    view: options.view || options.viewName || null,
    component: options.component || null,
    version: options.version || options.fingerprint || null,
    tenant: options.tenant ?? null,
    locale: options.locale ?? null,
    theme: options.theme ?? null,
    auth: options.varyByUser ? (options.userId ?? options.authId ?? null) : null,
    args: options.args ?? null,
  };
  return `fragment:${hashKey(stableStringify(identity), 40)}`;
}
function buildRepository(cacheManager, options = {}) {
  let repository = cacheManager.repository(options.store)
    .namespace(options.namespace || 'views')
    .tags(options.tags || []);
  if (options.tenant != null) repository = repository.tenant(options.tenant);
  if (options.ttl != null) repository = repository.ttl(options.ttl);
  if (options.failurePolicy === 'closed') repository = repository.failClosed();
  else repository = repository.failOpen();
  if (options.codec) repository = repository.codec(options.codec);
  return repository;
}
function outputString(value) {
  if (value == null) return '';
  if (typeof value === 'string') return value;
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  if (typeof value.toHtml === 'function') return String(value.toHtml());
  if (typeof value.toHTML === 'function') return String(value.toHTML());
  return String(value);
}

/**
 * Register RawView fragment helpers and real structural directives.
 *
 * @cache('sidebar', '10m', { tags: ['navigation'], tenant: tenantId })
 *   ...expensive fragment...
 * @endcache
 */
export function registerViewCache(view, cacheManager, defaults = {}) {
  if (!view || typeof view.helper !== 'function' || !cacheManager?.repository) return false;
  const settings = Object.freeze({
    ttl: defaults.ttl || '5m',
    namespace: defaults.namespace || 'views',
    maxBytes: Math.max(0, Number(defaults.maxBytes) || 2 * 1024 * 1024),
    directives: defaults.directives !== false,
  });

  const start = async (rawArgs) => {
    const parsed = normalizeArgs(rawArgs);
    const options = { ...settings, ...parsed.options, ttl: parsed.ttl ?? parsed.options.ttl ?? settings.ttl };
    const key = fragmentKey(parsed.key, options);
    const repository = buildRepository(cacheManager, options);
    const bypass = options.bypass === true || (options.authenticated === true && options.varyByUser !== true);
    if (bypass) return { hit: false, bypass: true, key, repository, options };
    const meta = await repository.getWithMeta(key, { quiet: true });
    return { hit: meta.hit, value: meta.hit ? outputString(meta.value) : '', key, repository, options, meta };
  };

  const finish = async (frame, html) => {
    const output = outputString(html);
    if (!frame || frame.bypass || frame.hit) return frame?.hit ? frame.value : output;
    if (settings.maxBytes > 0 && Buffer.byteLength(output) > (frame.options.maxBytes || settings.maxBytes)) return output;
    await frame.repository.put(frame.key, output, frame.options.ttl, { reason: 'view-fragment' });
    return output;
  };

  view.helper('__rnCacheFragmentStart', start);
  view.helper('__rnCacheFragmentEnd', finish);
  view.helper('cache_fragment', async (key, ttl, producer, options = {}) => {
    if (typeof ttl === 'function') { options = object(producer); producer = ttl; ttl = undefined; }
    if (typeof producer !== 'function') throw new TypeError('cache_fragment() requires a producer function.');
    const frame = await start([key, ttl, options]);
    if (frame.hit) return frame.value;
    const output = await producer();
    return finish(frame, output);
  });
  view.helper('cache_fragment_forget', async (key, options = {}) => {
    const repository = buildRepository(cacheManager, { ...settings, ...options });
    return repository.forget(fragmentKey(key, { ...settings, ...options }));
  });
  view.helper('cache_fragment_flush', async (options = {}) => {
    const repository = buildRepository(cacheManager, { ...settings, ...options });
    if (options.tags) return repository.flushTags(options.tags);
    return repository.flushNamespace(options.namespace || settings.namespace);
  });

  if (settings.directives && typeof view.directive === 'function') {
    view.directive('cache', (args) => {
      const normalized = args && String(args).trim() ? String(args).trim() : "'default'";
      return `{
        const __rnCacheFrame = await data.__rnCacheFragmentStart([${normalized}]);
        if (__rnCacheFrame.hit) {
          _out += __rnCacheFrame.value;
        } else {
          const __rnCacheStartIndex = _out.length;`;
    });
    view.directive('endcache', () => `
          const __rnCacheBody = _out.slice(__rnCacheStartIndex);
          _out = _out.slice(0, __rnCacheStartIndex);
          _out += await data.__rnCacheFragmentEnd(__rnCacheFrame, __rnCacheBody);
        }
      }`);
  }

  // Additive runtime handle; existing registerViewCache() callers still receive
  // boolean true just as before.
  try {
    Object.defineProperty(view, 'fragmentCache', {
      configurable: true,
      enumerable: false,
      value: Object.freeze({ start, finish, settings, repository: (options = {}) => buildRepository(cacheManager, { ...settings, ...options }) }),
    });
  } catch {}
  return true;
}

export default registerViewCache;

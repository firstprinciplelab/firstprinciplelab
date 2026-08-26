
'use strict';

// resources/assets/js/reactive/core/Store.js
// ------------------------------------------------------------
// "Whole new level" Store:
//  - main app cache (persist + cross-tab)
//  - optional cross-device realtime sync (RawNode.Live) via attachLiveSyncedCache
//  - remote snapshot persistence (pull on boot, push on change)
//  - model-like param transforms (store.param())
//  - encrypted at-rest "vault" (opt-in, passphrase/Key required)
// ------------------------------------------------------------

import { createCache } from '../libs/create-cache.js';
import {idbPersistence } from '../libs/persistenceidb.js';
import { attachLiveSyncedCache } from '../libs/live-sync-cache.js';

// ------------------------------------------------------------
// Persistent vs UI routing
//
// Goal: keep store.cache API the same, but route certain keys
// (toasts/flash/errors/etc.) into a non-persistent cache.
// ------------------------------------------------------------

// Keys that should NEVER be persisted or broadcast.
const DEFAULT_UI_KEYS = new Set([
  'notifications',
  'errors',
  'old',
]);

function createRoutedCache(appCache, uiCache, uiKeys = DEFAULT_UI_KEYS) {
  const isUiKey = (key) => (typeof key !== 'symbol') && uiKeys.has(String(key));
  const pick = (key) => (isUiKey(key) ? uiCache : appCache);

  return {
    // Expose internals for power-users/devtools
    app: appCache,
    ui: uiCache,
    uiKeys,
    isUiKey,

    get(key, fallback) {
      const v = pick(key).get(key);
      return v === undefined ? fallback : v;
    },

    set(key, value, opts) {
      pick(key).set(key, value, opts);
      return value;
    },

    del(key) {
      return pick(key).del(key);
    },

    has(key) {
      return pick(key).has(key);
    },

    select(key) {
      return pick(key).select(key);
    },

    subscribe(pattern, fn) {
      const unsubA = appCache.subscribe(pattern, fn);
      const unsubU = uiCache.subscribe(pattern, fn);

      return () => {
        try { unsubA?.(); } catch {}
        try { unsubU?.(); } catch {}
      };
    },

    clear() {
      appCache.clear();
      uiCache.clear();
    },

    // IMPORTANT:
    // By default, serialize/hydrate only the persistent cache.
    serialize(opts) {
      return appCache.serialize(opts);
    },

    hydrate(snapshot, opts) {
      return appCache.hydrate(snapshot, opts);
    },

    // Debug-only helper: snapshot EVERYTHING.
    serializeAll() {
      return {
        app: appCache.serialize(),
        ui: uiCache.serialize(),
      };
    },
  };
}

/** Small helpers */
function isBrowser() {
  return typeof window !== 'undefined' && typeof document !== 'undefined';
}

function clampInt(n, fb) {
  const x = Number(n);
  return Number.isFinite(x) ? Math.trunc(x) : fb;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function throttle(fn, waitMs) {
  let timer = null;
  let pending = false;

  return function throttled(...args) {
    pending = true;
    if (timer) return;

    timer = setTimeout(() => {
      timer = null;
      if (!pending) return;
      pending = false;
      try {
        fn.apply(this, args);
      } catch (e) {
        console.warn('[Store] Throttled fn error:', e);
      }
    }, waitMs);
  };
}

function hasSubtleCrypto() {
  return isBrowser() && !!(window.crypto && window.crypto.subtle);
}

/**
 * Derive an AES-GCM 256-bit key from a passphrase.
 * This only protects "at rest" (e.g. disk theft), NOT XSS.
 */
async function deriveAesGcmKeyFromPassphrase(passphrase, {
  salt = 'rawnode-store-vault',
  iterations = 150_000,
  hash = 'SHA-256',
} = {}) {
  if (!hasSubtleCrypto()) {
    throw new Error('WebCrypto (crypto.subtle) not available in this environment.');
  }

  const enc = new TextEncoder();
  const baseKey = await window.crypto.subtle.importKey(
    'raw',
    enc.encode(String(passphrase)),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  return await window.crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt: enc.encode(String(salt)), iterations: clampInt(iterations, 150_000), hash },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

/**
 * Encrypted vault persisted in IndexedDB (via idbPersistence).
 * - Keeps decrypted values in-memory (reactive via createCache).
 * - Persists an encrypted snapshot blob under key "snapshot".
 */
class EncryptedVault {
  constructor(opts = {}) {
    this.key = String(opts.key || 'app_vault');
    this.throttleMs = clampInt(opts.throttleMs ?? 300, 300);
    this.channel = String(opts.channel || `${this.key}:bc`);
    this.kdf = {
      salt: opts.salt || 'rawnode-store-vault',
      iterations: clampInt(opts.iterations ?? 150_000, 150_000),
    };

    this.cache = createCache({
      maxSize: clampInt(opts.maxSize ?? 200, 200),
      ttl: 0,
      // Important: vault persistence is handled by idbPersistence, not createCache.
      persist: false,
      broadcast: false,
    });

    /** @type {CryptoKey|null} */
    this._cryptoKey = null;

    this._p = idbPersistence({
      key: this.key,
      throttleMs: this.throttleMs,
      channel: this.channel,

      // payload options
      payload: {
        useCompression: true,
        useEncryption: true,
      },

      // crypto key provider
      crypto: {
        deriveKey: async () => {
          if (!this._cryptoKey) throw new Error('Vault is locked (no crypto key).');
          return this._cryptoKey;
        },
      },
    });

    this._saveThrottled = throttle(() => {
      this.saveNow().catch((e) => console.warn('[Vault] saveNow failed:', e));
    }, this.throttleMs);

    this._unsub = null;
  }

  isUnlocked() {
    return !!this._cryptoKey;
  }

  /** Unlock with a passphrase OR a CryptoKey */
  async unlock(secret) {
    if (!secret) throw new Error('unlock(secret) requires a passphrase or CryptoKey.');

    if (hasSubtleCrypto() && typeof CryptoKey !== 'undefined' && secret instanceof CryptoKey) {
      this._cryptoKey = secret;
    } else {
      this._cryptoKey = await deriveAesGcmKeyFromPassphrase(secret, this.kdf);
    }

    // Hydrate from encrypted snapshot
    try {
      const snap = await this._p.get('snapshot', null);
      if (snap && typeof snap === 'object') {
        this.cache.hydrate(snap);
      }
    } catch (e) {
      // Wrong key / corrupted data
      console.warn('[Vault] Failed to decrypt snapshot. The passphrase/key may be wrong.', e);
      // Keep unlocked but empty; caller can decide whether to wipe.
      this.cache.clear();
    }

    // Start persisting changes
    if (!this._unsub) {
      this._unsub = this.cache.subscribe('*', () => this._saveThrottled());
    }

    return true;
  }

  lock({ clearMemory = true } = {}) {
    if (this._unsub) {
      this._unsub();
      this._unsub = null;
    }
    this._cryptoKey = null;
    if (clearMemory) this.cache.clear();
  }

  async wipe() {
    this.lock({ clearMemory: true });
    await this._p.clear();
  }

  async saveNow() {
    if (!this.isUnlocked()) return false;
    const snap = this.cache.serialize();
    await this._p.set('snapshot', snap);
    return true;
  }

  // Convenience passthroughs
  get(k, fb) { return this.cache.get(k, fb); }
  set(k, v, opts) { return this.cache.set(k, v, opts); }
  has(k) { return this.cache.has(k); }
  select(k) { return this.cache.select(k); }
}

/**
 * Remote snapshot persistence for a cache.
 * - Pull snapshot JSON and hydrate
 * - Push snapshot JSON periodically + on change (throttled)
 */
class RemoteSnapshotSync {
  constructor(cache, opts = {}) {
    this.cache = cache;

    this.pullUrl = String(opts.pullUrl || '/api/store/snapshot');
    this.pushUrl = String(opts.pushUrl || this.pullUrl);

    this.pullOnStart = opts.pullOnStart !== false;

    this.pushOnChange = opts.pushOnChange !== false;
    this.pushThrottleMs = clampInt(opts.pushThrottleMs ?? 1200, 1200);

    this.pushIntervalMs = clampInt(opts.pushIntervalMs ?? 0, 0); // 0 = disabled

    // Allow filtering which keys go remote
    this.allow = Array.isArray(opts.allow) ? new Set(opts.allow) : null;
    // Safe default: don't push flash/errors unless explicitly allowed
    this.deny = Array.isArray(opts.deny) ? new Set(opts.deny) : new Set(['errors', 'old']);

    // Merge strategy: 'merge' sets only missing keys, 'replace' overwrites.
    this.strategy = (opts.strategy === 'replace') ? 'replace' : 'merge';

    // Optional auth/header hooks
    this.headers = typeof opts.headers === 'function' ? opts.headers : () => (opts.headers || {});
    this.credentials = opts.credentials || 'same-origin';

    this._unsub = null;
    this._timer = null;
    this._pushing = false;
    this._pulling = false;

    this._pushThrottled = throttle(() => {
      this.push().catch((e) => console.warn('[RemoteSnapshot] push failed:', e));
    }, this.pushThrottleMs);
  }

  start() {
    if (this.pullOnStart) {
      // Do not block startup render; pull async.
      this.pull().catch((e) => console.warn('[RemoteSnapshot] pull failed:', e));
    }

    if (this.pushOnChange && !this._unsub) {
      this._unsub = this.cache.subscribe('*', () => this._pushThrottled());
    }

    if (this.pushIntervalMs > 0 && !this._timer) {
      this._timer = setInterval(() => {
        this.push().catch((e) => console.warn('[RemoteSnapshot] interval push failed:', e));
      }, this.pushIntervalMs);
    }
  }

  stop() {
    if (this._unsub) { this._unsub(); this._unsub = null; }
    if (this._timer) { clearInterval(this._timer); this._timer = null; }
  }

  _filterSnapshot(snapshot) {
    if (!snapshot || !Array.isArray(snapshot.entries)) return snapshot;

    if (!this.allow && !this.deny) return snapshot;

    const entries = snapshot.entries.filter(([k]) => {
      if (this.allow && !this.allow.has(k)) return false;
      if (this.deny && this.deny.has(k)) return false;
      return true;
    });

    return { ...snapshot, entries };
  }

  async pull() {
    if (this._pulling) return false;
    this._pulling = true;

    try {
      const res = await fetch(this.pullUrl, {
        method: 'GET',
        credentials: this.credentials,
        headers: {
          'Accept': 'application/json',
          ...this.headers(),
        },
      });

      if (!res.ok) return false;

      const snap = await res.json();
      const filtered = this._filterSnapshot(snap);

      // Merge strategy
      if (this.strategy === 'replace') {
        this.cache.hydrate(filtered);
        return true;
      }

      // 'merge': only set keys that don't exist locally
      if (filtered && Array.isArray(filtered.entries)) {
        // createCache.serialize() entries are: [key, value, meta]
        for (const [k, v, meta] of filtered.entries) {
          if (!this.cache.has(k)) this.cache.set(k, v, meta);
        }
      }

      return true;
    } finally {
      this._pulling = false;
    }
  }

  async push() {
    if (this._pushing) return false;
    this._pushing = true;

    try {
      const snap = this._filterSnapshot(this.cache.serialize());

      const res = await fetch(this.pushUrl, {
        method: 'PUT',
        credentials: this.credentials,
        headers: {
          'Content-Type': 'application/json',
          'Accept': 'application/json',
          ...this.headers(),
        },
        body: JSON.stringify(snap),
      });

      return res.ok;
    } finally {
      this._pushing = false;
    }
  }
}

class GlobalStore {
  constructor() {
    // Primary app state (persisted + cross-tab broadcast)
    this.appCache = createCache({
      maxSize: 500,
      ttl: 0,

      // ✅ create-cache.js options
      persist: true,
      persistKey: 'app_state',

      // ✅ cross-tab broadcast
      broadcast: true,
    });

    // UI-only / flash state (never persisted, never broadcast)
    this.uiCache = createCache({
      maxSize: 500,
      ttl: 0,
      persist: false,
      broadcast: false,
    });

    // Route keys between the two caches (keep a single cache-like API)
    this.uiKeys = new Set(DEFAULT_UI_KEYS);

    // One-time cleanup: if older builds persisted these UI keys, drop them.
    for (const k of this.uiKeys) {
      if (this.appCache.has(k)) this.appCache.del(k);
    }

    // Backwards-compatible main entry point
    this.cache = createRoutedCache(this.appCache, this.uiCache, this.uiKeys);

    // Dedicated cache for "models" (docs, etc.) with TTL (fast + optional)
    this.models = createCache({
      maxSize: 500,
      ttl: 10 * 60 * 1000, // 10 minutes
      persist: true,
      persistKey: 'app_models',
      broadcast: true,
    });

    // Encrypted vault (opt-in unlock)
    this.vault = new EncryptedVault({
      key: 'app_vault',
      throttleMs: 350,
      maxSize: 200,
    });

    // Param resolvers registry
    /** @type {Map<string, any>} */
    this._params = new Map();
    this._paramAliases = new Map(); // alias -> canonical param name

    // Optional remote snapshot sync
    this._remote = null;

    this._ensureDefaults();
  }

  _ensureDefaults() {
    // Only set defaults if missing
    if (this.cache.get('user') === undefined) this.cache.set('user', null);
    if (this.cache.get('theme') === undefined) this.cache.set('theme', 'light');
    if (this.cache.get('notifications') === undefined) this.cache.set('notifications', []);
    if (this.cache.get('errors') === undefined) this.cache.set('errors', {});
    if (this.cache.get('old') === undefined) this.cache.set('old', {});
  }

  // ----------------------------
  // Flash data
  // ----------------------------

  setErrors(errors = {}) { this.cache.set('errors', errors); }
  setOldInput(input = {}) { this.cache.set('old', input); }
  clearFlash() {
    this.cache.set('errors', {});
    this.cache.set('old', {});
  }

  // ----------------------------
  // Auth + UI actions
  // ----------------------------

  login(userData) {
    this.cache.set('user', userData);
    if (userData && userData.name) this.addNotification(`Welcome back, ${userData.name}!`);
  }

  logout() {
    this.cache.set('user', null);
    this.addNotification('You have been logged out.');
  }

  toggleTheme() {
    const current = this.cache.get('theme');
    const next = current === 'light' ? 'dark' : 'light';
    this.cache.set('theme', next);
  }

  addNotification(message) {
    const current = this.cache.get('notifications') || [];
    const note = { id: Date.now(), text: message };
    const next = [...current, note];
    this.cache.set('notifications', next);

    // Auto-remove after 3 seconds
    setTimeout(() => {
      const list = this.cache.get('notifications') || [];
      this.cache.set('notifications', list.filter(n => n.id !== note.id));
    }, 3000);
  }

  // ----------------------------
  // Model-like param transforms
  // ----------------------------

  /**
   * Register a "param" resolver:
   *   store.param('doc', async (slug) => fetchDoc(slug), { where: /^[a-z0-9-]+$/i })
   *
   * Options:
   *  - cache: 'models' | 'cache' | custom cache object with get/set/has
   *  - ttlMs: number
   *  - where: RegExp or (raw)=>boolean
   *  - key: (model)=>string    (reverse transform)
   *  - cacheKey: (raw)=>string (how it is stored)
   */
  param(name, loader, opts = {}) {
    const n = String(name || '').trim();
    if (!n) throw new Error('store.param(name, ...) requires a name');

    const entry = {
      load: typeof loader === 'function' ? loader : (loader && loader.load),
      where: opts.where,
      key: typeof opts.key === 'function' ? opts.key : null,
      cacheKey: typeof opts.cacheKey === 'function' ? opts.cacheKey : (raw) => `${n}:${String(raw)}`,
      ttlMs: Number.isFinite(opts.ttlMs) ? opts.ttlMs : undefined,
      cache: opts.cache === 'cache' ? this.cache : (opts.cache === 'models' || !opts.cache) ? this.models : opts.cache,
    };

    if (typeof entry.load !== 'function') {
      throw new Error(`store.param('${n}', loader) loader must be a function`);
    }

    this._params.set(n, entry);

    // Aliases let you bind a model param name to one or more route param names.
    // Example:
    //   store.param('doc', resolveDoc, { key: doc => doc.slug, alias: ['slug'] })
    // Then Router.route('docs.show', { slug: docObj }) can serialize via store.serializeParam('slug', docObj).
    const aliasRaw =
      opts.aliases ?? opts.alias ?? opts.routeParams ?? opts.routeParam ?? opts.param ?? opts.params ?? opts.field;

    const aliases = Array.isArray(aliasRaw) ? aliasRaw : (aliasRaw ? [aliasRaw] : []);
    for (const a of aliases) {
      const k = String(a ?? '').trim();
      if (!k) continue;
      this._paramAliases.set(k, n);
    }

    return this;
  }

  _resolveParamName(name) {
    const n = String(name ?? '').trim();
    if (!n) return '';
    if (this._params.has(n)) return n;
    return this._paramAliases.get(n) || n;
  }

  getParam(name) {
    const key = this._resolveParamName(name);
    return key ? this._params.get(key) : undefined;
  }

  /**
   * Reverse transform for URL generation.
   *
   * Lets you pass objects into Router.route()/Router.url():
   *   store.param('doc', ..., { key: doc => doc.slug, alias: ['slug'] })
   *   Router.route('docs.show', { slug: docObj })  // -> /docs/<doc.slug>
   */
 serializeParam(name, value) {
  const entry = this.getParam(name);

  // ✅ If store has no rule for this param, DO NOT "claim" it.
  // Returning undefined lets the Router fall back to its own object heuristics
  // (slug/id/uuid/key), AND it also allows model instances to self-serialize.
  if (!entry) {
    if (value && typeof value === 'object') {
      if (typeof value.toRouteKey === 'function') return value.toRouteKey();
      if (typeof value.getRouteKey === 'function') return value.getRouteKey();
      if (typeof value.toParam === 'function') return value.toParam(name);
    }
    return undefined;
  }

  if (value == null) return value;

  const t = typeof value;
  if (t === 'string' || t === 'number' || t === 'boolean') return value;

  if (typeof entry.key === 'function') {
    try {
      const out = entry.key(value);

      // ✅ If your key() can't serialize, return undefined so Router can fall back.
      return out == null ? undefined : out;
    } catch (e) {
      console.warn(`[Store] serializeParam('${String(name)}') failed:`, e);
      return undefined;
    }
  }

  // No key() => let Router decide
  return undefined;
}


  async resolveParam(name, raw, ctx = {}) {
    const n = this._resolveParamName(name);
    if (!n) throw new Error(`Invalid param name`);
    const entry = this._params.get(n);
    if (!entry) throw new Error(`No param resolver registered for '${n}'`);

    // reverse transform: allow passing model object -> key
    let key = raw;
    if (raw && typeof raw === 'object' && entry.key) {
      key = entry.key(raw);
    }

    // validate
    if (entry.where) {
      const ok = entry.where instanceof RegExp
        ? entry.where.test(String(key))
        : (typeof entry.where === 'function' ? !!entry.where(key, ctx) : true);
      if (!ok) throw new Error(`Param '${n}' failed constraint`);
    }

    const k = entry.cacheKey(key);
    const cache = entry.cache;

    if (cache && typeof cache.has === 'function' && cache.has(k)) return cache.get(k);

    const model = await entry.load(key, ctx);

    if (cache && typeof cache.set === 'function') {
      cache.set(k, model, entry.ttlMs ? { ttlMs: entry.ttlMs } : undefined);
    }

    return model;
  }

  /**
   * Middleware helper (Express-ish signature) for your Router:
   *   Router.get('/docs/:slug', store.paramMiddleware('doc', 'slug'), controller.show)
   */
  paramMiddleware(paramName, paramField = paramName, opts = {}) {
    return async (req, res, next) => {
      try {
        const raw = req?.params ? req.params[paramField] : undefined;
        const model = await this.resolveParam(paramName, raw, { req, res, ...opts });

        if (!req.models) req.models = {};
        req.models[paramName] = model;

        // Optional: replace param value with resolved model
        if (req.params) req.params[paramField] = model;

        next();
      } catch (e) {
        next(e);
      }
    };
  }

  // ----------------------------
  // Remote snapshot persistence
  // ----------------------------

  enableRemotePersistence(opts = {}) {
    if (this._remote) this._remote.stop();
    // Only persist/sync REAL app state (not flash/UI)
    this._remote = new RemoteSnapshotSync(this.appCache, opts);
    this._remote.start();
    return this;
  }

  disableRemotePersistence() {
    if (this._remote) this._remote.stop();
    this._remote = null;
  }

  pullRemoteSnapshot() {
    return this._remote ? this._remote.pull() : Promise.resolve(false);
  }

  pushRemoteSnapshot() {
    return this._remote ? this._remote.push() : Promise.resolve(false);
  }

  // ----------------------------
  // Cross-device realtime sync (RawNode.Live)
  // ----------------------------

  enableLiveSync(opts = {}) {
    // keep defaults safe: do NOT sync vault / errors / old input
    const allow = Array.isArray(opts.allow) ? opts.allow : ['user', 'theme'];

    // Only sync REAL app state (not flash/UI)
    return attachLiveSyncedCache(this.appCache, {
      room: opts.room || 'app',
      allow,
      ...opts,
    });
  }

  // ----------------------------
  // Engine bridge (signals)
  // ----------------------------

  /**
   * Returns a proxy that exposes Signals for every state key,
   * while still allowing method calls like $store.login(...)
   */
  getAsSignals() {
    const self = this;

    return new Proxy(this, {
      get(target, prop) {
        // Always allow symbols (inspect, util, etc.)
        if (typeof prop === 'symbol') return target[prop];

        // Expose real properties/methods first
        if (prop in target) {
          const v = target[prop];
          return typeof v === 'function' ? v.bind(target) : v;
        }

        // Otherwise treat as state key
        return self.cache.select(prop);
      },
    });
  }
}

export const store = new GlobalStore();

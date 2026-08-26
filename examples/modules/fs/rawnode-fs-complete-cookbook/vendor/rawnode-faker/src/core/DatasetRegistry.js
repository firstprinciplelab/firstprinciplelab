'use strict';

import en from '../datasets/en/index.js';
import es from '../datasets/es/index.js';
import { FakerConfigurationError } from './errors.js';
import { deepMerge, getPath, isPlainObject, structuredCloneSafe } from './utils.js';

function normalizeLocale(locale) {
  return String(locale || 'en').trim().replace('_', '-').toLowerCase();
}

function freezeDataset(record) {
  const visit = (value) => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return Object.freeze(value);
    }
    if (isPlainObject(value)) {
      for (const item of Object.values(value)) visit(item);
      return Object.freeze(value);
    }
    return value;
  };
  return visit(record);
}

/**
 * Versioned locale dataset registry with exact-locale -> language -> fallback resolution.
 */
export class DatasetRegistry {
  constructor(options = {}) {
    this.defaultLocale = normalizeLocale(options.defaultLocale || 'en');
    this._locales = new Map();
    this._resolved = new Map();
    this._overlays = new Map();

    this.registerLocale(en.locale, en, { override: true });
    this.registerLocale(es.locale, es, { override: true });

    for (const [locale, record] of Object.entries(options.locales || {})) {
      this.registerLocale(locale, record, { override: true });
    }
  }

  registerLocale(locale, record, options = {}) {
    const key = normalizeLocale(locale);
    if (!key) throw new FakerConfigurationError('Dataset locale name cannot be empty.');
    if (this._locales.has(key) && options.override !== true) {
      throw new FakerConfigurationError(`Dataset locale "${key}" is already registered.`);
    }

    const normalized = isPlainObject(record) && 'data' in record
      ? {
          locale: key,
          fallback: record.fallback ? normalizeLocale(record.fallback) : null,
          version: String(record.version || '1.0.0'),
          source: record.source || 'application',
          syntheticOnly: record.syntheticOnly !== false,
          data: structuredCloneSafe(record.data || {}),
        }
      : {
          locale: key,
          fallback: null,
          version: '1.0.0',
          source: 'application',
          syntheticOnly: true,
          data: structuredCloneSafe(record || {}),
        };

    this._locales.set(key, freezeDataset(normalized));
    this._resolved.clear();
    return this;
  }

  unregisterLocale(locale) {
    const removed = this._locales.delete(normalizeLocale(locale));
    this._resolved.clear();
    return removed;
  }

  extend(locale, overlay, options = {}) {
    const key = normalizeLocale(locale);
    if (!isPlainObject(overlay)) throw new FakerConfigurationError('Dataset overlays must be plain objects.');
    const namespace = String(options.namespace || 'global');
    const overlayKey = `${namespace}:${key}`;
    const previous = this._overlays.get(overlayKey) || {};
    this._overlays.set(overlayKey, deepMerge(previous, overlay));
    this._resolved.clear();
    return this;
  }

  clearOverlay(locale, namespace = 'global') {
    const removed = this._overlays.delete(`${namespace}:${normalizeLocale(locale)}`);
    this._resolved.clear();
    return removed;
  }

  hasLocale(locale) {
    const chain = this.fallbackChain(locale);
    return chain.some((key) => this._locales.has(key));
  }

  fallbackChain(locale, fallback = this.defaultLocale) {
    const exact = normalizeLocale(locale || this.defaultLocale);
    const language = exact.split('-')[0];
    const out = [];
    const add = (value) => {
      const key = normalizeLocale(value);
      if (key && !out.includes(key)) out.push(key);
    };

    add(exact);
    add(language);

    // Follow declared fallbacks for every discovered locale, not only the exact key.
    // This makes language fallback work for requests such as fr-CA -> fr -> en.
    for (let index = 0; index < out.length; index++) {
      const record = this._locales.get(out[index]);
      if (record?.fallback) add(record.fallback);
    }

    add(fallback);
    add(this.defaultLocale);
    return out;
  }

  resolve(locale, options = {}) {
    const namespace = String(options.namespace || 'global');
    const key = `${namespace}:${normalizeLocale(locale || this.defaultLocale)}`;
    if (this._resolved.has(key)) return this._resolved.get(key);

    const chain = this.fallbackChain(locale, options.fallbackLocale);
    let merged = {};
    let metadata = null;

    // Merge fallback first, exact last.
    for (const localeKey of chain.slice().reverse()) {
      const record = this._locales.get(localeKey);
      if (!record) continue;
      merged = deepMerge(merged, record.data);
      // Iteration is fallback-first and exact-last, so the last record is the
      // highest-priority source and should own the exposed metadata.
      metadata = record;
      const globalOverlay = this._overlays.get(`global:${localeKey}`);
      if (globalOverlay) merged = deepMerge(merged, globalOverlay);
      if (namespace !== 'global') {
        const scopedOverlay = this._overlays.get(`${namespace}:${localeKey}`);
        if (scopedOverlay) merged = deepMerge(merged, scopedOverlay);
      }
    }

    if (!metadata) {
      throw new FakerConfigurationError(`No dataset could be resolved for locale "${locale}".`, {
        details: { chain, available: this.locales() },
      });
    }

    const resolved = freezeDataset({
      locale: normalizeLocale(locale || metadata.locale),
      resolvedFrom: chain.filter((entry) => this._locales.has(entry)),
      version: metadata.version,
      source: metadata.source,
      syntheticOnly: metadata.syntheticOnly,
      data: merged,
    });
    this._resolved.set(key, resolved);
    return resolved;
  }

  get(path, options = {}) {
    const record = this.resolve(options.locale, options);
    const value = getPath(record.data, path);
    if (value === undefined && options.required !== false) {
      throw new FakerConfigurationError(`Dataset path "${path}" is unavailable for locale "${record.locale}".`, {
        path,
        details: { resolvedFrom: record.resolvedFrom },
      });
    }
    return value;
  }

  locales() {
    return Array.from(this._locales.keys()).sort();
  }

  describe(locale) {
    const key = normalizeLocale(locale);
    const record = this._locales.get(key);
    if (!record) return null;
    return {
      locale: record.locale,
      fallback: record.fallback,
      version: record.version,
      source: record.source,
      syntheticOnly: record.syntheticOnly,
      topLevelKeys: Object.keys(record.data),
    };
  }

  snapshot() {
    return {
      defaultLocale: this.defaultLocale,
      locales: this.locales().map((locale) => this.describe(locale)),
      overlays: Array.from(this._overlays.keys()),
    };
  }
}

export default DatasetRegistry;

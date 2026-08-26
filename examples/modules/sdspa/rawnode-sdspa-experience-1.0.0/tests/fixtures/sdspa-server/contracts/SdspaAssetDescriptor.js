'use strict';

import { deepFreeze, normalizeAssetScope, normalizeAssetType, normalizeList, sha256 } from '../core/support.js';
import { SdspaConfigurationError } from '../core/errors.js';

const SAFE_ATTRIBUTE = /^[A-Za-z_:][A-Za-z0-9:._-]*$/;
const FORBIDDEN_ATTRIBUTE = /^on/i;

export class SdspaAssetDescriptor {
  constructor(input, defaults = {}) {
    const source = typeof input === 'string' ? { url: input } : { ...(input || {}) };
    const url = source.url == null ? null : String(source.url).trim();
    const content = source.content == null ? null : String(source.content);
    const type = normalizeAssetType(source.type || defaults.type, url);
    const id = String(source.id || source.name || url || `${type}:${sha256(content || '')}`).trim();
    if (!id) throw new SdspaConfigurationError('SDSPA asset requires an id, URL, or inline content.', { code: 'SDSPA_ASSET_ID_REQUIRED' });
    if (!url && content == null && !['preconnect'].includes(type)) {
      throw new SdspaConfigurationError(`SDSPA asset '${id}' requires a URL or content.`, { code: 'SDSPA_ASSET_SOURCE_REQUIRED' });
    }

    this.id = id;
    this.type = type;
    this.url = url;
    this.content = content;
    this.dependencies = Object.freeze(normalizeList(source.dependencies || source.dependsOn));
    /*
     * `scope` is canonical. `lifetime` remains the protocol/discovery alias
     * emitted by document asset discovery and older manifests.
     */
    this.scope = normalizeAssetScope(
      source.scope
      || source.lifetime
      || defaults.scope
      || defaults.lifetime,
      'page',
    );
    this.lifetime = this.scope;
    this.owner = source.owner || defaults.owner || null;
    this.phase = normalizePhase(source.phase, type);
    this.required = source.required !== false;
    this.critical = source.critical === true || (source.critical !== false && this.phase === 'before-commit');
    this.blocking = source.blocking ?? this.critical;
    this.preload = source.preload ?? this.critical;
    this.unload = normalizeUnload(source.unload, type, this.scope);
    this.priority = source.priority || 'auto';
    this.integrity = source.integrity || null;
    this.nonce = source.nonce || null;
    this.crossorigin = source.crossorigin ?? source.crossOrigin ?? null;
    this.referrerpolicy = source.referrerpolicy ?? source.referrerPolicy ?? null;
    this.media = source.media || null;
    this.as = source.as || inferAs(type);
    this.fetchpriority = source.fetchpriority ?? source.fetchPriority ?? null;
    this.timeoutMs = normalizeTimeout(source.timeoutMs ?? defaults.timeoutMs, type);
    this.retries = Math.max(0, Math.min(10, Math.trunc(Number(source.retries) || 0)));
    this.attributes = deepFreeze(normalizeAttributes(source.attributes));
    this.metadata = deepFreeze({ ...(source.metadata || {}) });
    this.fingerprint = String(source.fingerprint || sha256({ id, type, url, content, integrity: this.integrity, attributes: this.attributes }));
    Object.freeze(this);
  }

  toJSON() {
    return {
      id: this.id,
      type: this.type,
      url: this.url,
      content: this.content,
      dependencies: [...this.dependencies],
      scope: this.scope,
      lifetime: this.lifetime,
      owner: this.owner,
      phase: this.phase,
      required: this.required,
      critical: this.critical,
      blocking: this.blocking,
      preload: this.preload,
      unload: this.unload,
      priority: this.priority,
      integrity: this.integrity,
      nonce: this.nonce,
      crossorigin: this.crossorigin,
      referrerpolicy: this.referrerpolicy,
      media: this.media,
      as: this.as,
      fetchpriority: this.fetchpriority,
      timeoutMs: this.timeoutMs,
      retries: this.retries,
      attributes: { ...this.attributes },
      metadata: { ...this.metadata },
      fingerprint: this.fingerprint,
    };
  }

  static from(value, defaults = {}) {
    return value instanceof SdspaAssetDescriptor ? value : new SdspaAssetDescriptor(value, defaults);
  }

  static list(values, defaults = {}) {
    const source = values == null ? [] : (Array.isArray(values) ? values : [values]);
    const unique = new Map();
    for (const value of source) {
      const descriptor = SdspaAssetDescriptor.from(value, defaults);
      const current = unique.get(descriptor.id);
      if (current && current.fingerprint !== descriptor.fingerprint) {
        throw new SdspaConfigurationError(`Conflicting SDSPA asset descriptor '${descriptor.id}'.`, {
          code: 'SDSPA_ASSET_CONFLICT',
          details: { id: descriptor.id },
        });
      }
      unique.set(descriptor.id, descriptor);
    }
    return Object.freeze([...unique.values()]);
  }
}

function normalizePhase(value, type) {
  const requested = String(value || '').trim().toLowerCase();
  if (['before-commit', 'after-commit', 'idle'].includes(requested)) return requested;
  return type === 'style' || type === 'font' || type === 'module' || type === 'module-preload'
    ? 'before-commit'
    : 'after-commit';
}

function normalizeUnload(value, type, scope) {
  const requested = String(value || '').trim().toLowerCase();
  if (['never', 'when-unused', 'navigation'].includes(requested)) return requested;
  if (scope === 'application') return 'never';
  if (['style', 'script', 'preload', 'module-preload', 'preconnect'].includes(type)) return 'when-unused';
  return 'never';
}

function normalizeTimeout(value, type) {
  const number = Number(value);
  if (Number.isFinite(number) && number > 0) return Math.min(120_000, Math.trunc(number));
  return type === 'image' ? 10_000 : 15_000;
}

function inferAs(type) {
  return ({ style: 'style', module: 'script', script: 'script', image: 'image', font: 'font', media: 'video', fetch: 'fetch', json: 'fetch' })[type] || null;
}

function normalizeAttributes(value) {
  const output = Object.create(null);
  for (const [key, entry] of Object.entries(value || {})) {
    if (!SAFE_ATTRIBUTE.test(key) || FORBIDDEN_ATTRIBUTE.test(key)) continue;
    if (entry == null || entry === false || typeof entry === 'function') continue;
    output[key] = entry === true ? '' : String(entry);
  }
  return output;
}

export default SdspaAssetDescriptor;

export function normalizeSdspaAssets(values, defaults = {}) {
  return SdspaAssetDescriptor.list(values, defaults);
}

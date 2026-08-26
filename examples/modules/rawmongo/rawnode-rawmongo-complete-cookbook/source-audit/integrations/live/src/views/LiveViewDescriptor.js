'use strict';

import { createHash } from 'node:crypto';
import { LiveViewError } from './LiveViewError.js';

export const LIVE_VIEW_FORMAT = Object.freeze({
  RNV: 'rnv',
  MARKDOWN: 'markdown',
  DOCS: 'docs',
});

export const LIVE_MARKDOWN_TRUST = Object.freeze({
  APPLICATION: 'application',
  TENANT: 'tenant',
  UNTRUSTED: 'untrusted',
});

const FORMAT_ALIASES = Object.freeze({
  rnv: LIVE_VIEW_FORMAT.RNV,
  view: LIVE_VIEW_FORMAT.RNV,
  html: LIVE_VIEW_FORMAT.RNV,
  md: LIVE_VIEW_FORMAT.MARKDOWN,
  markdown: LIVE_VIEW_FORMAT.MARKDOWN,
  docs: LIVE_VIEW_FORMAT.DOCS,
  documentation: LIVE_VIEW_FORMAT.DOCS,
  'docs-markdown': LIVE_VIEW_FORMAT.DOCS,
});
const TRUST_VALUES = new Set(Object.values(LIVE_MARKDOWN_TRUST));
const UNSAFE_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const TOP_LEVEL_OPTION_KEYS = Object.freeze([
  'layout',
  'toc',
  'tocDepth',
  'components',
  'tokens',
  'title',
  'pageModules',
  'sdspaRegions',
  'morph',
]);

export function normalizeLiveViewDescriptor(input, options = {}) {
  if (typeof input === 'string') {
    const name = normalizeName(input);
    if (!name) throw descriptorError('Live view name cannot be empty.', input);
    return freezeDescriptor({
      name,
      format: LIVE_VIEW_FORMAT.RNV,
      trust: LIVE_MARKDOWN_TRUST.APPLICATION,
      options: Object.freeze({}),
      legacyString: true,
    });
  }

  if (!isPlainObject(input)) {
    throw descriptorError('LiveComponent.static view must be a view name string or a descriptor object.', input);
  }

  const name = normalizeName(input.name ?? input.view);
  if (!name) throw descriptorError('Live view descriptor requires a non-empty name.', input);

  const format = normalizeFormat(input.format ?? options.defaultFormat ?? LIVE_VIEW_FORMAT.RNV);
  const trust = normalizeTrust(input.trust ?? input.security?.trust ?? options.defaultTrust ?? LIVE_MARKDOWN_TRUST.APPLICATION);
  const descriptorOptions = copySafeObject(input.options, 0, options.maxDescriptorDepth || 8);

  for (const key of TOP_LEVEL_OPTION_KEYS) {
    if (Object.prototype.hasOwnProperty.call(input, key) && !Object.prototype.hasOwnProperty.call(descriptorOptions, key)) {
      descriptorOptions[key] = copySafeValue(input[key], 0, options.maxDescriptorDepth || 8);
    }
  }

  if (format === LIVE_VIEW_FORMAT.RNV && trust !== LIVE_MARKDOWN_TRUST.APPLICATION) {
    throw new LiveViewError('RNV Live views are application-trusted templates and cannot use a tenant or untrusted Markdown profile.', {
      code: 'LIVE_VIEW_DESCRIPTOR_INVALID',
      status: 422,
      details: { format, trust },
    });
  }

  if (descriptorOptions.tocDepth != null) {
    const depth = Number(descriptorOptions.tocDepth);
    if (!Number.isFinite(depth)) throw descriptorError('tocDepth must be a finite number.', input);
    descriptorOptions.tocDepth = Math.max(1, Math.min(6, Math.trunc(depth)));
  }

  if (descriptorOptions.pageModules != null) descriptorOptions.pageModules = normalizePageModules(descriptorOptions.pageModules);
  if (descriptorOptions.sdspaRegions != null) descriptorOptions.sdspaRegions = normalizeRegionList(descriptorOptions.sdspaRegions);
  if (descriptorOptions.morph != null) descriptorOptions.morph = descriptorOptions.morph !== false;

  return freezeDescriptor({
    name,
    format,
    trust,
    options: deepFreeze(descriptorOptions),
    legacyString: false,
  });
}

export function isLiveViewDescriptor(value) {
  return !!(value && typeof value === 'object' && value.__rawnodeLiveViewDescriptor === true);
}

export function liveViewDescriptorFingerprint(descriptor) {
  const normalized = isLiveViewDescriptor(descriptor) ? descriptor : normalizeLiveViewDescriptor(descriptor);
  return createHash('sha256').update(stableStringify({
    name: normalized.name,
    format: normalized.format,
    trust: normalized.trust,
    options: normalized.options,
  })).digest('base64url');
}

export function normalizeLiveViewFormat(value) {
  return normalizeFormat(value);
}

function normalizeName(value) {
  const name = String(value ?? '').trim().replace(/\\/g, '/');
  if (!name || name.length > 2048 || /[\u0000-\u001f\u007f]/.test(name)) return '';
  return name;
}

function normalizeFormat(value) {
  const key = String(value ?? '').trim().toLowerCase();
  const format = FORMAT_ALIASES[key];
  if (!format) {
    throw new LiveViewError(`Unknown RawNode Live view format: ${key || '(empty)'}.`, {
      code: 'LIVE_VIEW_FORMAT_UNKNOWN',
      status: 422,
      details: { format: key || null },
    });
  }
  return format;
}

function normalizeTrust(value) {
  const trust = String(value ?? LIVE_MARKDOWN_TRUST.APPLICATION).trim().toLowerCase();
  if (!TRUST_VALUES.has(trust)) {
    throw new LiveViewError(`Unknown RawNode Live Markdown trust profile: ${trust || '(empty)'}.`, {
      code: 'LIVE_MARKDOWN_TRUST_INVALID',
      status: 422,
      details: { trust: trust || null },
    });
  }
  return trust;
}

function freezeDescriptor(value) {
  return Object.freeze({
    __rawnodeLiveViewDescriptor: true,
    name: value.name,
    format: value.format,
    trust: value.trust,
    options: value.options,
    legacyString: value.legacyString === true,
    fingerprint: liveDescriptorHash(value),
  });
}

function liveDescriptorHash(value) {
  return createHash('sha256').update(stableStringify({
    name: value.name,
    format: value.format,
    trust: value.trust,
    options: value.options,
  })).digest('base64url');
}

function copySafeObject(value, depth, maxDepth) {
  if (!isPlainObject(value)) return Object.create(null);
  if (depth > maxDepth) throw descriptorError('Live view descriptor exceeds the maximum nesting depth.', value);
  const output = Object.create(null);
  for (const [key, entry] of Object.entries(value)) {
    if (UNSAFE_KEYS.has(key)) continue;
    output[key] = copySafeValue(entry, depth + 1, maxDepth);
  }
  return output;
}

function copySafeValue(value, depth, maxDepth) {
  if (value == null || ['string', 'number', 'boolean'].includes(typeof value)) return value;
  if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') return undefined;
  if (depth > maxDepth) throw descriptorError('Live view descriptor exceeds the maximum nesting depth.', value);
  if (Array.isArray(value)) return value.slice(0, 256).map((entry) => copySafeValue(entry, depth + 1, maxDepth));
  if (isPlainObject(value)) return copySafeObject(value, depth + 1, maxDepth);
  return String(value);
}

function normalizePageModules(value) {
  const list = Array.isArray(value) ? value : [value];
  if (list.length > 32) {
    throw new LiveViewError('Live view pageModules exceeds the maximum of 32 entries.', {
      code: 'LIVE_VIEW_PAGE_MODULE_LIMIT',
      status: 413,
      details: { maxItems: 32 },
    });
  }

  const output = [];
  for (const entry of list) {
    const text = String(entry ?? '').trim();
    if (!text || output.includes(text)) continue;
    if (Buffer.byteLength(text) > 512 || !isSafePageModule(text)) {
      throw new LiveViewError(`Live view page module is not a safe application asset: ${text || '(empty)'}.`, {
        code: 'LIVE_VIEW_PAGE_MODULE_INVALID',
        status: 422,
      });
    }
    output.push(text);
  }
  return Object.freeze(output);
}

function normalizeRegionList(value) {
  const list = Array.isArray(value) ? value : [value];
  if (list.length > 32) {
    throw new LiveViewError('Live view sdspaRegions exceeds the maximum of 32 entries.', {
      code: 'LIVE_VIEW_REGION_LIMIT',
      status: 413,
      details: { maxItems: 32 },
    });
  }

  const output = [];
  for (const entry of list) {
    const text = String(entry ?? '').trim();
    if (!text || output.includes(text)) continue;
    if (Buffer.byteLength(text) > 256 || /[\u0000-\u001f\u007f<>]/.test(text)) {
      throw new LiveViewError('Live view SDSPA region selector is invalid.', {
        code: 'LIVE_VIEW_REGION_INVALID',
        status: 422,
      });
    }
    output.push(text);
  }
  return Object.freeze(output);
}

function isSafePageModule(value) {
  if (/^#[A-Za-z][A-Za-z0-9_./@-]{0,255}$/.test(value)) return true;
  if (!value.startsWith('/') || value.startsWith('//')) return false;
  let parsed;
  try { parsed = new URL(value, 'http://rawnode.local'); } catch { return false; }
  if (parsed.origin !== 'http://rawnode.local') return false;
  if (parsed.pathname.split('/').some((segment) => segment === '..')) return false;
  return /\.(?:m?js)$/i.test(parsed.pathname);
}

function deepFreeze(value) {
  if (!value || typeof value !== 'object' || Object.isFrozen(value)) return value;
  Object.freeze(value);
  for (const entry of Object.values(value)) deepFreeze(entry);
  return value;
}

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function descriptorError(message, input) {
  return new LiveViewError(message, {
    code: 'LIVE_VIEW_DESCRIPTOR_INVALID',
    status: 422,
    details: { inputType: input == null ? String(input) : typeof input },
  });
}

function stableStringify(value) {
  const seen = new Set();
  const walk = (input) => {
    if (input == null || typeof input !== 'object') return JSON.stringify(input);
    if (seen.has(input)) throw descriptorError('Live view descriptor cannot contain cycles.', input);
    seen.add(input);
    let output;
    if (Array.isArray(input)) output = `[${input.map(walk).join(',')}]`;
    else output = `{${Object.keys(input).sort().map((key) => `${JSON.stringify(key)}:${walk(input[key])}`).join(',')}}`;
    seen.delete(input);
    return output;
  };
  return walk(value);
}

'use strict';

import {
  EditorAuthenticationError,
  EditorValidationError,
} from '../core/EditorError.js';
import { assertBytes, assertCount, utf8Bytes } from '../core/Limits.js';

const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g;
const BIDI_CONTROLS = /[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g;
const BLOCKED_KEYS = new Set(['__proto__', 'prototype', 'constructor']);
const ABSOLUTE_SCHEME = /^([a-z][a-z0-9+.-]*):/i;

function isPlainObject(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

function decodeUntilStable(input, passes = 4) {
  let value = String(input ?? '');
  for (let i = 0; i < passes; i++) {
    try {
      const next = decodeURIComponent(value);
      if (next === value) break;
      value = next;
    } catch {
      break;
    }
  }
  return value;
}

function normalizeProtocols(value, fallback) {
  const list = Array.isArray(value) ? value : (value ? String(value).split(',') : fallback);
  return new Set(list.map((entry) => {
    const protocol = String(entry || '').trim().toLowerCase();
    return protocol && !protocol.endsWith(':') ? `${protocol}:` : protocol;
  }).filter(Boolean));
}

export class TrustedEditorHtml {
  constructor(html, metadata = null) {
    this.__rawNodeTrustedEditorHtml = 1;
    this.html = String(html ?? '');
    this.metadata = metadata;
    Object.freeze(this);
  }

  toString() {
    return this.html;
  }
}

export class EditorSecurityPolicy {
  constructor(options = {}) {
    this.options = options;
    this.limits = options.limits || {};
    this.allowedLinkProtocols = normalizeProtocols(options.allowedLinkProtocols, ['http:', 'https:', 'mailto:', 'tel:']);
    this.allowedImageProtocols = normalizeProtocols(options.allowedImageProtocols, ['http:', 'https:']);
    this.allowRelativeUrls = options.allowRelativeUrls !== false;
    this.allowFragments = options.allowFragments !== false;
    this.allowDataImages = options.allowDataImages === true;
    this.allowRawHtml = options.allowRawHtml === true;
    this.requireAuthentication = options.requireAuthentication === true;
    this.blockBidiControls = options.blockBidiControls !== false;
  }

  assertAuthenticated(context = {}) {
    if (!this.requireAuthentication) return true;
    if (context.actorId || context.user || context.actor) return true;
    throw new EditorAuthenticationError('Authentication is required to access the editor.');
  }

  sanitizeUrl(value, options = {}) {
    const kind = options.kind || 'link';
    const fallback = options.fallback ?? '#';
    const maxBytes = options.maxBytes || this.limits.maxUrlBytes || 16 * 1024;

    let raw = decodeUntilStable(String(value ?? '').trim())
      .replace(CONTROL_CHARS, '')
      .replace(/\s+/g, ' ')
      .trim();

    if (this.blockBidiControls) raw = raw.replace(BIDI_CONTROLS, '');
    if (!raw) return fallback;
    if (utf8Bytes(raw) > maxBytes) return fallback;

    if (raw.startsWith('#')) return this.allowFragments ? raw : fallback;
    if (/^(?:\/|\.\/|\.\.\/|\?)/.test(raw)) return this.allowRelativeUrls ? raw : fallback;

    const compact = raw.replace(/[\s\u00a0]+/g, '');
    const match = compact.match(ABSOLUTE_SCHEME);
    if (!match) return this.allowRelativeUrls ? raw : fallback;

    const protocol = `${match[1].toLowerCase()}:`;
    if (kind === 'image' && protocol === 'data:' && this.allowDataImages) {
      return /^data:image\/(?:png|gif|jpeg|jpg|webp|avif);base64,/i.test(compact) ? compact : fallback;
    }

    const allowed = kind === 'image' ? this.allowedImageProtocols : this.allowedLinkProtocols;
    return allowed.has(protocol) ? raw : fallback;
  }

  sanitizeObject(value, options = {}) {
    const maxDepth = options.maxDepth ?? this.limits.maxMetaDepth ?? 16;
    const maxKeys = options.maxKeys ?? this.limits.maxObjectKeys ?? 10_000;
    const maxArrayItems = options.maxArrayItems ?? this.limits.maxArrayItems ?? 10_000;
    const maxBytes = options.maxBytes ?? this.limits.maxMetaBytes ?? 256 * 1024;
    const seen = new WeakMap();
    let keyCount = 0;

    const visit = (input, depth) => {
      if (input == null || typeof input === 'string' || typeof input === 'boolean') return input;
      if (typeof input === 'number') return Number.isFinite(input) ? input : null;
      if (typeof input === 'bigint') return String(input);
      if (typeof input !== 'object') return undefined;
      if (depth > maxDepth) {
        throw new EditorValidationError('Editor object exceeds the configured nesting depth.', {
          code: 'EDITOR_OBJECT_DEPTH_EXCEEDED',
          details: { maxDepth },
        });
      }
      if (seen.has(input)) {
        throw new EditorValidationError('Editor object cannot contain circular references.', {
          code: 'EDITOR_OBJECT_CIRCULAR',
        });
      }
      seen.set(input, true);

      if (Array.isArray(input)) {
        assertCount(input, maxArrayItems, 'editor array');
        const out = [];
        for (const item of input) {
          const next = visit(item, depth + 1);
          if (next !== undefined) out.push(next);
        }
        return out;
      }

      if (!isPlainObject(input)) return undefined;
      const out = Object.create(null);
      for (const [key, item] of Object.entries(input)) {
        if (BLOCKED_KEYS.has(key)) continue;
        keyCount++;
        if (keyCount > maxKeys) {
          throw new EditorValidationError('Editor object exceeds the configured key limit.', {
            code: 'EDITOR_OBJECT_KEY_LIMIT_EXCEEDED',
            details: { maxKeys },
          });
        }
        const next = visit(item, depth + 1);
        if (next !== undefined) out[key] = next;
      }
      return out;
    };

    const result = visit(value, 0);
    assertBytes(result, maxBytes, options.label || 'editor object');
    return result;
  }

  sanitizeMeta(meta) {
    if (!isPlainObject(meta)) return Object.create(null);
    return this.sanitizeObject(meta, {
      label: 'editor metadata',
      maxBytes: this.limits.maxMetaBytes,
      maxDepth: this.limits.maxMetaDepth,
      maxKeys: this.limits.maxMetaKeys,
    });
  }

  assertBlock(block) {
    assertBytes(block, this.limits.maxBlockBytes, 'editor block');
    return true;
  }

  assertDocument(document) {
    assertCount(document?.blocks || [], this.limits.maxBlocks, 'editor blocks');
    assertBytes(document, this.limits.maxDocumentBytes, 'editor document');
    return true;
  }

  assertOperation(operation) {
    assertBytes(operation, this.limits.maxOperationBytes, 'editor operation');
    return true;
  }

  trustHtml(html, metadata = null) {
    if (!this.allowRawHtml) {
      throw new EditorValidationError('Raw editor HTML is disabled by policy.', {
        code: 'EDITOR_RAW_HTML_DISABLED',
      });
    }
    return new TrustedEditorHtml(html, metadata);
  }

  isTrustedHtml(value) {
    return value instanceof TrustedEditorHtml || value?.__rawNodeTrustedEditorHtml === 1;
  }
}

export function createEditorSecurityPolicy(config = {}) {
  return new EditorSecurityPolicy(config.security || config);
}

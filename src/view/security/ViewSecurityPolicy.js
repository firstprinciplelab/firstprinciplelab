'use strict';

// src/view/security/ViewSecurityPolicy.js

import { createHash } from 'node:crypto';
import { brandTrustedHtml, isAuthenticSafeAttributeBag, isAuthenticTrustedHtml } from './TrustedValues.js';

const DEFAULT_PROTOCOLS = Object.freeze(['http:', 'https:', 'mailto:', 'tel:']);
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g;
const DANGEROUS_SCHEME = /^(?:javascript|data|vbscript|file|filesystem|blob):/i;
const ESCAPE_MAP = Object.freeze({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' });
const ESCAPE_RE = /[&<>"']/g;

function escapeText(value) {
  if (value == null) return '';
  return String(value).replace(ESCAPE_RE, (character) => ESCAPE_MAP[character]);
}

function decodeUntilStable(input, maxPasses = 3) {
  let value = String(input ?? '');
  for (let i = 0; i < maxPasses; i++) {
    try {
      const next = decodeURIComponent(value);
      if (next === value) break;
      value = next;
    } catch { break; }
  }
  return value;
}

function normalizeProtocolList(value) {
  if (!value) return DEFAULT_PROTOCOLS.slice();
  const list = Array.isArray(value) ? value : String(value).split(',');
  return list
    .map((entry) => String(entry).trim().toLowerCase())
    .filter(Boolean)
    .map((entry) => entry.endsWith(':') ? entry : `${entry}:`);
}

function legacyTrusted(value) {
  return !!(value && typeof value === 'object' && (
    value.__rnSafeHtml === 1
    || value.__htmlUnsafe === true
    || typeof value.toHtml === 'function'
    || typeof value.toHTML === 'function'
  ));
}

function trustedToString(value) {
  if (typeof value?.toHtml === 'function') return String(value.toHtml());
  if (typeof value?.toHTML === 'function') return String(value.toHTML());
  if (Object.prototype.hasOwnProperty.call(value || {}, 'html')) return String(value.html ?? '');
  return String(value ?? '');
}

export class TrustedHtml {
  constructor(html, meta = null) {
    Object.defineProperties(this, {
      html: { configurable: false, enumerable: true, writable: false, value: String(html ?? '') },
      meta: { configurable: false, enumerable: true, writable: false, value: meta && typeof meta === 'object' ? Object.freeze({ ...meta }) : null },
      // Retained only for old consumer code and serializers. Trust decisions no
      // longer depend on this forgeable property.
      __rnSafeHtml: { configurable: false, enumerable: false, writable: false, value: 1 },
    });
    brandTrustedHtml(this);
    Object.freeze(this);
  }

  toHtml() { return this.html; }
  toHTML() { return this.html; }
  toString() { return this.html; }
  [Symbol.toPrimitive]() { return this.html; }
}

export class ViewSecurityError extends Error {
  constructor(message, options = {}) {
    super(message, { cause: options.cause });
    this.name = 'ViewSecurityError';
    this.code = options.code || 'VIEW_SECURITY_ERROR';
    this.context = options.context || null;
    this.details = options.details || null;
  }
}

/** Central zero-dependency policy for trusted values, output sinks, URLs and CSP. */
export class ViewSecurityPolicy {
  constructor(options = {}) {
    this.options = {
      allowedProtocols: normalizeProtocolList(options.allowedProtocols),
      allowRelativeUrls: options.allowRelativeUrls !== false,
      allowFragments: options.allowFragments !== false,
      allowProtocolRelative: options.allowProtocolRelative !== false,
      fallbackHref: options.fallbackHref || '#',
      blockUnicodeControlChars: options.blockUnicodeControlChars !== false,
      requireTrustedHtmlForRaw: options.requireTrustedHtmlForRaw === true,
      acceptLegacyTrustedHtml: options.acceptLegacyTrustedHtml !== false,
      untrustedRawPolicy: options.untrustedRawPolicy || (options.requireTrustedHtmlForRaw ? 'throw' : 'allow'),
      rawAttributePolicy: options.rawAttributePolicy || (options.requireTrustedHtmlForRaw ? 'throw' : 'allow'),
      cspNonce: options.cspNonce || null,
      autoNonceScripts: options.autoNonceScripts === true,
      autoNonceStyles: options.autoNonceStyles === true,
      markdownHtmlPolicy: options.markdownHtmlPolicy || 'escape',
      onViolation: typeof options.onViolation === 'function' ? options.onViolation : null,
    };
    this._reported = new Set();
    const publicOptions = { ...this.options, onViolation: undefined, cspNonce: undefined };
    this._identity = createHash('sha256').update(JSON.stringify(publicOptions)).digest('hex');
    this._helpers = null;
  }

  clone(overrides = {}) { return new ViewSecurityPolicy({ ...this.options, ...overrides }); }
  forRender(options = {}) {
    const cspNonce = options.nonce ?? options.cspNonce ?? this.options.cspNonce;
    const onViolation = options.onViolation || this.options.onViolation;
    if (cspNonce === this.options.cspNonce && onViolation === this.options.onViolation) return this;
    return this.clone({ cspNonce, onViolation });
  }

  nonce(value = undefined) {
    if (value !== undefined) {
      this.options.cspNonce = value == null ? null : String(value);
      return this;
    }
    return this.options.cspNonce || '';
  }

  trusted(html, meta = null) { return new TrustedHtml(html, meta); }

  isTrustedHtml(value, options = {}) {
    if (isAuthenticTrustedHtml(value)) return true;
    const acceptLegacy = options.acceptLegacy ?? this.options.acceptLegacyTrustedHtml;
    return acceptLegacy && legacyTrusted(value);
  }

  _violation(code, message, details = null, policy = 'warn') {
    const error = new ViewSecurityError(message, { code, context: details?.context || null, details });
    if (policy === 'throw' || this.options.requireTrustedHtmlForRaw) throw error;
    if (policy === 'warn') {
      const key = `${code}:${details?.context || ''}`;
      if (!this._reported.has(key)) {
        this._reported.add(key);
        try { this.options.onViolation?.(error); } catch {}
      }
    }
    return error;
  }

  raw(value, options = {}) {
    const context = typeof options === 'string' ? options : options.context || 'html';
    if (this.isTrustedHtml(value)) return trustedToString(value);

    const policy = context === 'attribute'
      ? this.options.rawAttributePolicy
      : this.options.untrustedRawPolicy;

    if (this.options.requireTrustedHtmlForRaw || policy === 'throw' || policy === 'warn') {
      this._violation(
        context === 'attribute' ? 'VIEW_UNTRUSTED_RAW_ATTRIBUTE' : 'VIEW_UNTRUSTED_RAW_HTML',
        `[rawnode-view] Raw ${context === 'attribute' ? 'attribute' : 'HTML'} output requires a TrustedHtml value under the active security policy.`,
        { context, valueType: value == null ? String(value) : typeof value },
        policy,
      );
    }

    return String(value ?? '');
  }

  escape(value) {
    if (isAuthenticSafeAttributeBag(value)) return String(value);
    if (this.isTrustedHtml(value)) return trustedToString(value);
    return escapeText(value);
  }

  sanitizeUrl(href, fallback = this.options.fallbackHref) {
    let value = String(href ?? '').trim();
    if (!value) return fallback;
    if (this.options.blockUnicodeControlChars) value = value.replace(CONTROL_CHARS, '').trim();

    const decoded = decodeUntilStable(value).replace(CONTROL_CHARS, '').trim();
    const compact = decoded.replace(/[\t\n\r\f ]+/g, '').toLowerCase();
    if (!compact || DANGEROUS_SCHEME.test(compact)) return fallback;
    if (compact.startsWith('#')) return this.options.allowFragments ? value : fallback;
    if (compact.startsWith('//')) return this.options.allowProtocolRelative ? value : fallback;
    if (compact.startsWith('/') || compact.startsWith('./') || compact.startsWith('../')) {
      return this.options.allowRelativeUrls ? value : fallback;
    }

    try {
      const url = new URL(value, 'http://rawnode.local');
      if (url.origin === 'http://rawnode.local' && !/^[a-z][a-z0-9+.-]*:/i.test(value)) {
        return this.options.allowRelativeUrls ? value : fallback;
      }
      return this.options.allowedProtocols.includes(url.protocol.toLowerCase()) ? value : fallback;
    } catch { return this.options.allowRelativeUrls ? value : fallback; }
  }

  scriptNonceAttr() {
    const nonce = this.options.cspNonce;
    return nonce && this.options.autoNonceScripts ? ` nonce="${escapeText(nonce)}"` : '';
  }

  styleNonceAttr() {
    const nonce = this.options.cspNonce;
    return nonce && this.options.autoNonceStyles ? ` nonce="${escapeText(nonce)}"` : '';
  }

  identity() { return this._identity; }

  snapshot() {
    return Object.freeze({
      allowedProtocols: [...this.options.allowedProtocols],
      allowRelativeUrls: this.options.allowRelativeUrls,
      allowFragments: this.options.allowFragments,
      allowProtocolRelative: this.options.allowProtocolRelative,
      requireTrustedHtmlForRaw: this.options.requireTrustedHtmlForRaw,
      acceptLegacyTrustedHtml: this.options.acceptLegacyTrustedHtml,
      untrustedRawPolicy: this.options.untrustedRawPolicy,
      rawAttributePolicy: this.options.rawAttributePolicy,
      markdownHtmlPolicy: this.options.markdownHtmlPolicy,
      identity: this.identity(),
    });
  }

  helpers() {
    if (this._helpers) return this._helpers;
    this._helpers = Object.freeze({
      sanitizeUrl: (href, fallback) => this.sanitizeUrl(href, fallback),
      trusted: (html, meta) => this.trusted(html, meta),
      rawTrusted: (html, meta) => this.trusted(html, meta),
      cspNonce: () => this.nonce(),
      nonce: () => this.nonce(),
      scriptNonceAttr: () => this.scriptNonceAttr(),
      styleNonceAttr: () => this.styleNonceAttr(),
    });
    return this._helpers;
  }
}

export function isTrustedHtml(value) { return isAuthenticTrustedHtml(value); }
export const defaultViewSecurityPolicy = new ViewSecurityPolicy();
export default ViewSecurityPolicy;

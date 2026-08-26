'use strict';

// src/view/security/ViewSecurityPolicy.js

const DEFAULT_PROTOCOLS = Object.freeze(['http:', 'https:', 'mailto:', 'tel:']);
const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g;
const DANGEROUS_SCHEME = /^(?:javascript|data|vbscript|file|filesystem|blob):/i;

function decodeUntilStable(input, maxPasses = 3) {
  let value = String(input ?? '');

  for (let i = 0; i < maxPasses; i++) {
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

function normalizeProtocolList(value) {
  if (!value) return DEFAULT_PROTOCOLS.slice();
  const list = Array.isArray(value) ? value : String(value).split(',');
  return list
    .map((entry) => String(entry).trim().toLowerCase())
    .filter(Boolean)
    .map((entry) => entry.endsWith(':') ? entry : `${entry}:`);
}

export class TrustedHtml {
  constructor(html, meta = null) {
    this.__rnSafeHtml = 1;
    this.html = String(html ?? '');
    this.meta = meta && typeof meta === 'object' ? { ...meta } : null;
  }

  toHtml() { return this.html; }
  toHTML() { return this.html; }
  toString() { return this.html; }
  [Symbol.toPrimitive]() { return this.html; }
}

/**
 * Central zero-dependency policy for URLs, trusted HTML and CSP nonces.
 */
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
      cspNonce: options.cspNonce || null,
      autoNonceScripts: options.autoNonceScripts === true,
      autoNonceStyles: options.autoNonceStyles === true,
      markdownHtmlPolicy: options.markdownHtmlPolicy || 'escape',
    };
  }

  clone(overrides = {}) {
    return new ViewSecurityPolicy({ ...this.options, ...overrides });
  }

  nonce(value = undefined) {
    if (value !== undefined) {
      this.options.cspNonce = value == null ? null : String(value);
      return this;
    }
    return this.options.cspNonce || '';
  }

  trusted(html, meta = null) {
    return new TrustedHtml(html, meta);
  }

  isTrustedHtml(value) {
    return !!(value && typeof value === 'object' && (value.__rnSafeHtml === 1 || value.__htmlUnsafe === true));
  }

  raw(value) {
    if (this.options.requireTrustedHtmlForRaw && !this.isTrustedHtml(value)) {
      throw new Error('[rawnode-view] Raw HTML requires a TrustedHtml value in this security policy.');
    }

    if (this.isTrustedHtml(value)) {
      return typeof value.toHtml === 'function' ? value.toHtml() : String(value.html ?? value);
    }

    return String(value ?? '');
  }

  sanitizeUrl(href, fallback = this.options.fallbackHref) {
    let value = String(href ?? '').trim();
    if (!value) return fallback;

    if (this.options.blockUnicodeControlChars) {
      value = value.replace(CONTROL_CHARS, '').trim();
    }

    const decoded = decodeUntilStable(value).replace(CONTROL_CHARS, '').trim();
    const compact = decoded.replace(/[\t\n\r\f ]+/g, '').toLowerCase();

    if (!compact) return fallback;
    if (DANGEROUS_SCHEME.test(compact)) return fallback;

    if (compact.startsWith('#')) {
      return this.options.allowFragments ? value : fallback;
    }

    if (compact.startsWith('//')) {
      return this.options.allowProtocolRelative ? value : fallback;
    }

    if (compact.startsWith('/') || compact.startsWith('./') || compact.startsWith('../')) {
      return this.options.allowRelativeUrls ? value : fallback;
    }

    try {
      const url = new URL(value, 'http://rawnode.local');
      if (url.origin === 'http://rawnode.local' && !/^[a-z][a-z0-9+.-]*:/i.test(value)) {
        return this.options.allowRelativeUrls ? value : fallback;
      }
      return this.options.allowedProtocols.includes(url.protocol.toLowerCase()) ? value : fallback;
    } catch {
      return this.options.allowRelativeUrls ? value : fallback;
    }
  }

  scriptNonceAttr() {
    const nonce = this.options.cspNonce;
    return nonce && this.options.autoNonceScripts ? ` nonce="${String(nonce).replace(/"/g, '&quot;')}"` : '';
  }

  styleNonceAttr() {
    const nonce = this.options.cspNonce;
    return nonce && this.options.autoNonceStyles ? ` nonce="${String(nonce).replace(/"/g, '&quot;')}"` : '';
  }

  helpers() {
    return {
      sanitizeUrl: (href, fallback) => this.sanitizeUrl(href, fallback),
      trusted: (html, meta) => this.trusted(html, meta),
      rawTrusted: (html, meta) => this.trusted(html, meta),
      cspNonce: () => this.nonce(),
      nonce: () => this.nonce(),
      scriptNonceAttr: () => this.scriptNonceAttr(),
      styleNonceAttr: () => this.styleNonceAttr(),
    };
  }
}

export const defaultViewSecurityPolicy = new ViewSecurityPolicy();

export default ViewSecurityPolicy;

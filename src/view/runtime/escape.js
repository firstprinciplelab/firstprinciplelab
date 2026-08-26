'use strict';

// src/view/runtime/escape.js

import { isAuthenticSafeAttributeBag, isAuthenticTrustedHtml } from '../security/TrustedValues.js';

const ESCAPE_MAP = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
});
const MATCH_UNSAFE_REGEX = /[&<>"']/g;

export function escapeHtml(value) {
  if (value == null) return '';
  const stringified = String(value);
  return stringified.replace(MATCH_UNSAFE_REGEX, (character) => ESCAPE_MAP[character]);
}

/**
 * Compatibility escape helper. RawView itself passes a policy-bound escape
 * function; this standalone helper retains old trusted-value hooks for direct
 * compiler/loader consumers.
 */
export function escape(value) {
  if (value == null) return '';
  if (typeof value === 'object') {
    if (isAuthenticTrustedHtml(value) || isAuthenticSafeAttributeBag(value)) return String(value);
    if (value.__rnSafeHtml === 1 || value.__rnAttrBag === 1) return String(value);
    if (typeof value.toHtml === 'function') return String(value.toHtml());
    if (typeof value.toHTML === 'function') return String(value.toHTML());
  }
  return escapeHtml(value);
}

export default escape;

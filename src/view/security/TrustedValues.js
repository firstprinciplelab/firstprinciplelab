'use strict';

const TRUSTED_HTML = new WeakSet();
const SAFE_ATTRIBUTE_BAGS = new WeakSet();

export function brandTrustedHtml(value) {
  if (value && typeof value === 'object') TRUSTED_HTML.add(value);
  return value;
}

export function isAuthenticTrustedHtml(value) {
  return !!(value && typeof value === 'object' && TRUSTED_HTML.has(value));
}

export function brandSafeAttributeBag(value) {
  if (value && typeof value === 'object') SAFE_ATTRIBUTE_BAGS.add(value);
  return value;
}

export function isAuthenticSafeAttributeBag(value) {
  return !!(value && typeof value === 'object' && SAFE_ATTRIBUTE_BAGS.has(value));
}

'use strict';

import { EditorSecurityPolicy } from '../security/EditorSecurityPolicy.js';

const HTML_ENTITY_RE = /[&<>"']/g;
const HTML_ENTITIES = Object.freeze({
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#039;',
});

let defaultPolicy = new EditorSecurityPolicy();

export function setDefaultEditorSecurityPolicy(policy) {
  if (policy && typeof policy.sanitizeUrl === 'function') defaultPolicy = policy;
  return defaultPolicy;
}

export function escapeHtml(value) {
  return String(value ?? '').replace(HTML_ENTITY_RE, (ch) => HTML_ENTITIES[ch]);
}

export function escapeAttr(value) {
  return escapeHtml(value).replace(/`/g, '&#096;');
}

/**
 * Backward-compatible URL sanitizer. A policy may be supplied as the second argument.
 */
export function safeUrl(value, options = {}) {
  const policy = options.policy || defaultPolicy;
  return policy.sanitizeUrl(value, options);
}

export function escapeScriptText(value) {
  return String(value ?? '')
    .replace(/<\/script/gi, '<\\/script')
    .replace(/<!--/g, '<\\!--');
}

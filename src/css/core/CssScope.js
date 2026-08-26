'use strict';

import { findMatchingBrace, splitTopLevel } from './CssScanner.js';

const CONDITIONAL = /^(?:@media|@supports|@container|@layer|@document|@scope)\b/i;
const PASSTHROUGH = /^(?:@font-face|@page|@property|@counter-style|@font-feature-values|@keyframes|-webkit-keyframes)\b/i;
const UNSAFE = /(?:expression\s*\(|behavior\s*:|javascript\s*:)/i;

export function scopeCss(source, scopeSelector, options = {}) {
  const text = String(source ?? '');
  if (Buffer.byteLength(text) > (options.maxSourceBytes || 4 * 1024 * 1024)) throw Object.assign(new RangeError('CSS source exceeds configured byte limit.'), { code: 'CSS_SOURCE_LIMIT' });
  if (options.rejectDangerousUrls && UNSAFE.test(text)) throw Object.assign(new Error('CSS contains a denied executable URL/expression construct.'), { code: 'CSS_DANGEROUS_VALUE' });
  return transform(text, String(scopeSelector || '').trim(), options);
}

function transform(text, scope, options) {
  let output = '', cursor = 0, quote = null, comment = false, paren = 0, bracket = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i], next = text[i + 1];
    if (comment) { if (char === '*' && next === '/') { comment = false; i++; } continue; }
    if (quote) { if (char === '\\') { i++; continue; } if (char === quote) quote = null; continue; }
    if (char === '/' && next === '*') { comment = true; i++; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(') { paren++; continue; } if (char === ')') { paren = Math.max(0, paren - 1); continue; }
    if (char === '[') { bracket++; continue; } if (char === ']') { bracket = Math.max(0, bracket - 1); continue; }
    if (paren || bracket || char !== '{') continue;
    const preludeStart = findPreludeStart(text, i); const rawPrelude = text.slice(preludeStart, i); const prelude = rawPrelude.trim();
    const close = findMatchingBrace(text, i); const body = text.slice(i + 1, close);
    output += text.slice(cursor, preludeStart);
    if (prelude.startsWith('@')) {
      if (CONDITIONAL.test(prelude)) output += `${rawPrelude}{${transform(body, scope, options)}}`;
      else if (PASSTHROUGH.test(prelude)) output += `${rawPrelude}{${body}}`;
      else output += `${rawPrelude}{${body}}`;
    } else {
      output += `${scopeSelectors(rawPrelude, scope, options)}{${body}}`;
    }
    cursor = close + 1; i = close;
  }
  output += text.slice(cursor); return output;
}

function findPreludeStart(text, open) {
  let quote = null, paren = 0, bracket = 0;
  for (let i = open - 1; i >= 0; i--) {
    const char = text[i];
    if (quote) { if (char === quote && text[i - 1] !== '\\') quote = null; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === ')') paren++; else if (char === '(') paren = Math.max(0, paren - 1);
    else if (char === ']') bracket++; else if (char === '[') bracket = Math.max(0, bracket - 1);
    if (!paren && !bracket && (char === '}' || char === ';')) return i + 1;
  }
  return 0;
}

export function scopeSelectors(selectorText, scope, options = {}) {
  if (!scope) return selectorText;
  if (Buffer.byteLength(selectorText) > (options.maxSelectorBytes || 16 * 1024)) throw Object.assign(new RangeError('CSS selector exceeds configured byte limit.'), { code: 'CSS_SELECTOR_LIMIT' });
  return splitTopLevel(selectorText).map((selector) => {
    const trimmed = selector.trim();
    if (!trimmed) return trimmed;
    if (options.rejectUnsafeSelectors && /[\0\r\n]/.test(trimmed)) throw Object.assign(new Error('Unsafe CSS selector rejected.'), { code: 'CSS_SELECTOR_UNSAFE' });
    if (trimmed.includes(':global(')) {
      if (options.allowGlobalEscape === false) throw Object.assign(new Error('CSS :global() escape is disabled.'), { code: 'CSS_GLOBAL_ESCAPE_DENIED' });
      return trimmed.replace(/:global\(([^)]+)\)/g, '$1');
    }
    if (trimmed === ':root' || trimmed === 'html' || trimmed === 'body') return scope;
    if (trimmed.startsWith(scope)) return trimmed;
    if (trimmed.startsWith(':host')) return trimmed.replace(/^:host(?:\(([^)]+)\))?/, (_, inner) => inner ? `${scope}${inner}` : scope);
    return `${scope} ${trimmed}`;
  }).join(', ');
}

export default scopeCss;

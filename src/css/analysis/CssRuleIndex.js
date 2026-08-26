'use strict';

import { findMatchingBrace, splitTopLevel } from '../core/CssScanner.js';

const CONDITIONAL = /^(?:@media|@supports|@container|@layer|@document|@scope|@starting-style)\b/i;
const KEYFRAMES = /^(?:@keyframes|@-webkit-keyframes)\b/i;

export class CssRuleIndex {
  constructor(options = {}) {
    this.maxRules = Math.max(1, Number(options.maxRules || 100_000));
    this.maxDeclarations = Math.max(1, Number(options.maxDeclarations || 1_000_000));
  }

  parse(source, options = {}) {
    const text = String(source ?? '');
    const rules = [];
    const atRules = [];
    const declarations = [];
    let order = 0;
    const walk = (fragment, offset = 0, parents = [], inKeyframes = false) => {
      let cursor = 0, quote = null, comment = false, paren = 0, bracket = 0;
      for (let i = 0; i < fragment.length; i++) {
        const char = fragment[i], next = fragment[i + 1];
        if (comment) { if (char === '*' && next === '/') { comment = false; i++; } continue; }
        if (quote) { if (char === '\\') { i++; continue; } if (char === quote) quote = null; continue; }
        if (char === '/' && next === '*') { comment = true; i++; continue; }
        if (char === '"' || char === "'") { quote = char; continue; }
        if (char === '(') { paren++; continue; } if (char === ')') { paren = Math.max(0, paren - 1); continue; }
        if (char === '[') { bracket++; continue; } if (char === ']') { bracket = Math.max(0, bracket - 1); continue; }
        if (paren || bracket || char !== '{') continue;
        const preludeStart = findPreludeStart(fragment, i);
        const rawPrelude = fragment.slice(preludeStart, i);
        const prelude = rawPrelude.trim();
        const close = findMatchingBrace(fragment, i);
        const body = fragment.slice(i + 1, close);
        if (prelude.startsWith('@')) {
          const at = Object.freeze({ prelude, name: prelude.split(/\s+/, 1)[0].toLowerCase(), start: offset + preludeStart, end: offset + close + 1, parents: Object.freeze([...parents]) });
          atRules.push(at);
          if (CONDITIONAL.test(prelude)) walk(body, offset + i + 1, [...parents, prelude], false);
          else if (KEYFRAMES.test(prelude)) walk(body, offset + i + 1, [...parents, prelude], true);
        } else if (!inKeyframes) {
          if (rules.length >= this.maxRules) throw Object.assign(new RangeError('CSS rule index limit exceeded.'), { code: 'CSS_RULE_INDEX_LIMIT' });
          const selectors = splitTopLevel(prelude);
          const parsedDeclarations = parseDeclarations(body, this.maxDeclarations - declarations.length);
          const record = Object.freeze({ id: `${options.sheetId || 'sheet'}:${order}`, sheetId: options.sheetId || null, order: order++, selectorText: prelude, selectors: Object.freeze(selectors), declarations: Object.freeze(parsedDeclarations), parents: Object.freeze([...parents]), start: offset + preludeStart, end: offset + close + 1 });
          rules.push(record);
          for (const declaration of parsedDeclarations) declarations.push(Object.freeze({ ...declaration, ruleId: record.id, selectorText: record.selectorText, order: record.order }));
        }
        cursor = close + 1; i = close;
      }
      return cursor;
    };
    walk(text, 0, []);
    return Object.freeze({ sourceBytes: byteLength(text), rules: Object.freeze(rules), atRules: Object.freeze(atRules), declarations: Object.freeze(declarations) });
  }
}

export function parseDeclarations(body, remaining = 1_000_000) {
  const text = String(body || '');
  const output = [];
  let start = 0, quote = null, comment = false, paren = 0, bracket = 0;
  const consume = (end) => {
    if (output.length >= remaining) throw Object.assign(new RangeError('CSS declaration index limit exceeded.'), { code: 'CSS_DECLARATION_INDEX_LIMIT' });
    const raw = text.slice(start, end).trim(); start = end + 1;
    if (!raw || raw.startsWith('@')) return;
    const colon = findTopLevelColon(raw); if (colon <= 0) return;
    const property = raw.slice(0, colon).trim(); let value = raw.slice(colon + 1).trim();
    if (!property || !value) return;
    const important = /\s*!important\s*$/i.test(value); if (important) value = value.replace(/\s*!important\s*$/i, '').trim();
    output.push(Object.freeze({ property, value, important }));
  };
  for (let i = 0; i < text.length; i++) {
    const char = text[i], next = text[i + 1];
    if (comment) { if (char === '*' && next === '/') { comment = false; i++; } continue; }
    if (quote) { if (char === '\\') { i++; continue; } if (char === quote) quote = null; continue; }
    if (char === '/' && next === '*') { comment = true; i++; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(') paren++; else if (char === ')') paren = Math.max(0, paren - 1);
    else if (char === '[') bracket++; else if (char === ']') bracket = Math.max(0, bracket - 1);
    else if (char === ';' && !paren && !bracket) consume(i);
  }
  if (start < text.length) consume(text.length);
  return output;
}

function findTopLevelColon(text) { let quote = null, paren = 0, bracket = 0; for (let i = 0; i < text.length; i++) { const char = text[i]; if (quote) { if (char === '\\') i++; else if (char === quote) quote = null; continue; } if (char === '"' || char === "'") { quote = char; continue; } if (char === '(') paren++; else if (char === ')') paren = Math.max(0, paren - 1); else if (char === '[') bracket++; else if (char === ']') bracket = Math.max(0, bracket - 1); else if (char === ':' && !paren && !bracket) return i; } return -1; }
function findPreludeStart(text, open) { let quote = null, paren = 0, bracket = 0; for (let i = open - 1; i >= 0; i--) { const char = text[i]; if (quote) { if (char === quote && text[i - 1] !== '\\') quote = null; continue; } if (char === '"' || char === "'") { quote = char; continue; } if (char === ')') paren++; else if (char === '(') paren = Math.max(0, paren - 1); else if (char === ']') bracket++; else if (char === '[') bracket = Math.max(0, bracket - 1); if (!paren && !bracket && (char === '}' || char === ';')) return i + 1; } return 0; }
function byteLength(value) { return typeof Buffer !== 'undefined' ? Buffer.byteLength(value) : new TextEncoder().encode(value).byteLength; }

export default CssRuleIndex;

'use strict';

/** Lightweight CSS structural scanner. It understands strings, comments, parentheses and brackets so
 * top-level delimiters can be found without regex-based corruption of modern CSS. */
export function scanTopLevel(source, visitor = {}) {
  const text = String(source ?? '');
  let quote = null, comment = false, paren = 0, bracket = 0, start = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i], next = text[i + 1];
    if (comment) { if (char === '*' && next === '/') { comment = false; i++; } continue; }
    if (quote) { if (char === '\\') { i++; continue; } if (char === quote) quote = null; continue; }
    if (char === '/' && next === '*') { comment = true; i++; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(') { paren++; continue; } if (char === ')') { paren = Math.max(0, paren - 1); continue; }
    if (char === '[') { bracket++; continue; } if (char === ']') { bracket = Math.max(0, bracket - 1); continue; }
    if (paren || bracket) continue;
    if (char === '{') {
      const prelude = text.slice(start, i).trim();
      const close = findMatchingBrace(text, i);
      visitor.block?.({ prelude, body: text.slice(i + 1, close), start, open: i, close });
      i = close; start = close + 1;
    } else if (char === ';') {
      visitor.statement?.({ text: text.slice(start, i + 1), start, end: i + 1 });
      start = i + 1;
    }
  }
  const tail = text.slice(start); if (tail) visitor.tail?.({ text: tail, start, end: text.length });
}

export function findMatchingBrace(text, open) {
  let depth = 1, quote = null, comment = false;
  for (let i = open + 1; i < text.length; i++) {
    const char = text[i], next = text[i + 1];
    if (comment) { if (char === '*' && next === '/') { comment = false; i++; } continue; }
    if (quote) { if (char === '\\') { i++; continue; } if (char === quote) quote = null; continue; }
    if (char === '/' && next === '*') { comment = true; i++; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '{') depth++; else if (char === '}' && --depth === 0) return i;
  }
  throw Object.assign(new SyntaxError('Unclosed CSS block.'), { code: 'CSS_UNCLOSED_BLOCK', offset: open });
}

export function splitTopLevel(value, delimiter = ',') {
  const text = String(value ?? ''); const output = []; let start = 0, quote = null, paren = 0, bracket = 0;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (quote) { if (char === '\\') { i++; continue; } if (char === quote) quote = null; continue; }
    if (char === '"' || char === "'") { quote = char; continue; }
    if (char === '(') paren++; else if (char === ')') paren = Math.max(0, paren - 1);
    else if (char === '[') bracket++; else if (char === ']') bracket = Math.max(0, bracket - 1);
    else if (!paren && !bracket && char === delimiter) { output.push(text.slice(start, i).trim()); start = i + 1; }
  }
  output.push(text.slice(start).trim()); return output.filter(Boolean);
}

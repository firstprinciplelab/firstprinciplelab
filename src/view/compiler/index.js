
'use strict';

// src/view/compiler/index.js
import { tokenize, TYPES } from './lexer.js';
const TOK = TYPES; // Compatibility alias used by the legacy compiler.
import { getDirective } from './directives.js';

import { tokenize2 } from './lexer2.js';
import { parseToIR, optimizeIR } from './ir/index.js';
import { genSSRFromIR } from './ir/codegen_ssr.js';
import { genDOMFromIR } from './ir/codegen_dom.js';


export const COMPILER_VERSION = 6;

export const DIRECTIVES_VERSION = 10;


const AWAIT_REGEX = /\bawait\b/;

function _legacyFindDirectiveEnd(src, atIdx) {
  const isWS = (c) => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f';
  const isIdentStart = (ch) => (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_' || ch === '$';
  const isIdent = (ch) => isIdentStart(ch) || (ch >= '0' && ch <= '9');

  let i = atIdx + 1;
  if (i >= src.length || !isIdentStart(src[i])) return null;

  const nameStart = i;
  i++;
  while (i < src.length && isIdent(src[i])) i++;
  const name = src.slice(nameStart, i);

  while (i < src.length && isWS(src[i])) i++;

  if (src[i] !== '(') return { end: i, name, args: null };

  let depth = 1;
  let j = i + 1;
  let quote = 0;

  while (j < src.length) {
    const ch = src[j];

    if (quote) {
      if (ch === '\\') { j += 2; continue; }
      if (ch === quote) quote = 0;
      j++;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; j++; continue; }
    if (ch === '(') { depth++; j++; continue; }

    if (ch === ')') {
      depth--;
      if (depth === 0) {
        const args = src.slice(i + 1, j).trim();
        return { end: j + 1, name, args: args.length ? args : null };
      }
      j++;
      continue;
    }

    j++;
  }

  return null;
}

function _legacyParseChainCall(src, idx) {
  const isWS = (c) => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f';
  const isIdentStart = (ch) => (ch >= 'A' && ch <= 'Z') || (ch >= 'a' && ch <= 'z') || ch === '_' || ch === '$';
  const isIdent = (ch) => isIdentStart(ch) || (ch >= '0' && ch <= '9');

  let i = idx;
  while (i < src.length && isWS(src[i])) i++;

  if (src[i] !== '-' || src[i + 1] !== '>') return null;
  i += 2;

  while (i < src.length && isWS(src[i])) i++;
  if (i >= src.length || !isIdentStart(src[i])) return null;

  const nameStart = i;
  i++;
  while (i < src.length && isIdent(src[i])) i++;
  const method = src.slice(nameStart, i);

  while (i < src.length && isWS(src[i])) i++;

  if (src[i] !== '(') return null;

  let depth = 1;
  let j = i + 1;
  let quote = 0;

  while (j < src.length) {
    const ch = src[j];

    if (quote) {
      if (ch === '\\') { j += 2; continue; }
      if (ch === quote) quote = 0;
      j++;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') { quote = ch; j++; continue; }
    if (ch === '(') { depth++; j++; continue; }

    if (ch === ')') {
      depth--;
      if (depth === 0) {
        const args = src.slice(i + 1, j).trim();
        return { end: j + 1, method, args: args.length ? args : null };
      }
      j++;
      continue;
    }

    j++;
  }

  return null;
}

function rewriteIslandFallbackChains(source) {
  if (!source || source.indexOf('@island') === -1) return source;

  let out = '';
  let i = 0;

  while (i < source.length) {
    const at = source.indexOf('@island', i);
    if (at === -1) {
      out += source.slice(i);
      break;
    }

    out += source.slice(i, at);

    const info = _legacyFindDirectiveEnd(source, at);
    if (!info || info.name !== 'island') {
      out += source[at];
      i = at + 1;
      continue;
    }

    const chain = _legacyParseChainCall(source, info.end);
    if (chain && chain.method === 'fallback') {
      out += source.slice(at, info.end);
      out += `@islandfallback(${chain.args || ''})@endisland`;
      i = chain.end;
      continue;
    }

    out += source.slice(at, info.end);
    i = info.end;
  }

  return out;
}


// ---------------------------------------------------------
// <x-*> component tags (compile-time only)
//   <x-button variant="primary">...</x-button>
//   <x-button variant="primary" />
//   <x-slot name="title">...</x-slot>
// ---------------------------------------------------------
function rewriteXComponentTags(source) {
  if (!source) return source;

  const hasOpen = source.indexOf('<x-') !== -1 || source.indexOf('<x:') !== -1;
  const hasClose = source.indexOf('</x-') !== -1 || source.indexOf('</x:') !== -1;
  if (!hasOpen && !hasClose) return source;

  const isWS = (c) => c === ' ' || c === '\n' || c === '\r' || c === '\t' || c === '\f';

  function readTagEnd(src, lt) {
    let i = lt + 1;
    let quote = 0;

    while (i < src.length) {
      const ch = src[i];

      if (quote) {
        if (ch === '\\') { i += 2; continue; }
        if (ch === quote) quote = 0;
        i++;
        continue;
      }

      if (ch === "'" || ch === '"' || ch === '`') { quote = ch; i++; continue; }
      if (ch === '>') return i;
      i++;
    }

    return -1;
  }

  function parseAttrs(attrText) {
    const attrs = [];
    let i = 0;

    while (i < attrText.length) {
      while (i < attrText.length && isWS(attrText[i])) i++;
      if (i >= attrText.length) break;

      // trailing "/" in "<x-foo ... />"
      if (attrText[i] === '/') break;

      const nameStart = i;
      while (i < attrText.length && !isWS(attrText[i]) && attrText[i] !== '=') i++;
      let name = attrText.slice(nameStart, i).trim();
      if (!name) break;

      while (i < attrText.length && isWS(attrText[i])) i++;

      let hadEquals = false;
      let value = null;

      if (attrText[i] === '=') {
        hadEquals = true;
        i++;
        while (i < attrText.length && isWS(attrText[i])) i++;

        const q = attrText[i];
        if (q === '"' || q === "'") {
          i++;
          const valStart = i;
          while (i < attrText.length) {
            const ch = attrText[i];
            if (ch === '\\') { i += 2; continue; }
            if (ch === q) break;
            i++;
          }
          value = attrText.slice(valStart, i);
          if (attrText[i] === q) i++;
        } else {
          const valStart = i;
          while (i < attrText.length && !isWS(attrText[i]) && attrText[i] !== '/') i++;
          value = attrText.slice(valStart, i);
        }
      }

      attrs.push({ name, value, hadEquals });
    }

    return attrs;
  }

  function attrsToObjectExpr(attrs) {
    const pairs = [];

    for (const a of attrs) {
      let n = a.name;
      if (!n) continue;

      const isBind = n[0] === ':';
      if (isBind) n = n.slice(1);
      if (!n) continue;

      if (!a.hadEquals) {
        pairs.push(`${JSON.stringify(n)}: true`);
        continue;
      }

      if (isBind) {
        const expr = (a.value ?? '').trim();
        pairs.push(`${JSON.stringify(n)}: (${expr || 'undefined'})`);
      } else {
        pairs.push(`${JSON.stringify(n)}: ${JSON.stringify(a.value ?? '')}`);
      }
    }

    return pairs.length ? `{ ${pairs.join(', ')} }` : '{}';
  }

  function parseXTag(raw) {
    let i = 1;
    let closing = false;

    while (i < raw.length && isWS(raw[i])) i++;
    if (raw[i] === '/') { closing = true; i++; }
    while (i < raw.length && isWS(raw[i])) i++;

    if (raw[i] !== 'x') return null;
    const sep = raw[i + 1];
    if (sep !== '-' && sep !== ':') return null;

    const nameStart = i;
    i += 2; // skip "x-" / "x:"

    while (i < raw.length && !isWS(raw[i]) && raw[i] !== '>' && raw[i] !== '/') i++;

    const fullName = raw.slice(nameStart, i); // e.g. "x-button"
    const shortName = fullName.slice(2);      // e.g. "button" / "slot"

    const gt = raw.lastIndexOf('>');
    if (gt === -1) return null;

    let end = gt - 1;
    while (end > i && isWS(raw[end])) end--;

    const selfClosing = !closing && raw[end] === '/';
    const attrsText = raw.slice(i, selfClosing ? end : gt).trim();
    const attrs = attrsText ? parseAttrs(attrsText) : [];

    return { closing, selfClosing, shortName, attrs };
  }

  let out = '';
  let pos = 0;

  while (pos < source.length) {
    const lt = source.indexOf('<', pos);
    if (lt === -1) { out += source.slice(pos); break; }

    out += source.slice(pos, lt);

    // HTML comments pass through
    if (source.startsWith('<!--', lt)) {
      const end = source.indexOf('-->', lt + 4);
      if (end === -1) { out += source.slice(lt); break; }
      out += source.slice(lt, end + 3);
      pos = end + 3;
      continue;
    }

    const gt = readTagEnd(source, lt);
    if (gt === -1) { out += source.slice(lt); break; }

    const rawTag = source.slice(lt, gt + 1);
    const info = parseXTag(rawTag);

    if (!info) {
      out += rawTag;
      pos = gt + 1;
      continue;
    }

    // <x-slot ...> -> @slot(...)/@endslot
    // if (info.shortName === 'slot') {
    //   if (info.closing) {
    //     out += '@endslot()';
    //   } else {
    //     let slotNameExpr = '""';
    //     for (const a of info.attrs) {
    //       const isBind = a.name && a.name[0] === ':';
    //       const key = isBind ? a.name.slice(1) : a.name;
    //       if (key === 'name') {
    //         if (isBind) slotNameExpr = `(${(a.value ?? '').trim() || 'undefined'})`;
    //         else slotNameExpr = JSON.stringify(a.value ?? '');
    //         break;
    //       }
    //     }
    //     out += `@slot(${slotNameExpr})`;
    //     if (info.selfClosing) out += '@endslot()';
    //   }

    //   pos = gt + 1;
    //   continue;
    // }

    // <x-slot ...> OR <x-slot:name> -> @slot(...)/@endslot
if (info.shortName === 'slot' || info.shortName.startsWith('slot:')) {

  if (info.closing) {
    out += '@endslot()';
  } else {

    let slotNameExpr = '""';

    // 🔥 Shorthand support: <x-slot:header>
    if (info.shortName.startsWith('slot:')) {
      const inlineName = info.shortName.slice(5); // remove "slot:"
      slotNameExpr = JSON.stringify(inlineName);
    } else {
      // Standard form: <x-slot name="header">
      for (const a of info.attrs) {
        const isBind = a.name && a.name[0] === ':';
        const key = isBind ? a.name.slice(1) : a.name;

        if (key === 'name') {
          if (isBind) {
            slotNameExpr = `(${(a.value ?? '').trim() || 'undefined'})`;
          } else {
            slotNameExpr = JSON.stringify(a.value ?? '');
          }
          break;
        }
      }
    }

    out += `@slot(${slotNameExpr})`;
    if (info.selfClosing) out += '@endslot()';
  }

  pos = gt + 1;
  continue;
}


    // Regular <x-...> component
    if (info.closing) {
      out += '@endcomponent()';
      pos = gt + 1;
      continue;
    }

    const viewName = `components.${info.shortName}`;
    const propsExpr = attrsToObjectExpr(info.attrs);

    out += `@component(${JSON.stringify(viewName)}, ${propsExpr})`;
    if (info.selfClosing) out += '@endcomponent()';

    pos = gt + 1;
  }

  return out;
}



/**
 * Backward compatible: legacy SSR compile to JS body string.
 */
export function compile(source) {
  return compileWithMeta(source, { compiler: 'legacy', target: 'ssr', hydrate: false }).code;
}

/**
 * New multi-target compiler.
 * opts:
 *  - compiler: "legacy" | "ir"
 *  - target:   "ssr" | "dom"
 *  - hydrate:  boolean (SSR only; only honored in IR mode)
 */
const normalizeViewCompiler = (raw) => {
  const s = String(raw || '').trim().toLowerCase();

  // Preserve existing behavior: unknown => legacy.
  if (!s) return 'legacy';
  if (s === 'legacy') return 'legacy';

  // Accept IR variants used by Rawnode Reactive / isomorphic bridge:
  // "ir", "ir-dom", "ir-ssr", "ir-*"
  if (s.startsWith('ir')) return 'ir';

  return 'legacy';
};

export function compileWithMeta(source, opts = null) {
  const compiler = normalizeViewCompiler(opts?.compiler || 'legacy');
  const target = opts?.target || 'ssr';
  const hydrate = !!opts?.hydrate;


   source = rewriteXComponentTags(source);

  if (compiler === 'ir') {
    return compileIR(source, { target, hydrate });
  }

  // Legacy mode: SSR only (dom target not supported)
  if (target !== 'ssr') {
    return {
      code: '',
      isAsync: false,
      meta: { compiler: 'legacy', target, hydrate: false, note: 'dom target unsupported in legacy mode' }
    };
  }

  // Legacy mode: ignore hydrate to avoid breaking HTML (no HTML context)
  return compileLEGACY_SSR(source);
}



function compileLEGACY_SSR(source) {
  source = rewriteIslandFallbackChains(source);
  const tokens = tokenize(source);

  // Identifier or dotted-path (no calls / ops)
  const SIMPLE_PATH_REGEX = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/;

  const KEYWORDS = new Set([
    'true', 'false', 'null', 'undefined',
    'this', 'new', 'typeof', 'instanceof', 'in', 'of', 'await',
    'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue',
    'try', 'catch', 'finally', 'throw',
    'let', 'const', 'var', 'function', 'class', 'import', 'export', 'default', 'yield', 'async',
  ]);

  const GLOBALS = new Set([
    'Math', 'Date', 'Array', 'Object', 'String', 'Number', 'Boolean', 'JSON', 'RegExp', 'Set', 'Map', 'WeakSet', 'WeakMap',
    'Promise', 'Reflect', 'Proxy', 'Intl', 'BigInt', 'Symbol',
    'Error', 'TypeError', 'RangeError', 'ReferenceError', 'URIError', 'EvalError',
    'isNaN', 'isFinite', 'parseInt', 'parseFloat', 'encodeURIComponent', 'decodeURIComponent',
    'encodeURI', 'decodeURI', 'atob', 'btoa', 'Buffer',
    'process', 'global', 'globalThis', 'window', 'document',
    '__rv_u', '_out', 'data', 'escape', '__rv_fe', '__item',
  ]);

  function replaceArrowOutsideStrings(input) {
    if (typeof input !== 'string' || input.indexOf('->') === -1) return input;

    let out = '';
    let inQuote = null;
    let escaped = false;

    for (let i = 0; i < input.length; i++) {
      const ch = input[i];

      if (escaped) {
        out += ch;
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        out += ch;
        escaped = true;
        continue;
      }

      if (inQuote) {
        if (ch === inQuote) inQuote = null;
        out += ch;
        continue;
      }

      if (ch === '"' || ch === "'" || ch === '`') {
        inQuote = ch;
        out += ch;
        continue;
      }

      if (ch === '-' && input[i + 1] === '>') {
        out += '.';
        i++;
        continue;
      }

      out += ch;
    }

    return out;
  }

  function normalizeExpr(expr) {
    return replaceArrowOutsideStrings(String(expr ?? '').trim());
  }

  function isSimplePathExpr(expr) {
    if (!SIMPLE_PATH_REGEX.test(expr)) return false;

    const first = expr.split('.')[0];
    const bare = first.startsWith('$') ? first.slice(1) : first;

    if (!bare) return false;
    if (bare === 'data') return false;
    if (KEYWORDS.has(bare) || GLOBALS.has(bare)) return false;

    return true;
  }

  function pathToOptionalChainData(expr, locals) {
    const parts = expr.split('.');
    const first = parts[0];

    const isDollar = first.startsWith('$');
    const bare = isDollar ? first.slice(1) : first;
    const isLocal = locals && (locals.has(first) || (bare && locals.has(bare)));

    let out;
    if (isLocal) {
      out = first;
    } else if (first === 'data') {
      out = 'data';
    } else if (isDollar) {
      out = bare === 'store' ? 'data.$store' : `data.${bare}`;
    } else {
      out = `data.${first}`;
    }

    for (let i = 1; i < parts.length; i++) {
      out += `?.${parts[i]}`;
    }
    return out;
  }

  function transformToData(expr, locals) {
    return expr.replace(
      /`(?:\\.|[^`])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[A-Za-z_$][\w$]*/g,
      (match, offset, str) => {
        if (match[0] === "'" || match[0] === '"' || match[0] === '`') return match;

        const isDollar = match[0] === '$';
        const bare = isDollar ? match.slice(1) : match;

        if (!bare) return match;

        if (locals && (locals.has(match) || locals.has(bare))) return match;
        if (bare === 'data' || KEYWORDS.has(bare) || GLOBALS.has(bare)) return match;

        if (offset > 0 && str[offset - 1] === '.') return match;
        if (str[offset + match.length] === ':') return match;

        if (isDollar) {
          if (bare === 'store') return 'data.$store';
          return `data.${bare}`;
        }
        return `data.${match}`;
      }
    );
  }

  function compileExprToData(raw, locals) {
    const expr = normalizeExpr(raw);
    if (!expr) return 'undefined';
    if (isSimplePathExpr(expr)) return pathToOptionalChainData(expr, locals);
    return transformToData(expr, locals);
  }

  function compileStmtToData(raw, locals) {
    const stmt = normalizeExpr(raw);
    if (!stmt) return '';
    return transformToData(stmt, locals);
  }

  function splitTopLevelArgs(input) {
    const s = String(input ?? '');
    const out = [];
    let buf = '';
    let quote = 0; // 0 none, 1 ', 2 ", 3 `
    let esc = false;
    let paren = 0;
    let brace = 0;
    let bracket = 0;

    for (let i = 0; i < s.length; i++) {
      const ch = s[i];

      if (quote) {
        buf += ch;
        if (esc) {
          esc = false;
          continue;
        }
        if (ch === '\\') {
          esc = true;
          continue;
        }
        if ((quote === 1 && ch === "'") || (quote === 2 && ch === '"') || (quote === 3 && ch === '`')) {
          quote = 0;
        }
        continue;
      }

      if (ch === "'") {
        quote = 1;
        buf += ch;
        continue;
      }
      if (ch === '"') {
        quote = 2;
        buf += ch;
        continue;
      }
      if (ch === '`') {
        quote = 3;
        buf += ch;
        continue;
      }

      if (ch === '(') paren++;
      else if (ch === ')' && paren) paren--;
      else if (ch === '{') brace++;
      else if (ch === '}' && brace) brace--;
      else if (ch === '[') bracket++;
      else if (ch === ']' && bracket) bracket--;

      if (ch === ',' && !paren && !brace && !bracket) {
        const part = buf.trim();
        if (part) out.push(part);
        buf = '';
        continue;
      }

      buf += ch;
    }

    const last = buf.trim();
    if (last) out.push(last);
    return out;
  }

  function addLocalNames(targetArr, name) {
    const n = String(name ?? '').trim();
    if (!n) return;
    targetArr.push(n);
    if (n[0] === '$') {
      const bare = n.slice(1);
      if (bare) targetArr.push(bare);
    }
  }

  function parseAsArgs(args) {
    const m = String(args ?? '').match(/^(.+?)\s+as\s+(.+)$/);
    if (!m) return null;
    return { collection: m[1].trim(), item: m[2].trim() };
  }

  function extractForInitLocals(args) {
    const s = String(args ?? '');
    const init = s.split(';', 1)[0] ?? '';
    const out = [];
    const re = /(?:^|,)\s*(?:let|const|var)?\s*([$A-Za-z_][\w$]*)\s*=/g;
    let m;
    while ((m = re.exec(init)) !== null) out.push(m[1]);
    return out;
  }

  function extractForEachClauseLocals(args) {
    const m = String(args ?? '').match(/^\s*(?:let|const|var)?\s*([$A-Za-z_][\w$]*)\s+(?:of|in)\b/);
    return m ? [m[1]] : [];
  }

  function extractMacroParams(args) {
    const parts = splitTopLevelArgs(args);
    if (!parts.length) return [];
    parts.shift(); // macro name
    const out = [];

    for (const p of parts) {
      let s = p.trim();
      if (!s) continue;

      const eq = s.indexOf('=');
      if (eq !== -1) s = s.slice(0, eq).trim();

      if (!s || s[0] === '{' || s[0] === '[') continue;

      if (s.startsWith('...')) s = s.slice(3).trim();
      const m = s.match(/^[$A-Za-z_][\w$]*/);
      if (m) out.push(m[0]);
    }

    return out;
  }

  function createLocalsStack() {
    const counts = new Map();
    const frames = [];

    const add = (name) => {
      const n = String(name ?? '').trim();
      if (!n) return;
      counts.set(n, (counts.get(n) || 0) + 1);
    };

    const remove = (name) => {
      const n = String(name ?? '').trim();
      if (!n) return;
      const c = counts.get(n);
      if (!c) return;
      if (c <= 1) counts.delete(n);
      else counts.set(n, c - 1);
    };

    const push = (kind, names) => {
      const added = [];
      for (const n of names || []) {
        const nm = String(n ?? '').trim();
        if (!nm) continue;
        add(nm);
        added.push(nm);
      }
      frames.push({ kind, added });
    };

    const pop = (kind) => {
      if (!frames.length) return;

      if (!kind) {
        const f = frames.pop();
        for (const n of f.added) remove(n);
        return;
      }

      for (let i = frames.length - 1; i >= 0; i--) {
        if (frames[i].kind !== kind) continue;
        const [f] = frames.splice(i, 1);
        for (const n of f.added) remove(n);
        return;
      }
    };

    return { counts, push, pop };
  }

  let isAsync = false;
  const locals = createLocalsStack();

  let code = "let _out = '';\n";
  code +=
    "const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;\n";
  code +=
    "const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');\n";

  for (const token of tokens) {
    if (token.type === TOK.TEXT) {
      code += `_out += ${JSON.stringify(token.content)};\n`;
      continue;
    }

    if (token.type === TOK.ESCAPED) {
      const expr = compileExprToData(token.content, locals.counts);
      if (AWAIT_REGEX.test(token.content) || AWAIT_REGEX.test(expr)) isAsync = true;
      code += `_out += escape(__rv_u((${expr})));\n`;
      continue;
    }

    if (token.type === TOK.RAW) {
      const expr = compileExprToData(token.content, locals.counts);
      if (AWAIT_REGEX.test(token.content) || AWAIT_REGEX.test(expr)) isAsync = true;
      code += `_out += __rv_raw(__rv_u((${expr})), "html");\n`;
      continue;
    }

    if (token.type === TOK.DIRECTIVE) {
      const name = token.name;
      const rawArgs = token.args;
      const handler = getDirective(name);

      // Unknown directive: keep legacy behavior (emit literal)
      if (!handler) {
        code += handleDirective(name, rawArgs);
        continue;
      }

      let args = rawArgs ?? '';
      let snippetArgs = args;

      let pushAfter = null;
      let pushAfterKind = null;

      if (name === 'foreach') {
        const parsed = parseAsArgs(args);
        if (parsed) {
          const collection = compileExprToData(parsed.collection, locals.counts);
          snippetArgs = `${collection} as ${parsed.item}`;

          const localsToAdd = [];
          addLocalNames(localsToAdd, parsed.item);
          pushAfter = localsToAdd;
          pushAfterKind = 'foreach';
        } else {
          const clauseLocals = extractForEachClauseLocals(args);
          if (clauseLocals.length) {
            const localsToAdd = [];
            for (const n of clauseLocals) addLocalNames(localsToAdd, n);
            locals.push('foreach', localsToAdd);
          }
          snippetArgs = compileStmtToData(args, locals.counts);
        }
      } else if (name === 'for') {
        const decls = extractForInitLocals(args);
        if (decls.length) {
          const localsToAdd = [];
          for (const n of decls) addLocalNames(localsToAdd, n);
          locals.push('for', localsToAdd);
        }
        snippetArgs = compileStmtToData(args, locals.counts);
      } else if (name === 'forelse') {
        locals.push('forelse_outer', ['__rv_fe']);

        const parsed = parseAsArgs(args);
        if (parsed) {
          const collection = compileExprToData(parsed.collection, locals.counts);
          snippetArgs = `${collection} as ${parsed.item}`;

          const localsToAdd = [];
          addLocalNames(localsToAdd, parsed.item);
          pushAfter = localsToAdd;
          pushAfterKind = 'forelse_item';
        } else {
          pushAfter = ['__item'];
          pushAfterKind = 'forelse_item';
          snippetArgs = compileExprToData(args, locals.counts);
        }
      } else if (name === 'macro') {
        const params = extractMacroParams(args);
        if (params.length) {
          const localsToAdd = [];
          for (const p of params) addLocalNames(localsToAdd, p);
          pushAfter = localsToAdd;
          pushAfterKind = 'macro';
        }
        // macro args are a function signature
        snippetArgs = normalizeExpr(args);
      } else if (name === 'do' || name === 'php') {
        snippetArgs = compileStmtToData(args, locals.counts);
      } else {
        snippetArgs = compileExprToData(args, locals.counts);
      }

      const snippet = `${handler(snippetArgs)}\n`;
      if (AWAIT_REGEX.test(snippet)) isAsync = true;
      code += snippet;

      if (pushAfter && pushAfterKind) {
        locals.push(pushAfterKind, pushAfter);
      }

      if (name === 'endforeach') {
        locals.pop('foreach');
      } else if (name === 'endfor') {
        locals.pop('for');
      } else if (name === 'endmacro') {
        locals.pop('macro');
      } else if (name === 'empty' && (!args || !String(args).trim())) {
        locals.pop('forelse_item');
      } else if (name === 'endforelse') {
        locals.pop('forelse_item');
        locals.pop('forelse_outer');
      }

      continue;
    }
  }

  code += 'return _out;';
  return { code, isAsync };
}



function handleDirective(name, args) {
  const handler = getDirective(name);

  // Known directive => compile as usual
  if (handler) {
    return `${handler(args || '')}\n`;
  }

  // Unknown directive => PRESERVE LITERALLY (do NOT corrupt HTML/URLs/emails)
  // Reconstruct the original directive string:
  //   @name
  //   @name(...)
  const raw = `@${name}${(args !== undefined && args !== null) ? `(${args})` : ''}`;

  // Emit it into the output buffer so templates remain intact.
  return `_out += ${JSON.stringify(raw)};\n`;
}




function compileIR(source, { target, hydrate }) {
  // const tokens = tokenize2(source);
  // const ir0 = parseToIR(tokens);
  // const ir = optimizeIR(ir0);
    const tokens = tokenize2(source);
  const ir0 = parseToIR(tokens);
  const ir = optimizeIR(ir0, { target, hydrate });


  if (target === 'dom') {
    const out = genDOMFromIR(ir);
    return {
      code: out.code,
      isAsync: false,
      meta: { compiler: 'ir', target: 'dom', hydrate: true, bindings: out.bindings }
    };
  }

  const out = genSSRFromIR(ir, { hydrate });
  return {
    code: out.code,
    isAsync: out.isAsync,
    meta: { compiler: 'ir', target: 'ssr', hydrate, bindings: out.bindings }
  };
}

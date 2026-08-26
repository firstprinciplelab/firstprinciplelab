
'use strict';

// src/view/compiler/ir/expr.js
//
// Shared expression normalizer + identifier rewriter for both:
//  - SSR codegen (data.*)
//  - DOM codegen (ctx.*)
//
// Goals:
//  - No `with(...)` blocks (V8 optimization friendly)
//  - Laravel-ish sugar: `foo->bar` and `$var`
//  - Locals support (foreach/for/macro params, event locals)
//  - Tiny + fast: no external deps, no AST parser

// Identifier or dotted-path (no calls / operators).
const SIMPLE_PATH_REGEX = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/;

// Match JS string literals (single/double/backtick) OR identifiers.
// Note: We treat template literals (`...`) as atomic to avoid rewriting inside `${...}`.
const TOKEN_REGEX =
  /`(?:\\.|[^`])*`|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[A-Za-z_$][\w$]*/g;

// JS keywords + a few common "pseudo keywords" that should never be prefixed.
const KEYWORDS = new Set([
  'true', 'false', 'null', 'undefined', 'this',
  'new', 'typeof', 'instanceof', 'in', 'of', 'await',
  'return', 'if', 'else', 'for', 'while', 'do', 'switch', 'case', 'break', 'continue',
  'try', 'catch', 'finally', 'throw',
  'let', 'const', 'var', 'function', 'class',
  'import', 'export', 'default',
  'yield', 'async', 'delete', 'void', 'debugger',
  'super', 'extends'
]);

// Common globals to avoid rewriting.
const GLOBALS = new Set([
  'Math', 'Number', 'String', 'Boolean', 'Object', 'Array', 'Date', 'RegExp', 'JSON',
  'Promise', 'Set', 'Map', 'WeakSet', 'WeakMap',
  'BigInt', 'Symbol',
  'console', 'process', 'globalThis',
  'Intl', 'Buffer',
]);

function replaceArrowOutsideStrings(s) {
  // Replace `->` with `.` but only outside of string literals.
  // This is a tiny scanner (no regex backtracking on big strings).
  let out = '';
  let q = null; // quote char: ', ", `
  let esc = false;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];

    if (q) {
      out += ch;
      if (esc) {
        esc = false;
        continue;
      }
      if (ch === '\\') {
        esc = true;
        continue;
      }
      if (ch === q) q = null;
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      q = ch;
      out += ch;
      continue;
    }

    if (ch === '-' && s[i + 1] === '>') {
      out += '.';
      i++;
      continue;
    }

    out += ch;
  }

  return out;
}

function prevNonWs(s, i) {
  for (let k = i - 1; k >= 0; k--) {
    const c = s[k];
    if (c !== ' ' && c !== '\t' && c !== '\n' && c !== '\r') return c;
  }
  return '';
}

function nextNonWs(s, i) {
  for (let k = i; k < s.length; k++) {
    const c = s[k];
    if (c !== ' ' && c !== '\t' && c !== '\n' && c !== '\r') return c;
  }
  return '';
}

function pathToOptionalChain(baseName, rawPath, locals) {
  const parts = rawPath.split('.');
  const first = parts[0];

  // `$store` stays `$store` in templates, but becomes `${baseName}.$store` in codegen.
  if (first[0] === '$') {
    const bare = first.slice(1);
    if (locals && locals.has(first)) {
      // local `$event`, `$el`, `$foo`, etc
      return parts.join('.');
    }
    if (locals && locals.has(bare)) {
      // local `foo` referenced as `$foo`
      parts[0] = bare;
      return parts.join('.');
    }
    parts[0] = bare === 'store' ? `${baseName}.$store` : `${baseName}.${bare}`;
  } else {
    if (locals && locals.has(first)) {
      return parts.join('.');
    }
    parts[0] = `${baseName}.${first}`;
  }

  // Add optional chaining to every subsequent access.
  let out = parts[0];
  for (let i = 1; i < parts.length; i++) out += `?.${parts[i]}`;
  return out;
}

function isSimplePathExpr(baseName, expr, locals, extraReserved) {
  if (!SIMPLE_PATH_REGEX.test(expr)) return false;

  const first = expr.split('.')[0];
  const bare = first[0] === '$' ? first.slice(1) : first;

  if (locals && (locals.has(first) || locals.has(bare))) return true; // allow local paths
  if (KEYWORDS.has(bare) || GLOBALS.has(bare)) return false;
  if (bare === baseName) return false;
  if (extraReserved && extraReserved.has(bare)) return false;

  return true;
}

function transformToBase(baseName, expr, locals, extraReserved) {
  return expr.replace(TOKEN_REGEX, (match, offset) => {
    // Strings: do not rewrite.
    const c0 = match[0];
    if (c0 === '"' || c0 === "'" || c0 === '`') return match;

    const id = match;
    const bare = id[0] === '$' ? id.slice(1) : id;

    // locals
    if (locals && (locals.has(id) || locals.has(bare))) return id[0] === '$' ? bare : id;

    // keywords/globals/reserved
    if (KEYWORDS.has(bare) || GLOBALS.has(bare)) return id;
    if (bare === baseName) return id;
    if (extraReserved && extraReserved.has(bare)) return id;

    // property access: `.foo` should not be rewritten
    const prev = prevNonWs(expr, offset);
    if (prev === '.') return id;

    // Object literal keys occur after `{` or `,`. An identifier followed by
    // `:` in a ternary expression (`condition ? value : fallback`) is a value,
    // not a key, and must still be scoped to the render data object.
    const next = nextNonWs(expr, offset + id.length);
    if (next === ':' && (prev === '{' || prev === ',')) return id;

    // `$store` special-case
    if (id[0] === '$' && bare === 'store') return `${baseName}.$store`;

    // normal identifier
    return `${baseName}.${bare}`;
  });
}

/**
 * Create a reusable expression toolset for a given base name ("data" or "ctx").
 *
 * @param {string} baseName
 * @param {{ extraReserved?: string[] | Set<string> }} [opts]
 */
export function createExprTools(baseName, opts = null) {
  const extraReserved =
    opts?.extraReserved instanceof Set
      ? opts.extraReserved
      : Array.isArray(opts?.extraReserved)
        ? new Set(opts.extraReserved)
        : null;

  function normalizeExpr(expr) {
    let s = String(expr ?? '').trim();
    if (!s) return '';
    return replaceArrowOutsideStrings(s);
  }

  function compileExpr(expr, locals = null) {
    const s = normalizeExpr(expr);
    if (!s) return 'undefined';

    if (isSimplePathExpr(baseName, s, locals, extraReserved)) {
      return pathToOptionalChain(baseName, s, locals);
    }

    return transformToBase(baseName, s, locals, extraReserved);
  }

  function compileStmt(stmt, locals = null) {
    const s = normalizeExpr(stmt);
    if (!s) return '';
    // For statements we avoid optional-chaining fast-path; just rewrite identifiers.
    return transformToBase(baseName, s, locals, extraReserved);
  }

  return { normalizeExpr, compileExpr, compileStmt };
}

// Export SINGLE reusable instances (micro-optimization + consistency).
export const ExprData = createExprTools('data');
export const ExprCtx = createExprTools('ctx');



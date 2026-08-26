
'use strict';

// src/view/compiler/ir/codegen_ssr.js
import { getDirective } from '../directives.js';
import { IROP } from './index.js';
import { CTX } from '../lexer2.js';

import { ExprData } from './expr.js';


const AWAIT_REGEX = /\bawait\b/;

// Identifier or dotted-path (no calls / ops)
const SIMPLE_PATH_REGEX = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/;



/**
 * Expression compilation helpers (shared with DOM codegen).
 *
 * Goals:
 *  - Zero `with(data)` usage (keeps V8 happy)
 *  - Supports Blade-style `->` and `$var` syntax
 *  - Keeps locals intact inside loops / macros
 */
const { normalizeExpr, compileExpr: compileExprToData, compileStmt: compileStmtToData } = ExprData;

// Normalize directive expressions used in @event/@bind/@model attributes.


// Normalize directive expressions used in @event/@bind/@model attributes.
function normalizePathForDirective(raw) {
  let s = String(raw ?? '').trim();
  if (!s) return '';

  // Convert Blade `->` to `.`
  s = normalizeExpr(s);

  // Strip leading $ for ordinary vars (but keep $store)
  if (s.startsWith('$') && !s.startsWith('$store')) s = s.slice(1);

  return s;
}

/**
 * Locals stack:
 * We track names introduced by directives (foreach/for/macro params)
 * so identifier rewriting doesn’t prefix them with `data.`.
 */
function createLocalsStack() {
  return {
    counts: new Map(),
    frames: [],
    push(kind, names) {
      if (!names || !names.length) return;
      this.frames.push({ kind, names });
      for (const n of names) {
        this.counts.set(n, (this.counts.get(n) || 0) + 1);
      }
    },
    pop(kind) {
      for (let i = this.frames.length - 1; i >= 0; i--) {
        const f = this.frames[i];
        if (f.kind !== kind) continue;
        this.frames.splice(i, 1);
        for (const n of f.names) {
          const c = (this.counts.get(n) || 0) - 1;
          if (c <= 0) this.counts.delete(n);
          else this.counts.set(n, c);
        }
        return;
      }
    }
  };
}

function addLocalNames(out, raw) {
  // Supports:
  //  - foo
  //  - $foo
  //  - [a, b]
  //  - { a, b: alias }
  //  - ({ a, b })
  let s = String(raw ?? '').trim();
  if (!s) return;

  // strip surrounding parens
  if (s.startsWith('(') && s.endsWith(')')) s = s.slice(1, -1).trim();

  // array destructuring
  if (s.startsWith('[') && s.endsWith(']')) {
    const inside = s.slice(1, -1);
    for (const part of splitTopLevelArgs(inside)) addLocalNames(out, part);
    return;
  }

  // object destructuring
  if (s.startsWith('{') && s.endsWith('}')) {
    const inside = s.slice(1, -1);
    for (const part of splitTopLevelArgs(inside)) {
      const p = part.trim();
      if (!p) continue;
      // { a: alias }
      const m = p.match(/^([A-Za-z_$][\w$]*)\s*:\s*([A-Za-z_$][\w$]*)$/);
      if (m) {
        out.push(m[2]);
        continue;
      }
      // { a }
      const id = p.match(/^[A-Za-z_$][\w$]*$/);
      if (id) out.push(id[0]);
    }
    return;
  }

  // plain identifier, allow $ prefix
  const m = s.match(/^\$?[A-Za-z_$][\w$]*$/);
  if (m) {
    const name = m[0].startsWith('$') ? m[0].slice(1) : m[0];
    out.push(name);
  }
}

/**
 * Split a comma-separated list, respecting nested (), [], {}, and strings.
 */
function splitTopLevelArgs(s) {
  const out = [];
  let cur = '';
  let depth = 0;
  let q = null;
  let esc = false;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];

    if (q) {
      cur += ch;
      if (esc) {
        esc = false;
      } else if (ch === '\\') {
        esc = true;
      } else if (ch === q) {
        q = null;
      }
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      q = ch;
      cur += ch;
      continue;
    }

    if (ch === '(' || ch === '[' || ch === '{') {
      depth++;
      cur += ch;
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      depth = Math.max(0, depth - 1);
      cur += ch;
      continue;
    }

    if (ch === ',' && depth === 0) {
      out.push(cur.trim());
      cur = '';
      continue;
    }

    cur += ch;
  }

  if (cur.trim()) out.push(cur.trim());
  return out;
}

/**
 * Parse Blade-style "collection as item"
 */
function parseAsArgs(args) {
  const s = String(args ?? '').trim();
  if (!s) return null;

  const m = s.match(/^\s*(.*?)\s+as\s+(.*?)\s*$/i);
  if (!m) return null;

  return { collection: m[1], item: m[2] };
}

function extractForInitLocals(args) {
  // Extract `let/const/var name` declarations from for( init ; ... ; ... )
  const s = String(args ?? '');
  const init = s.split(';', 1)[0] || '';
  const out = [];

  // naive but effective for common cases
  const re = /\b(?:let|const|var)\s+([A-Za-z_$][\w$]*)/g;
  let m;
  while ((m = re.exec(init))) out.push(m[1]);
  return out;
}

function extractForEachClauseLocals(args) {
  // for (x of y) / for (const x of y)
  const s = String(args ?? '');
  const out = [];

  const m = s.match(/^\s*(?:let|const|var)?\s*([\s\S]+?)\s+of\s+[\s\S]+$/);
  if (!m) return out;

  addLocalNames(out, m[1]);
  return out;
}

function extractMacroParams(args) {
  // macro('name', a, b = 1, { x }, [y])
  // We only want parameter names (2nd arg onward).
  const parts = splitTopLevelArgs(String(args ?? '').trim());
  if (parts.length < 2) return [];
  const params = parts.slice(1);
  const out = [];
  for (const p of params) {
    const left = String(p).split('=', 1)[0].trim();
    addLocalNames(out, left);
  }
  return out;
}

export function genSSRFromIR(ir, opts = null) {
  const hydrate = !!opts?.hydrate;
  const bindings = [];
  const locals = createLocalsStack();

  let isAsync = false;

  let code = "let _out = '';\n";
  code +=
    "const __rv_u = (v) => (typeof v === 'function' && (typeof v.set === 'function' || v._isComputed === true)) ? v() : v;\n";
  code +=
    "const __rv_raw = (v, context = 'html') => (data && data.$sys && typeof data.$sys.raw === 'function') ? data.$sys.raw(v, { context }) : (v ?? '');\n";

  for (const op of ir.ops) {
    const type = op[0];

    if (type === IROP.TEXT) {
      const s = op[1];
      code += `_out += ${JSON.stringify(s)};\n`;
      continue;
    }

    if (type === IROP.ESC) {
      const exprRaw = op[1];
      const id = op[2];
      const ctx = op[3];

      const expr = compileExprToData(exprRaw, locals.counts);
      if (AWAIT_REGEX.test(exprRaw) || AWAIT_REGEX.test(expr)) isAsync = true;

      if (hydrate && ctx === CTX.TEXT) {
        bindings.push({ id, kind: 't', mode: 'esc', ctx });
        code += `_out += "<!--rv:t:${id}-->";\n`;
      }

      code += `_out += escape(__rv_u((${expr})));\n`;

      if (hydrate && ctx === CTX.TEXT) {
        code += `_out += "<!--/rv:t:${id}-->";\n`;
      }

      continue;
    }

    if (type === IROP.RAW) {
      const exprRaw = op[1];
      const id = op[2];
      const ctx = op[3];

      const expr = compileExprToData(exprRaw, locals.counts);
      if (AWAIT_REGEX.test(exprRaw) || AWAIT_REGEX.test(expr)) isAsync = true;

      if (hydrate && ctx === CTX.TEXT) {
        bindings.push({ id, kind: 't', mode: 'raw', ctx });
        code += `_out += "<!--rv:h:${id}-->";\n`;
      }

      code += `_out += __rv_raw(__rv_u((${expr})), "html");\n`;

      if (hydrate && ctx === CTX.TEXT) {
        code += `_out += "<!--/rv:h:${id}-->";\n`;
      }

      continue;
    }

    if (type === IROP.ATTR) {
      const pre = op[1];
      const name = op[2];
      const val = op[3];
      const id = op[4];

      // Hydration-only directive attrs
      if (hydrate && typeof val === 'string') {
        if (name.startsWith('@')) {
          const ev = name.slice(1);
          const norm = normalizePathForDirective(val);
          const outVal = SIMPLE_PATH_REGEX.test(norm) ? norm : `__rv_e${id}`;
          code += `_out += ${JSON.stringify(pre + ` r-on:${ev}="${outVal}"`)};\n`;
          continue;
        }

        if (name.startsWith(':')) {
          const attrName = name.slice(1);
          const norm = normalizePathForDirective(val);
          const outVal = SIMPLE_PATH_REGEX.test(norm) ? norm : `__rv_b${id}`;
          code += `_out += ${JSON.stringify(pre + ` r-bind:${attrName}="${outVal}"`)};\n`;
          continue;
        }

        if (name === '@model') {
          const norm = normalizePathForDirective(val);
          const outVal = SIMPLE_PATH_REGEX.test(norm) ? norm : `__rv_m${id}`;
          code += `_out += ${JSON.stringify(pre + ` r-model="${outVal}"`)};\n`;
          continue;
        }
      }

      // Normal attribute output
      if (Array.isArray(val)) {
        // Mixed parts: text + esc/raw expr parts
        code += `_out += ${JSON.stringify(pre + name + '="')};\n`;
        for (const part of val) {
          if (part.t === 'text') {
            code += `_out += ${JSON.stringify(part.v)};\n`;
          } else if (part.t === 'raw') {
            const expr = compileExprToData(part.expr, locals.counts);
            if (AWAIT_REGEX.test(part.expr) || AWAIT_REGEX.test(expr)) isAsync = true;
            code += `_out += __rv_raw(__rv_u((${expr})), "attribute");\n`;
          } else {
            const expr = compileExprToData(part.expr, locals.counts);
            if (AWAIT_REGEX.test(part.expr) || AWAIT_REGEX.test(expr)) isAsync = true;
            code += `_out += escape(__rv_u((${expr})));\n`;
          }
        }
        code += `_out += ${JSON.stringify('"')};\n`;
      } else {
        const rawValue = String(val ?? '');
        if (!rawValue) {
          code += `_out += ${JSON.stringify(pre + name)};\n`;
        } else {
          code += `_out += ${JSON.stringify(pre + name + '="' + rawValue + '"')};\n`;
        }
      }

      continue;
    }

    if (type === IROP.DIR) {
      const name = op[1];
      const rawArgs = op[2];
      const handler = getDirective(name);

      if (!handler) {
        const lit = `@${name}${rawArgs != null ? `(${rawArgs})` : ''}`;
        code += `_out += ${JSON.stringify(lit)};\n`;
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
        snippetArgs = normalizeExpr(args);
      } else if (name === 'do' || name === 'php') {
        snippetArgs = (args && String(args).trim()) ? compileStmtToData(args, locals.counts) : '';
      } else if (name === 'empty' && (!args || !String(args).trim())) {
        // IMPORTANT: `@empty` with no args is the forelse branch marker.
        // It must stay arg-less so the directive handler emits `} } else {`.
        snippetArgs = '';
      } else {
        snippetArgs = (args && String(args).trim()) ? compileExprToData(args, locals.counts) : args;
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

  code += `return _out;`;
  return { code, isAsync, bindings };
}

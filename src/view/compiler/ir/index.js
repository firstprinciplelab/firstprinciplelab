
'use strict';

// src/view/compiler/ir/index.js
import { TYPES2, CTX } from '../lexer2.js';
// import { TYPES2, CTX } from '../lexer2.js';
import { ExprData } from './expr.js';


export const IROP = {
  TEXT: 1,
  RAW: 2,
  ESC: 3,
  DIR: 4,
  ATTR: 5 // NEW
};

/**
 * IR v2:
 *  - ops: array of tuples
 *    - [TEXT, string]
 *    - [RAW, exprString, id, ctx]
 *    - [ESC, exprString, id, ctx]
 *    - [DIR, name, argsString|null]
 *    - [ATTR, preWS, name, partsOrExprOrValue, id]
 *       - partsOrExprOrValue:
 *           - array of parts for mixed attributes (from {{ }} / {!! !!})
 *           - string for @click/@model/:bind values
 */

export function parseToIR(tokens) {
  const ops = [];
  let nextId = 0;

  for (const t of tokens) {
    if (t.type === TYPES2.ATTR) {
      ops.push([IROP.ATTR, t.pre || ' ', t.name || '', t.parts ?? (t.value ?? ''), nextId++]);
      continue;
    }

    if (t.type === TYPES2.TEXT) {
      if (t.content) ops.push([IROP.TEXT, t.content]);
      continue;
    }

    if (t.type === TYPES2.RAW) {
      ops.push([IROP.RAW, t.content || '', nextId++, t.ctx ?? CTX.TEXT]);
      continue;
    }

    if (t.type === TYPES2.ESCAPED) {
      ops.push([IROP.ESC, t.content || '', nextId++, t.ctx ?? CTX.TEXT]);
      continue;
    }

    if (t.type === TYPES2.DIRECTIVE) {
      ops.push([IROP.DIR, t.name, t.args || null]);
      continue;
    }

    // ignore comments
  }

  return { ops };
}


const { normalizeExpr } = ExprData;

// Identifier or dotted-path (no calls / operators).
// Keep in sync with SSR/DOM codegen SIMPLE_PATH_REGEX.
const SIMPLE_PATH_REGEX = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/;

// Normalize directive expressions used in @event/:bind/@model attributes.
// Mirrors compiler/ir/codegen_ssr.js behavior (V8-friendly path).
function normalizePathForDirective(raw) {
  let expr = normalizeExpr(raw);
  if (!expr) return '';
  if (expr.startsWith('$store')) return expr;
  if (expr[0] === '$') expr = expr.slice(1);
  return expr;
}

// For mixed attributes (class="x {{y}}"), normalize parts so:
// - adjacent text parts are merged
// - empty text parts are dropped
// - both {t,v} and {type,value} shapes are supported + preserved
function normalizeAttrParts(parts) {
  const out = [];
  let prevText = null;

  for (const part of parts || []) {
    if (!part) continue;

    const t = part.t ?? part.type;
    if (t === 'text') {
      const v = String(part.v ?? part.value ?? '');
      if (!v) continue;

      if (prevText) {
        prevText.v += v;
        prevText.value = prevText.v;
      } else {
        prevText = { t: 'text', type: 'text', v, value: v };
        out.push(prevText);
      }
      continue;
    }

    prevText = null;

    const expr = String(part.expr ?? '');
    if (t === 'raw') {
      out.push({ t: 'raw', type: 'raw', expr });
    } else {
      // default to escaped
      out.push({ t: 'esc', type: 'esc', expr });
    }
  }

  return out;
}

// SSR-only: pre-render ATTR ops that are compile-time static into literal HTML.
// This is what unlocks “one big _out += "..."” for tag chunks.
function renderSSRStaticAttr(pre, name, val, id, hydrate) {
  const rawValue = String(val ?? '');

  // Hydration-only directive attrs
  if (hydrate && typeof val === 'string') {
    // @model(.mods?) -> r-model(.mods?)
    if (name.startsWith('@model')) {
      const suffix = name.slice('@model'.length); // keep .lazy, .trim, etc
      const norm = normalizePathForDirective(rawValue);
      const outVal = SIMPLE_PATH_REGEX.test(norm) ? norm : `__rv_m${id}`;
      return pre + ` r-model${suffix}="${outVal}"`;
    }

    // @click(.mods?) -> r-on:click(.mods?)
    if (name.startsWith('@')) {
      const ev = name.slice(1);
      const norm = normalizePathForDirective(rawValue);
      const outVal = SIMPLE_PATH_REGEX.test(norm) ? norm : `__rv_e${id}`;
      return pre + ` r-on:${ev}="${outVal}"`;
    }

    // :value -> r-bind:value
    if (name.startsWith(':')) {
      const key = name.slice(1);
      const norm = normalizePathForDirective(rawValue);
      const outVal = SIMPLE_PATH_REGEX.test(norm) ? norm : `__rv_b${id}`;
      return pre + ` r-bind:${key}="${outVal}"`;
    }
  }

  // boolean / valueless attr
  if (val == null || val === '') {
    return pre + name;
  }

  // normal static attribute
  return pre + name + '="' + rawValue + '"';
}

export function optimizeIR(ir, opts = {}) {
  const target = opts?.target || null;
  const hydrate = !!opts?.hydrate;

  const out = [];
  let prevText = null;

  for (const op of ir.ops) {
    const type = op[0];

    // Normalize mixed-attr parts (helps both DOM + SSR codegen).
    if (type === IROP.ATTR && Array.isArray(op[3])) {
      op[3] = normalizeAttrParts(op[3]);
      prevText = null;
      out.push(op);
      continue;
    }

    // SSR-only: fold static ATTR ops into TEXT so big static chunks become
    // a single `_out += "..."` write in SSR codegen.
    if (target === 'ssr' && type === IROP.ATTR && !Array.isArray(op[3])) {
      const pre = op[1] || ' ';
      const name = op[2] || '';
      const val = op[3];
      const id = op[4];

      const rendered = renderSSRStaticAttr(pre, name, val, id, hydrate);
      if (rendered) {
        if (prevText) prevText[1] += rendered;
        else {
          prevText = [IROP.TEXT, rendered];
          out.push(prevText);
        }
      }
      continue;
    }

    // Normal TEXT merge
    if (type === IROP.TEXT) {
      const s = op[1] || '';
      if (!s) continue;

      if (prevText) prevText[1] += s;
      else {
        prevText = [IROP.TEXT, s];
        out.push(prevText);
      }
      continue;
    }

    prevText = null;
    out.push(op);
  }

  ir.ops = out;
  return ir;
}





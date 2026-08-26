
'use strict';

// src/view/compiler/ir/codegen_dom.js

import { IROP } from './index.js';
import { ExprCtx } from './expr.js';

const { normalizeExpr, compileExpr } = ExprCtx;


// identifier or dotted-path (no calls / operators)
const SIMPLE_PATH_REGEX = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*$/;
const SIMPLE_CALL_REGEX = /^([A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*)\s*\(\s*([^)]*)\)\s*;?$/;

const LITERAL_BOOL_NULL_UNDEF = /^(?:true|false|null|undefined)$/;
const LITERAL_NUMBER = /^[+-]?\d+(?:\.\d+)?$/;

function normExpr(expr) {
  return String(expr ?? '').trim().replace(/;$/, '').trim();
}

function parseLiteral(expr) {
  if (!expr) return null;
  if (LITERAL_BOOL_NULL_UNDEF.test(expr)) return expr;
  if (LITERAL_NUMBER.test(expr)) return expr;

  // simple quoted string literal
  const m = expr.match(/^(['"`])([\s\S]*)\1$/);
  if (m) return expr;

  return null;
}

function splitArgsTopLevel(s) {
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

function parseSimplePathOrLiteral(expr) {
  const s = normExpr(expr);
  if (!s) return null;

  const lit = parseLiteral(s);
  if (lit != null) return { kind: 'lit', value: lit };

  if (SIMPLE_PATH_REGEX.test(s)) return { kind: 'path', value: s };

  return null;
}

function parseSimpleCall(expr) {
  const s = normExpr(expr);
  if (!s) return null;

  const m = s.match(SIMPLE_CALL_REGEX);
  if (!m) return null;

  const callee = m[1];
  const rawArgs = m[2] ? m[2].trim() : '';
  const args = rawArgs ? splitArgsTopLevel(rawArgs) : [];
  return { callee, args };
}

function buildPartsExpr(parts, locals = null) {
  let out = '';
  for (const p of parts) {
    if (p.t === 'text') {
      out += JSON.stringify(p.v);
    } else if (p.t === 'raw') {
      const expr = compileExpr(p.expr, locals);
      out += `__rv_raw(ctx, (${expr}), "attribute")`;
    } else {
      // esc
      const expr = compileExpr(p.expr, locals);
      out += `__rv_esc(${expr})`;
    }
    out += ' + ';
  }
  if (out.endsWith(' + ')) out = out.slice(0, -3);
  if (!out) out = '""';
  return out;
}

const EVENT_LOCALS = new Set(['$event', '$el']);

export function genDOMFromIR(ir) {
  const bindings = {
    textExprs: Object.create(null),
    htmlExprs: Object.create(null),
    eventFns: Object.create(null),
    bindFns: Object.create(null),
    modelFns: Object.create(null),
  };

  let out = '';
  out += `"use strict";\n`;
  out += `export const bindings = ${JSON.stringify({})};\n`;
  out += `const __rv_esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));\n`;
  out += `const __rv_raw = (ctx, value, context = "html") => (ctx && ctx.$security && typeof ctx.$security.raw === "function") ? ctx.$security.raw(value, { context }) : (value ?? "");\n`;

  // We'll attach real objects after codegen, but we want stable export shape.
  out += `bindings.textExprs = Object.create(null);\n`;
  out += `bindings.htmlExprs = Object.create(null);\n`;
  out += `bindings.eventFns = Object.create(null);\n`;
  out += `bindings.bindFns = Object.create(null);\n`;
  out += `bindings.modelFns = Object.create(null);\n`;

  for (const op of ir.ops) {
    const type = op[0];

    if (type === IROP.TEXT) continue;

    if (type === IROP.ESC) {
      const exprRaw = op[1];
      const id = op[2];
      const expr = compileExpr(exprRaw);
      out += `bindings.textExprs[${JSON.stringify(id)}] = (ctx) => (${expr});\n`;
      continue;
    }

    if (type === IROP.RAW) {
      const exprRaw = op[1];
      const id = op[2];
      const expr = compileExpr(exprRaw);
      out += `bindings.htmlExprs[${JSON.stringify(id)}] = (ctx) => __rv_raw(ctx, (${expr}), "html");\n`;
      continue;
    }

    if (type === IROP.ATTR) {
      const name = op[2];
      const val = op[3];
      const id = op[4];

      // @click="..." => r-on:click="..."
      if (name.startsWith('@') && typeof val === 'string') {
        const rawNorm = normalizeExpr(val);
        if (!SIMPLE_PATH_REGEX.test(rawNorm)) {
          const expr = compileExpr(rawNorm, EVENT_LOCALS);
          out += `bindings.eventFns[${JSON.stringify(`__rv_e${id}`)}] = (ctx, $event, $el) => (${expr});\n`;
        }
        continue;
      }

      // :title="..." => r-bind:title="..."
      if (name.startsWith(':') && typeof val === 'string') {
        const rawNorm = normalizeExpr(val);
        if (!SIMPLE_PATH_REGEX.test(rawNorm)) {
          const expr = compileExpr(rawNorm);
          out += `bindings.bindFns[${JSON.stringify(`__rv_b${id}`)}] = (ctx) => (${expr});\n`;
        }
        continue;
      }

      // @model="..." or @model.lazy="..."
      if (name === '@model' && typeof val === 'string') {
        const rawNorm = normalizeExpr(val);
        if (!SIMPLE_PATH_REGEX.test(rawNorm)) {
          const expr = compileExpr(rawNorm);
          out += `bindings.modelFns[${JSON.stringify(`__rv_m${id}`)}] = (ctx) => (${expr});\n`;
        }
        continue;
      }

      // Mixed attribute parts
      if (Array.isArray(val)) {
        const expr = buildPartsExpr(val);
        out += `bindings.bindFns[${JSON.stringify(`__rv_p${id}`)}] = (ctx) => (${expr});\n`;
        continue;
      }
    }
  }

  // Return ESM module code + bindings shape info (actual object is built at runtime)
  return { code: out, bindings };
}

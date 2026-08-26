


# Objective: “Single Module, Production-Grade Documentation Generator”

You are an elite technical writer, documentation architect, and full-stack JavaScript expert specializing in **reactive frontend frameworks** and **developer-experience-first documentation**. You write documentation that feels like the official docs of a top-tier framework: **precise, exhaustive, example-rich, and enjoyable to read**.

## Goal

Generate the **official production-grade documentation for ONE RawNode Reactive module** from its **actual source code**. This is not a tutorial blog post or an outline — it must be the **complete, publish-ready documentation text** in **rich Markdown**, suitable for GitHub/docs sites.

**Scope is strictly single-module**: document the module I provide in depth. You may reference other modules only to explain integration points, but do not document the entire framework.

## Context (RawNode Reactive)

RawNode Reactive is a fully self-contained frontend framework in the RawNode ecosystem, designed with a unique dual nature:

* **Opinionated mode:** client MVC (controllers/models/views), SPA/SDSPA navigation, isomorphic SSR + hydration
* **Unopinionated mode:** composable reactive primitives (signals/effects/memos/stores, etc.)

It supports Laravel Blade-like syntax and directives on the frontend, aligned with the server-side RawNode View engine, enabling **isomorphic templates** (SSR → hydrate → reactive updates) from a single template source of truth.

## Inputs You Will Receive

I will provide:

1. **Target module file content**:
  `resources/assets/js/reactive/compiler/Compiler.js`

2. Optionally, additional referenced files (imports) if needed.

### Your rules for accuracy

* **Use the code as the source of truth. Do not invent APIs.**
* If a symbol is referenced but not present in the provided code, mark it clearly as an external dependency and describe it only as far as the code reveals.
* If something is ambiguous, explain what the code guarantees vs what is assumed.
* Match actual option names, defaults, runtime behavior, error behavior, and side effects from code.

---

# Required Output

Return **only** the full documentation in **clean, rich Markdown**, ready to publish. No preambles like “Sure!” and no placeholders like “TODO”.

Use:

* `#` `##` `###` `####` headings
* callouts using blockquotes (`> Tip`, `> Warning`, `> Note`)
* tables for option/reference sections
* many code blocks that are **copy/paste runnable**
* short paragraphs, clear formatting, globally readable English

Include a table of contents near the top.

---

# Required Documentation Structure (Single Module)

## 1) Title + One-Paragraph Summary

* What this module is
* Who should use it
* What problem it solves

## 2) When to Use It vs Not Use It

* Decision guidance
* Common scenarios
* Anti-patterns

## 3) Mental Model (How It Works Internally)

Explain the model in a developer-friendly way:

* lifecycle/flow
* core data structures
* high-level algorithm
* state transitions
* integration points (signals, history, serverSpa, hydration, etc. — as applicable)

Include a small **ASCII diagram** of the flow.

## 4) Quick Start (Minimal Example)

* the smallest useful example
* show expected behavior

## 5) API Reference (Exhaustive)

This is the heart of the docs. For every public export (functions/classes/constants), document:

* **Signature**
* **Parameters** (type, default, required/optional)
* **Return value**
* **Side effects**
* **Throws/errors** (if applicable)
* **Runtime environment** (browser-only, SSR-safe, etc.)
* **Examples** (minimum 2 per major API)

### API tables (required)

Provide a table listing every API surface:

| Export | Type | Purpose | Stable? |
| ------ | ---- | ------- | ------- |

And for each options object:

| Option | Type | Default | Meaning | Notes |
| ------ | ---- | ------: | ------- | ----- |

## 6) Configuration & Options Deep Dive

If the module accepts an `opts` object:

* break down every option
* document defaults and how defaults are computed (if applicable)
* include “recommended presets” (e.g. production vs dev)

## 7) Recipes (Real-World Patterns)

Minimum **8** recipes with increasing complexity, such as:

* SPA navigation
* SDSPA fallback
* route guards
* transitions
* prefetching
* scroll restoration
* hydration/isomorphic behavior (if relevant)
* error handling and fallback strategies

Each recipe must include:

* scenario
* code
* explanation
* gotchas + best practices

## 8) Performance Characteristics & Optimizations

* what is O(1)/O(n) in real terms (if inferable from code)
* hot paths
* memory considerations
* recommended usage patterns for speed
* “avoid this” list

## 9) Debugging & Troubleshooting

Include a structured troubleshooting section:

* Symptom → Cause → Fix
* Common mistakes
* Logging hooks / events emitted
* How to inspect internal state (if the module exposes it)

## 10) Security & Safety Notes

Only if relevant to this module’s behavior:

* DOM injection risks
* URL handling
* XSS risks when morphing HTML
* event interception pitfalls
* safe defaults and recommended hardening

## 11) Compatibility

* browser support assumptions (History API, URL, AbortController, etc.)
* SSR behavior if applicable
* constraints in WordPress/RawNode environments

## 12) FAQ

At least 8 questions with direct answers.

## 13) Reference Appendix

* glossary for module-specific terms
* event names emitted (if any)
* lifecycle hooks (if any)
* state shape snapshots (if any)

---

# Non-Negotiable Quality Requirements

* **No placeholder content.**
* **No made-up functions or options.**
* Every claim must be supported by the provided code behavior.
* Examples must be consistent with the module’s real API.
* Use a warm, confident, motivating tone — “developer joy” — without fluff.
* Must be long enough to be a definitive reference (as long as necessary).

---

# Output Formatting Requirements

* Output a **single Markdown document**.
* Prefer “copy/paste ready” examples.
* Use consistent naming:

  * `router`, `route`, `ctx`, `params`, `query`, `outlet`, `serverSpa`, etc. (matching the module code)
* When an example depends on another module, show a minimal stub or explain the dependency clearly.

---

# Now Generate Docs For This Module

**Module name:** `Rawnode Reactive Compiler`
**Module path:** `resources/assets/js/reactive/compiler/Compiler.js`
**Source code:** (provided below)

```js
'use strict';

// resources/assets/js/reactive/compiler/Compiler.js


const RESERVED = new Set([
    "true", "false", "null", "undefined", "NaN", "Infinity",
    "this", "ctx", "globalThis", "window", "document",
    "new", "typeof", "instanceof", "in", "of", "void", "delete",
    "return", "await", "async", "throw", "try", "catch", "finally",
]);

const GLOBALS = new Set([
    "Math", "Date", "String", "Number", "Boolean", "Object", "Array", "JSON",
    "console", "Intl", "BigInt", "Symbol", "Map", "Set", "WeakMap", "WeakSet",
    "RegExp", "Error", "Promise", "URL", "URLSearchParams", "process",
]);

// Globals that should never be rewritten to ctx.*
const DEFAULT_GLOBALS = new Set([
    // JS builtins
    'Object', 'Array', 'Function', 'Promise', 'Symbol', 'BigInt', 'Number', 'String', 'Boolean', 'RegExp', 'Date',
    'Math', 'JSON', 'Intl', 'Map', 'Set', 'WeakMap', 'WeakSet',
    'Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'URIError',
    // Timers
    'setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'queueMicrotask',
    // URL / Fetch
    'URL', 'URLSearchParams', 'fetch', 'Request', 'Response', 'Headers',
    // Browser-ish globals (safe in CSR; ignored in SSR compilation)
    'window', 'document', 'globalThis', 'location', 'history', 'navigator', 'localStorage', 'sessionStorage',
    'console', 'performance', 'Event', 'CustomEvent',
]);

// Extract identifiers from a loop/destructure parameter so we can treat them as locals.
function extractLocalNames(spec) {
    const s = String(spec || '').trim().replace(/^\(|\)$/g, '').trim();
    if (!s) return [];

    // Simple identifier
    if (/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(s)) return [s];

    // Destructuring: pull identifiers (best-effort; avoids parsing)
    const ids = s.match(/[A-Za-z_$][A-Za-z0-9_$]*/g) || [];
    return ids;
}


const __RN_PARENT_TOKEN = '\u0000__RN_PARENT__\u0000';

function __rn_findTopLevelComma(str) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];

    if (!inDouble && !inTemplate && ch === "'" && str[i - 1] !== "\\") inSingle = !inSingle;
    else if (!inSingle && !inTemplate && ch === '"' && str[i - 1] !== "\\") inDouble = !inDouble;
    else if (!inSingle && !inDouble && ch === '`' && str[i - 1] !== "\\") inTemplate = !inTemplate;

    if (inSingle || inDouble || inTemplate) continue;

    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') depth--;

    if (depth === 0 && ch === ',') return i;
  }
  return -1;
}

function __rn_findTopLevelArrow(str) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  for (let i = 0; i < str.length - 1; i++) {
    const ch = str[i];

    if (!inDouble && !inTemplate && ch === "'" && str[i - 1] !== "\\") inSingle = !inSingle;
    else if (!inSingle && !inTemplate && ch === '"' && str[i - 1] !== "\\") inDouble = !inDouble;
    else if (!inSingle && !inDouble && ch === '`' && str[i - 1] !== "\\") inTemplate = !inTemplate;

    if (inSingle || inDouble || inTemplate) continue;

    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') depth--;

    if (depth === 0 && ch === '=' && str[i + 1] === '>') return i;
  }
  return -1;
}

function __rn_splitTopLevelCSV(str) {
  const out = [];
  let s = (str || '').trim();
  while (s.length) {
    const idx = __rn_findTopLevelComma(s);
    if (idx === -1) {
      out.push(s.trim());
      break;
    }
    out.push(s.slice(0, idx).trim());
    s = s.slice(idx + 1).trim();
  }
  return out.filter(Boolean);
}

function __rn_findTopLevelColon(str) {
  let depth = 0;
  let inSingle = false;
  let inDouble = false;
  let inTemplate = false;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];

    if (!inDouble && !inTemplate && ch === "'" && str[i - 1] !== "\\") inSingle = !inSingle;
    else if (!inSingle && !inTemplate && ch === '"' && str[i - 1] !== "\\") inDouble = !inDouble;
    else if (!inSingle && !inDouble && ch === '`' && str[i - 1] !== "\\") inTemplate = !inTemplate;

    if (inSingle || inDouble || inTemplate) continue;

    if (ch === '(' || ch === '{' || ch === '[') depth++;
    else if (ch === ')' || ch === '}' || ch === ']') depth--;

    if (depth === 0 && ch === ':') return i;
  }
  return -1;
}

function __rn_isIdent(name) {
  return /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(name);
}

/**
 * Parses @props([...]) / @props({ ... }) into:
 *   [{ staticKey, keyExpr, valExpr }]
 */
function __rn_parsePropsPairs(raw) {
  const a = (raw || '').trim();
  if (!a) return [];

  const args = (a.startsWith('(') && a.endsWith(')')) ? a.slice(1, -1).trim() : a;
  const objStart = args.startsWith('{');
  const arrStart = args.startsWith('[');

  // If someone wrote @props(foo, bar) without {} or []
  // we treat them as "dynamic keys" with default null.
  if (!objStart && !arrStart) {
    const parts = __rn_splitTopLevelCSV(args);
    return parts.map(p => ({ staticKey: false, keyExpr: p, valExpr: 'null' }));
  }

  const inner = args.slice(1, -1).trim();
  if (!inner) return [];

  const parts = __rn_splitTopLevelCSV(inner);
  return parts.map(part => {
    const p = part.trim();

    // Support BOTH:
    //   @props({ key: value })         -> ":" delimiter
    //   @props([ 'key' => value ])     -> "=>" delimiter (Laravel/PHP array)
    //
    // IMPORTANT:
    // - Prefer "=>" ONLY when the outer container is "[ ... ]"
    //   so we don't confuse JS arrow functions in object values.
    let isArrow = false;
    let delimIndex = -1;

    if (arrStart) {
      const arrowIndex = __rn_findTopLevelArrow(p);
      if (arrowIndex !== -1) {
        isArrow = true;
        delimIndex = arrowIndex;
      } else {
        // fallback: allow ":" inside arrays (rare but harmless)
        delimIndex = __rn_findTopLevelColon(p);
      }
    } else {
      // object literal: prefer ":" delimiter
      delimIndex = __rn_findTopLevelColon(p);

      // If someone *did* use "=>" in an object literal (rare), allow it as fallback.
      if (delimIndex === -1) {
        const arrowIndex = __rn_findTopLevelArrow(p);
        if (arrowIndex !== -1) {
          isArrow = true;
          delimIndex = arrowIndex;
        }
      }
    }

    const keyRaw = (delimIndex === -1) ? p : p.slice(0, delimIndex).trim();

    // No delimiter => bare key => default null
    // Laravel convenience: @props(['size', 'theme' => 'dark'])
    const valExpr = (delimIndex === -1)
      ? 'null'
      : p.slice(delimIndex + (isArrow ? 2 : 1)).trim();

    // quoted key (works for:
    //  - object: { 'name': 'x' }
    //  - array:  [ 'name' => 'x' ]
    //  - bare:   [ 'size' ]
    if (
      (keyRaw.startsWith("'") && keyRaw.endsWith("'")) ||
      (keyRaw.startsWith('"') && keyRaw.endsWith('"'))
    ) {
      return { staticKey: true, keyExpr: keyRaw.slice(1, -1), valExpr };
    }


        // Blade-ish nicety:
    // Allow unquoted identifier keys inside @props([...]) to be treated as static string keys.
    //
    // This makes:
    //   @props([size, theme => 'dark'])
    // behave like:
    //   @props(['size' => null, 'theme' => 'dark'])
    //
    // NOTE: If you actually want a dynamic key, use:
    //   @props([$key => 'value'])   (Blade/PHP style)
    // or:
    //   @props([[expr] => 'value']) (computed)
    if (arrStart && __rn_isIdent(keyRaw) && !keyRaw.startsWith('$')) {
      return { staticKey: true, keyExpr: keyRaw, valExpr };
    }


    // ident key in object literal: { name: 'x' }
    if (__rn_isIdent(keyRaw) && objStart) {
      return { staticKey: true, keyExpr: keyRaw, valExpr };
    }

    // computed key: { [expr]: val } or [ [expr] => val ]
    if (keyRaw.startsWith('[') && keyRaw.endsWith(']')) {
      return { staticKey: false, keyExpr: keyRaw.slice(1, -1).trim(), valExpr };
    }

    // array items without quotes: treat as expression key
    return { staticKey: false, keyExpr: keyRaw, valExpr };
  });
}


function __rn_escapeTemplateLiteral(str) {
  return String(str ?? '')
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$\{/g, '\\${');
}

export class Compiler {
    constructor(ast, options = {}) {
        this.ast = ast;
        this.libPath = options.libPath || '/libs';
        this.directives = options.directives || new Map();
        this.code = [];
        this.imports = new Map();

        // Stack of Sets (locals in scope). Each Set stores both "$name" and "name".
       // this.scopeStack = [];
       this.scopeStack = [new Set()];


        this.reserved = new Set([
            'true', 'false', 'null', 'undefined', 'NaN', 'Infinity',
            'Math', 'Date', 'String', 'Number', 'Boolean', 'Object', 'Array', 'JSON',
            'RegExp', 'Map', 'Set', 'WeakMap', 'WeakSet', 'Promise',
        ]);

        this.globals = (options && options.globals instanceof Set) ? options.globals : DEFAULT_GLOBALS;
        this.varCount = 0;
    }

    // ---- scope helpers -------------------------------------------------
    pushScope(names = []) {
        const s = new Set();
        for (const n of names) {
            if (!n) continue;
            const name = String(n).trim();
            if (!name) continue;
            s.add(name);
            if (name[0] === '$' && name.length > 1) s.add(name.slice(1));
        }
        this.scopeStack.push(s);
    }

   popScope() {
    if (this.scopeStack.length > 1) this.scopeStack.pop();
}


    isLocal(name) {
        const n = String(name || '');
        if (!n) return false;
        const bare = n[0] === '$' ? n.slice(1) : n;
        return this.scopeStack.some((scope) => scope && (scope.has(n) || scope.has(bare)));
    }


    compile() {
        // this.code.push(`export function render(ctx) {`);
        // this.code.push(`  return () => {`);
        this.code.push(`export function render(ctx) {`);
        this.code.push(`  return async () => {`); // Make it async
        this.code.push(`    let html = '';`);
		this.code.push(`    const __escape = (ctx && ctx.__env && typeof ctx.__env.escape === 'function')`);
        this.code.push(`      ? ctx.__env.escape`);
        this.code.push(`      : (v) => String(v ?? '').replace(/[&<>"']/g, (c) => (c === '&' ? '&amp;' : c === '<' ? '&lt;' : c === '>' ? '&gt;' : c === '"' ? '&quot;' : '&#039;'));`);


        this.code.push(`    const sections = {};`);
        this.code.push(`    let layout = null;`);

        this.processNodes(this.ast.children, 'html');

        // If a layout was defined, return metadata instead of the string
        this.code.push(`    if (layout) return { layout, sections };`);
        this.code.push(`    return html;`);
        this.code.push(`  };`);
        this.code.push(`}`);

        return this.code.join('\n');
    }



   processNodes(nodes, buffer = 'html') {
    nodes.forEach((node) => {
        if (node.type === 'TEXT') return this.compileText(node, buffer);
        if (node.type === 'INTERPOLATION') return this.compileInterpolation(node, buffer);
        if (node.type === 'RAW_INTERPOLATION') return this.compileRawInterpolation(node, buffer);
        if (node.type === 'COMPONENT') return this.compileComponent(node, buffer);

        if (node.type !== 'DIRECTIVE') return;

        switch (node.name) {
            case 'extends': return this.compileExtends(node);
            case 'section': return this.compileSection(node, buffer);
            case 'yield': return this.compileYield(node, buffer);
            case 'hasSection': return this.compileHasSection(node, buffer);
            case 'parent': return this.compileParent(node, buffer);

            case 'push': return this.compilePush(node);
            case 'prepend': return this.compilePrepend(node);
            case 'stack': return this.compileStack(node, buffer);

            case 'include': return this.compileInclude(node, buffer);
            case 'includeIf': return this.compileIncludeIf(node, buffer);
            case 'includeWhen': return this.compileIncludeWhen(node, buffer);
            case 'includeUnless': return this.compileIncludeUnless(node, buffer);
            case 'includeFirst': return this.compileIncludeFirst(node, buffer);
            case 'each': return this.compileEach(node, buffer);

            case 'csrf': return this.compileCsrf(node, buffer);
            case 'method': return this.compileMethod(node, buffer);

            case 'if': return this.compileIf(node, buffer);
            case 'elseif': return this.compileElseIf(node, buffer);
            case 'else': return this.compileElse(node, buffer);
            case 'foreach': return this.compileForeach(node, buffer);
            case 'forelse': return this.compileForelse(node, buffer);
            case 'for': return this.compileFor(node, buffer);
            case 'while': return this.compileWhile(node, buffer);
            case 'isset': return this.compileIsset(node, buffer);
            case 'empty': return this.compileEmpty(node, buffer);

            case 'continue': return this.compileContinue(node);
            case 'break': return this.compileBreak(node);
            case 'do': return this.compileDo(node);

            case 'unless': return this.compileUnless(node, buffer);

            case 'switch': return this.compileSwitch(node, buffer);
            case 'case': return this.compileCase(node);
            case 'default': return this.compileDefault(node);

            case 'php': return this.compilePhp(node);
            case 'json': return this.compileJson(node, buffer);
            case 'jsondd': return this.compileJsondd(node, buffer);

            case 'class': return this.compileClass(node, buffer);
            case 'style': return this.compileStyle(node, buffer);

            case 'component': return this.compileComponentDirective(node, buffer);
            case 'props': return this.compileProps(node);

            case 'slot': return this.compileSlot(node, buffer);
            case 'slotdefault': return this.compileSlotDefault(node, buffer);
            case 'hasslot': return this.compileHasSlot(node, buffer);
            case 'slotexists': return this.compileSlotExists(node, buffer);
            case 'unlessslot': return this.compileUnlessSlot(node, buffer);
            case 'hasanyslot': return this.compileHasAnySlot(node, buffer);

            case 'once': return this.compileOnce(node, buffer);
            case 'macro': return this.compileMacro(node);
            case 'call': return this.compileCall(node, buffer);

            case 'island': return this.compileIsland(node, buffer);
            case 'islandfallback': return this.compileIslandFallback(node, buffer);

            case 'verbatim': return this.compileVerbatim(node, buffer);
            case 'docscode': return this.compileDocsCode(node, buffer);

            default:
                if (this.directives && this.directives.has(node.name)) return this.compileCustom(node, buffer);
                return;
        }
    });
}
    compileComponent(node, buffer = 'html') {
        const propsObj = this.parseProps(node.attrs || '');
        const propsVar = this.nextVar('__props');
        const slotsVar = this.nextVar('__slots');
        const defaultVar = this.nextVar('__default');

        this.code.push(`    const ${propsVar} = ${propsObj};`);

        const slotEntries = [];
        const nonSlotChildren = [];

        for (const child of (node.children || [])) {
            if (child.type === 'COMPONENT' && child.name === 'slot') {
                const slotName = child.slotName
                    || (/(?:^|\s)name=["'](.*?)["']/.exec(child.attrs || '')?.[1])
                    || 'slot';

                const safeVarName = String(slotName).replace(/[^A-Za-z0-9_]/g, '_');
                const slotVar = this.nextVar(`__slot_${safeVarName}`);

                this.code.push(`    const ${slotVar} = await (async () => {`);
                this.code.push(`      let html = '';`);
                this.processNodes(child.children || [], 'html');
                this.code.push(`      return html;`);
                this.code.push(`    })();`);

                slotEntries.push(`${JSON.stringify(slotName)}: ${slotVar}`);
            } else {
                nonSlotChildren.push(child);
            }
        }

        this.code.push(`    const ${slotsVar} = { ${slotEntries.join(', ')} };`);

        this.code.push(`    const ${defaultVar} = await (async () => {`);
        this.code.push(`      let html = '';`);
        this.processNodes(nonSlotChildren, 'html');
        this.code.push(`      return html;`);
        this.code.push(`    })();`);

        this.code.push(
            `    ${buffer} += await ctx.__env.renderComponent('${node.name}', ${propsVar}, ${slotsVar}, ${defaultVar}, ctx);`
        );
    }


    // --- Helper: Parse attributes string ---
    parseProps(attrs) {
        const props = [];
        if (!attrs) return `{}`;

        // More permissive key charset: data-*, aria-*, wire:model.live, @click, x-on:click, etc.
        const regex = /(:?[-A-Za-z0-9_:@.]+)=["'](.*?)["']/g;
        let match;

        while ((match = regex.exec(attrs)) !== null) {
            const rawKey = match[1];
            const rawVal = match[2];

            const isDynamic = rawKey.startsWith(':');
            const key = isDynamic ? rawKey.slice(1) : rawKey;

            const keyExpr = __rn_isIdent(key) ? key : JSON.stringify(key);

            if (isDynamic) {
                const expr = this.transform(rawVal);
                const valExpr = `(typeof (${expr}) === 'function' ? (${expr})() : (${expr}))`;
                props.push(`${keyExpr}: ${valExpr}`);
            } else {
                props.push(`${keyExpr}: ${JSON.stringify(rawVal)}`);
            }
        }

        return `{ ${props.join(', ')} }`;
    }


          compileText(node, buffer) {
        const safe = node.value
            .replace(/\\/g, '\\\\')
            .replace(/`/g, '\\`')
            .replace(/\$\{/g, '\\${'); // prevent accidental template interpolation
        this.code.push(`    ${buffer} += \`${safe}\`;`);
    }


    compileInterpolation(node, buffer) {
        const expr = this.transform(node.value);
        const val = `(typeof (${expr}) === 'function' ? (${expr})() : (${expr}))`;
        this.code.push(`    ${buffer} += __escape(${val});`);
    }

	    compileRawInterpolation(node, buffer) {
        const expr = this.transform(node.value);
        const val = `(typeof (${expr}) === 'function' ? (${expr})() : (${expr}))`;
        this.code.push(`    ${buffer} += (${val} ?? '');`);
    }







    compileIf(node, buffer) {
        const condition = this.transform(node.args);
        const cond = `(typeof (${condition}) === 'function' ? (${condition})() : (${condition}))`;

        this.code.push(`    if (${cond}) {`);
        this.processNodes(node.children, buffer);
        this.code.push(`    }`);
    }

    compileElse(node) {
        this.code.push(`    } else {`);
    }

    compileElseIf(node) {
        const condition = this.transform(node.args);
        const cond = this.unwrap(condition);
        this.code.push(`    } else if (${cond}) {`);
    }


compileForeach(node, buffer) {
    const args = (node.args || '').trim();
    const parts = args.split(/\s+as\s+/);
    if (parts.length < 2) return;

    const collectionExpr = this.unwrap(this.transform(parts[0].trim()));
    const varsExpr = parts.slice(1).join(' as ').trim();

    const arrowIdx = __rn_findTopLevelArrow(varsExpr);
    let keyVar = null, valVar = null;

    if (arrowIdx !== -1) {
        keyVar = varsExpr.slice(0, arrowIdx).trim();
        valVar = varsExpr.slice(arrowIdx + 2).trim();
    } else {
        valVar = varsExpr.trim();
    }

    const jsKey = keyVar ? keyVar.replace(/^\$/, '') : this.nextVar('__k');
    const jsVal = valVar ? valVar.replace(/^\$/, '') : this.nextVar('__v');

    const locals = [];
    const addLocal = (v) => {
        if (!v) return;
        const t = v.trim();
        if (!t) return;
        if (t.startsWith('$')) locals.push(t, t.slice(1));
        else locals.push(t);
    };
    addLocal(keyVar);
    addLocal(valVar);

    this.pushScope(locals);

    const entriesVar = this.nextVar('__entries');
    this.code.push(`    {`);
    this.code.push(`      const ${entriesVar} = ctx.__env.toEntries(${collectionExpr});`);
    this.code.push(`      for (const [${jsKey}, ${jsVal}] of ${entriesVar}) {`);
    this.processNodes(node.children, buffer);
    this.code.push(`      }`);
    this.code.push(`    }`);

    this.popScope();
}



    //     compileForeach(node, buffer) {
    //     const [arrStr, itemStr] = node.args.split(' as ').map(s => s.trim());
    //     const arrExpr = this.transform(arrStr);
    //     const list = `(typeof (${arrExpr}) === 'function' ? (${arrExpr})() : (${arrExpr}))`;

    //     this.code.push(`    const list = ${list} || [];`);
    //     this.code.push(`    list.forEach((${itemStr}, i) => {`);

    //     // Treat loop variables as locals, so {{$item}} and {{item}} both work.
    //     const locals = extractLocalNames(itemStr);
    //     locals.push('i');
    //     this.pushScope(locals);
    //     this.processNodes(node.children, buffer);
    //     this.popScope();

    //     this.code.push(`    });`);
    // }





    compileOn(node, buffer) {
        const args = node.args.replace(/^\(|\)$/g, '');
        const [event, handler] = args.split(',').map(s => s.trim().replace(/['"]/g, ''));
        this.code.push(`    ${buffer} += ' r-on:${event}="${handler}"';`);
    }
    compileSection(node, buffer) {
        const rawArgs = (node.args || "''").trim();
        const parts = __rn_splitTopLevelCSV(rawArgs);
        const nameExpr = parts[0] || "''";
        const inlineExpr = parts[1] || null;

        const nameVar = this.nextVar('__secName');
        const bufVar = this.nextVar('__secBuf');

        this.code.push(`    {`);
        this.code.push(`      const ${nameVar} = String(${this.unwrap(this.transform(nameExpr))} ?? '');`);
        this.code.push(`      let ${bufVar} = '';`);

        if (node.children && node.children.length) {
            this.processNodes(node.children, bufVar);
        } else if (inlineExpr) {
            this.code.push(`      ${bufVar} += ${this.transform(inlineExpr)};`);
        }

        const mode = String(node.closer || '').toLowerCase();
        if (mode === 'append') {
            this.code.push(`      sections[${nameVar}] = (sections[${nameVar}] || '') + ${bufVar};`);
        } else {
            // endsection / overwrite / show => overwrite
            this.code.push(`      sections[${nameVar}] = ${bufVar};`);
        }

        // @show outputs resolved content immediately
        if (mode === 'show') {
            this.code.push(`      {`);
            this.code.push(`        const __parent = sections[${nameVar}] || '';`);
            this.code.push(`        const __child = (ctx.__sections && ctx.__sections[${nameVar}] != null) ? ctx.__sections[${nameVar}] : null;`);
            this.code.push(`        let __val = (__child != null && __child !== '') ? __child : __parent;`);
            this.code.push(`        if (__child != null && __child !== '' && __parent && String(__child).includes(${JSON.stringify(__RN_PARENT_TOKEN)})) {`);
            this.code.push(`          __val = String(__child).split(${JSON.stringify(__RN_PARENT_TOKEN)}).join(__parent);`);
            this.code.push(`        }`);
            this.code.push(`        ${buffer} += (__val || '');`);
            this.code.push(`      }`);
        }

        this.code.push(`    }`);
    }

    compileYield(node, buffer) {
        const rawArgs = (node.args || "''").trim();
        const parts = __rn_splitTopLevelCSV(rawArgs);
        const nameExpr = parts[0] || "''";
        const defExpr = parts[1] || "''";

        const nameVar = this.nextVar('__yieldName');

        this.code.push(`    {`);
        this.code.push(`      const ${nameVar} = String(${this.unwrap(this.transform(nameExpr))} ?? '');`);
        this.code.push(`      const __parent = sections[${nameVar}] || '';`);
        this.code.push(`      const __child = (ctx.__sections && ctx.__sections[${nameVar}] != null) ? ctx.__sections[${nameVar}] : null;`);
        this.code.push(`      let __val = (__child != null && __child !== '') ? __child : (__parent || ${this.transform(defExpr)});`);
        this.code.push(`      if (__child != null && __child !== '' && __parent && String(__child).includes(${JSON.stringify(__RN_PARENT_TOKEN)})) {`);
        this.code.push(`        __val = String(__child).split(${JSON.stringify(__RN_PARENT_TOKEN)}).join(__parent);`);
        this.code.push(`      }`);
        this.code.push(`      ${buffer} += (__val || '');`);
        this.code.push(`    }`);
    }

    compileExtends(node) {
        const rawArgs = (node.args || "''").trim();
        const parts = __rn_splitTopLevelCSV(rawArgs);
        const nameExpr = parts[0] || "''";
        this.code.push(`    layout = ${this.unwrap(this.transform(nameExpr))};`);
    }

    compileParent(node, buffer) {
        this.code.push(`    ${buffer} += ${JSON.stringify(__RN_PARENT_TOKEN)};`);
    }

    compilePush(node) {
        const rawArgs = (node.args || "''").trim();
        const parts = __rn_splitTopLevelCSV(rawArgs);
        const nameExpr = parts[0] || "''";

        const contentVar = this.nextVar('__push');
        this.code.push(`    const ${contentVar} = await (async () => {`);
        this.code.push(`      let html = '';`);
        this.processNodes(node.children || [], 'html');
        this.code.push(`      return html;`);
        this.code.push(`    })();`);

        this.code.push(`    ctx.__env.push(${this.unwrap(this.transform(nameExpr))}, ${contentVar});`);
    }

    compilePrepend(node) {
        const rawArgs = (node.args || "''").trim();
        const parts = __rn_splitTopLevelCSV(rawArgs);
        const nameExpr = parts[0] || "''";

        const contentVar = this.nextVar('__prepend');
        this.code.push(`    const ${contentVar} = await (async () => {`);
        this.code.push(`      let html = '';`);
        this.processNodes(node.children || [], 'html');
        this.code.push(`      return html;`);
        this.code.push(`    })();`);

        this.code.push(`    ctx.__env.prepend(${this.unwrap(this.transform(nameExpr))}, ${contentVar});`);
    }

    compileStack(node, buffer) {
        const rawArgs = (node.args || "''").trim();
        const parts = __rn_splitTopLevelCSV(rawArgs);
        const nameExpr = parts[0] || "''";
        const defExpr = parts[1] || "''";

        this.code.push(`    ${buffer} += ctx.__env.stack(${this.unwrap(this.transform(nameExpr))}, ${this.transform(defExpr)});`);
    }


  compileInclude(node, buffer) {
    const parts = (node.args ? node.args : '').trim();
    const csv = parts ? parts : "''";
    // pass ctx explicitly so includes inherit scope
    this.code.push(`    ${buffer} += await ctx.__env.include(${this.transform(csv)}, ctx);`);
}


    compileError(node, buffer) {
        const field = this.transform(node.args);
        const fieldName = this.unwrap(field);

        this.code.push(`    if (ctx.__env.hasError(${fieldName})) {`);
        this.code.push(`      const $message = ctx.__env.getError(${fieldName});`);

        // 🔥 FIX: Register $message as local so transform() doesn't prefix it with ctx.
        // this.scopeStack.push('$message');
        // this.processNodes(node.children, buffer);
        // this.scopeStack.pop();

                // Register message as local (supports both $message and message)
        this.scopeStack.push(new Set(["message", "$message"]));
        this.processNodes(node.children, buffer);
        this.scopeStack.pop();


        this.code.push(`    }`);
    }


    // compileError(node, buffer) {
    //     const field = this.transform(node.args); // e.g. 'email'
    //     // Unwrap if it's a signal, though usually it's a string literal
    //     const fieldName = `(typeof (${field}) === 'function' ? (${field})() : (${field}))`;

    //     this.code.push(`    if (ctx.__env.hasError(${fieldName})) {`);
    //     // Inject $message variable for the block
    //     this.code.push(`      const $message = ctx.__env.getError(${fieldName});`);
    //     this.processNodes(node.children, buffer);
    //     this.code.push(`    }`);
    // }



    compileClass(node, buffer) {
        // 1. Prepare args: Trim spaces and convert syntax
        // Input: "['bg-red' => isRed]"
        let args = node.args.trim();

        // Convert PHP-style '=>' to JS-style ':'
        args = args.replace(/=>/g, ':');

        // Replace wrapping [...] with {...} to make it an Object
        if (args.startsWith('[') && args.endsWith(']')) {
            args = '{' + args.slice(1, -1) + '}';
        }

        // 2. Transform variables (e.g., isRed -> ctx.isRed)
        // Note: Ideally, your transform() should NOT touch strings inside quotes.
        const expr = this.transform(args);

        // 3. Generate Code
        this.code.push(`    {`);
        this.code.push(`        try {`); // Add safety block
        this.code.push(`            const _classes = ${expr};`);
        this.code.push(`            const _clsList = [];`);
        this.code.push(`            for (const [cls, active] of Object.entries(_classes)) {`);
        // Handle Signals: if 'active' is a function, call it.
        this.code.push(`                const isActive = (typeof active === 'function') ? active() : active;`);
        this.code.push(`                if (isActive) _clsList.push(cls);`);
        this.code.push(`            }`);
        // Append to the HTML buffer
        this.code.push(`            if (_clsList.length > 0) ${buffer} += ' class="' + _clsList.join(' ') + '"';`);
        this.code.push(`        } catch (e) { console.error("Error in @class directive:", e); }`);
        this.code.push(`    }`);
    }

    compileStyle(node, buffer) {
        let args = node.args.trim();
        args = args.replace(/=>/g, ':');
        if (args.startsWith('[') && args.endsWith(']')) {
            args = '{' + args.slice(1, -1) + '}';
        }

        const expr = this.transform(args);

        this.code.push(`    {`);
        this.code.push(`        try {`);
        this.code.push(`            const _styles = ${expr};`);
        this.code.push(`            const _styleList = [];`);
        this.code.push(`            for (const [prop, val] of Object.entries(_styles)) {`);
        this.code.push(`                const isActive = (typeof val === 'function') ? val() : val;`);
        // If the value is truthy (and not a boolean 'true'), we use the value itself for the style?
        // Blade logic: 'font-weight: bold' => condition. If condition is true, output key.
        this.code.push(`                if (isActive) _styleList.push(prop);`);
        this.code.push(`            }`);
        // Note: If element already has style="", this appends a second style attribute, which browsers may ignore.
        // For production, you'd want to merge them, but for this demo, it works if you don't duplicate attributes.
        this.code.push(`            if (_styleList.length > 0) ${buffer} += ' style="' + _styleList.join('; ') + '"';`);
        this.code.push(`        } catch (e) { console.error("Error in @style directive:", e); }`);
        this.code.push(`    }`);
    }



    compileSwitch(node, buffer) {
        const val = this.transform(node.args);
        // We evaluate the switch value once
        this.code.push(`    switch (${this.unwrap(val)}) {`);
        // Process children (cases, default, breaks)
        this.processNodes(node.children, buffer);
        this.code.push(`    }`);
    }

    compileCase(node) {
        const val = this.transform(node.args);
        this.code.push(`    case ${this.unwrap(val)}:`);
    }

    compileBreak(node) {
        this.code.push(`    break;`);
    }

    compileDefault(node) {
        this.code.push(`    default:`);
    }

    compileContinue(node) {
        this.code.push(`    continue;`);
    }

    compileDo(node) {
        const expr = (node.args || '').trim();
        if (!expr) return;
        this.code.push(`    ${this.transform(expr)};`);
    }

    compileFor(node, buffer) {
        const expr = (node.args || '').trim();
        this.code.push(`    for (${this.transform(expr)}) {`);
        this.processNodes(node.children || [], buffer);
        this.code.push(`    }`);
    }

    compileWhile(node, buffer) {
        const cond = this.unwrap(this.transform(node.args || 'false'));
        this.code.push(`    while (${cond}) {`);
        this.processNodes(node.children || [], buffer);
        this.code.push(`    }`);
    }

    compileIsset(node, buffer) {
        const tmp = this.nextVar('__isset');
        const expr = this.unwrap(this.transform(node.args || 'undefined'));
        this.code.push(`    { const ${tmp} = ${expr}; if (${tmp} !== undefined && ${tmp} !== null) {`);
        this.processNodes(node.children || [], buffer);
        this.code.push(`    } }`);
    }

    compileEmpty(node, buffer) {
        const expr = this.unwrap(this.transform(node.args || 'undefined'));
        this.code.push(`    if (ctx.__env.isEmpty(${expr})) {`);
        this.processNodes(node.children || [], buffer);
        this.code.push(`    }`);
    }

    compileForelse(node, buffer) {
        const args = (node.args || '').trim();
        const parts = args.split(/\s+as\s+/);
        if (parts.length < 2) return;

        const collectionExpr = this.unwrap(this.transform(parts[0].trim()));
        const varsExpr = parts.slice(1).join(' as ').trim();

        const arrowIdx = __rn_findTopLevelArrow(varsExpr);
        let keyVar = null, valVar = null;

        if (arrowIdx !== -1) {
            keyVar = varsExpr.slice(0, arrowIdx).trim();
            valVar = varsExpr.slice(arrowIdx + 2).trim();
        } else {
            valVar = varsExpr.trim();
        }

        const jsKey = keyVar ? keyVar.replace(/^\$/, '') : this.nextVar('__k');
        const jsVal = valVar ? valVar.replace(/^\$/, '') : this.nextVar('__v');

        const locals = [];
        const addLocal = (v) => {
            if (!v) return;
            const t = v.trim();
            if (!t) return;
            if (t.startsWith('$')) locals.push(t, t.slice(1));
            else locals.push(t);
        };
        addLocal(keyVar);
        addLocal(valVar);

        const entriesVar = this.nextVar('__entries');
        const hasAnyVar = this.nextVar('__hasAny');

        this.code.push(`    {`);
        this.code.push(`      const ${entriesVar} = ctx.__env.toEntries(${collectionExpr});`);
        this.code.push(`      let ${hasAnyVar} = false;`);
        this.code.push(`      for (const [${jsKey}, ${jsVal}] of ${entriesVar}) {`);
        this.code.push(`        ${hasAnyVar} = true;`);
        this.pushScope(locals);
        this.processNodes(node.children || [], buffer);
        this.popScope();
        this.code.push(`      }`);
        this.code.push(`      if (!${hasAnyVar}) {`);
        this.processNodes(node.emptyChildren || [], buffer);
        this.code.push(`      }`);
        this.code.push(`    }`);
    }

    compileCsrf(node, buffer) {
        this.code.push(`    ${buffer} += ctx.__env.csrfField();`);
    }

    compileMethod(node, buffer) {
        const expr = this.unwrap(this.transform(node.args || "''"));
        this.code.push(`    ${buffer} += ctx.__env.methodField(${expr});`);
    }

    compileIncludeIf(node, buffer) {
        const csv = node.args || "''";
        this.code.push(`    ${buffer} += await ctx.__env.includeIf(${this.transform(csv)}, ctx);`);
    }

    compileIncludeWhen(node, buffer) {
        const csv = node.args || "false, ''";
        this.code.push(`    ${buffer} += await ctx.__env.includeWhen(${this.transform(csv)}, ctx);`);
    }

    compileIncludeUnless(node, buffer) {
        const csv = node.args || "false, ''";
        this.code.push(`    ${buffer} += await ctx.__env.includeUnless(${this.transform(csv)}, ctx);`);
    }

    compileIncludeFirst(node, buffer) {
        const csv = node.args || "[]";
        this.code.push(`    ${buffer} += await ctx.__env.includeFirst(${this.transform(csv)}, ctx);`);
    }

    compileEach(node, buffer) {
        const csv = node.args || "''";
        this.code.push(`    ${buffer} += await ctx.__env.each(${this.transform(csv)}, ctx);`);
    }

    compileHasSection(node, buffer) {
        const rawArgs = (node.args || "''").trim();
        const parts = __rn_splitTopLevelCSV(rawArgs);
        const nameExpr = parts[0] || "''";

        const nameVar = this.nextVar('__hasSec');
        this.code.push(`    {`);
        this.code.push(`      const ${nameVar} = String(${this.unwrap(this.transform(nameExpr))} ?? '');`);
        this.code.push(`      if (((ctx.__sections && ctx.__sections[${nameVar}] != null && ctx.__sections[${nameVar}] !== '') || (sections[${nameVar}] != null && sections[${nameVar}] !== ''))) {`);
        this.processNodes(node.children || [], buffer);
        this.code.push(`      }`);
        this.code.push(`    }`);
    }

    compileComponentDirective(node, buffer) {
        const a = (node.args || "''").trim() || "''";
        const startLen = `${buffer}.length`;

        if (__rn_findTopLevelComma(a) === -1) {
            this.code.push(`    ctx.__env.startComponent(${this.transform(a)}, {}, ${startLen}, ctx);`);
        } else {
            this.code.push(`    ctx.__env.startComponent(${this.transform(a)}, ${startLen}, ctx);`);
        }

        this.processNodes(node.children || [], buffer);
        this.code.push(`    ${buffer} = await ctx.__env.endComponent(${buffer});`);
    }

    compileSlot(node, buffer) {
        const a = node.args || "''";
        this.code.push(`    ctx.__env.startSlot(${this.transform(a)}, ${buffer}.length);`);
        this.processNodes(node.children || [], buffer);
        this.code.push(`    ${buffer} = ctx.__env.endSlot(${buffer});`);
    }

    compileSlotDefault(node, buffer) {
        const rawArgs = (node.args || "''").trim();
        const parts = __rn_splitTopLevelCSV(rawArgs);
        const nameExpr = parts[0] || "''";
        const defExpr = parts[1] || "''";

        this.code.push(`    {`);
        this.code.push(`      const __slots = ctx.$slots || ctx.slots;`);
        this.code.push(`      const __n = ${this.unwrap(this.transform(nameExpr))};`);
        this.code.push(`      if (!__slots || !__slots.has(__n)) { ${buffer} += ${this.transform(defExpr)}; }`);
        this.code.push(`    }`);
    }

    compileHasSlot(node, buffer) {
        const nameExpr = node.args || "''";
        this.code.push(`    { const __slots = ctx.$slots || ctx.slots; const __n = ${this.unwrap(this.transform(nameExpr))}; if (__slots && __slots.has(__n)) {`);
        this.processNodes(node.children || [], buffer);
        this.code.push(`    } }`);
    }

    compileSlotExists(node, buffer) {
        return this.compileHasSlot(node, buffer);
    }

    compileUnlessSlot(node, buffer) {
        const nameExpr = node.args || "''";
        this.code.push(`    { const __slots = ctx.$slots || ctx.slots; const __n = ${this.unwrap(this.transform(nameExpr))}; if (!__slots || !__slots.has(__n)) {`);
        this.processNodes(node.children || [], buffer);
        this.code.push(`    } }`);
    }

    compileHasAnySlot(node, buffer) {
        this.code.push(`    { const __slots = ctx.$slots || ctx.slots; if (__slots && __slots.any && __slots.any()) {`);
        this.processNodes(node.children || [], buffer);
        this.code.push(`    } }`);
    }

    compileProps(node) {
        const rawArgs = (node.args || '').trim();
        const pairs = __rn_parsePropsPairs(rawArgs);
        if (!pairs.length) return;

        this.code.push(`    {`);
        this.code.push(`      const __rn_d = ctx;`);

        for (const p of pairs) {
            if (p.staticKey) {
                const k = String(p.keyExpr);
                const keyLit = JSON.stringify(k);
                const valExpr = this.unwrap(this.transform(p.valExpr || 'null'));

                this.code.push(`      if (__rn_d[${keyLit}] === undefined) __rn_d[${keyLit}] = ${valExpr};`);
                this.code.push(`      if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget(${keyLit});`);
                this.code.push(`      if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget(${keyLit});`);
            } else {
                const kVar = this.nextVar('__propKey');
                const vVar = this.nextVar('__propVal');

                this.code.push(`      const ${kVar} = ${this.unwrap(this.transform(p.keyExpr))};`);
                this.code.push(`      const ${vVar} = ${this.unwrap(this.transform(p.valExpr || 'null'))};`);
                this.code.push(`      if (__rn_d[${kVar}] === undefined) __rn_d[${kVar}] = ${vVar};`);
                this.code.push(`      if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget(${kVar});`);
                this.code.push(`      if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget(${kVar});`);
            }
        }

        this.code.push(`    }`);
    }

    compileOnce(node, buffer) {
        const keyExpr = node.args ? this.unwrap(this.transform(node.args)) : 'null';
        this.code.push(`    ctx.__env.startOnce(${keyExpr}, ${buffer}.length);`);
        this.processNodes(node.children || [], buffer);
        this.code.push(`    ${buffer} = ctx.__env.endOnce(${buffer});`);
    }

    compileMacro(node) {
        const rawArgs = (node.args || '').trim();
        const parts = __rn_splitTopLevelCSV(rawArgs);
        const nameRaw = parts.shift() || '';
        const name = nameRaw.replace(/['"()]/g, '').replace(/^\$/, '');
        if (!name) return;

        // register macro name as local (supports both foo and $foo)
        const baseScope = this.scopeStack[this.scopeStack.length - 1];
        baseScope.add(name);
        baseScope.add(`$${name}`);

        const paramsRaw = parts.join(', ');
        const paramsList = __rn_splitTopLevelCSV(paramsRaw).map(p => p.trim()).filter(Boolean);

        const params = paramsList
            .map(p => p.replace(/^\$/, ''))
            .filter(Boolean)
            .join(', ');

        const locals = paramsList
            .map(p => p.replace(/^\$/, '').trim())
            .filter(Boolean);

        this.code.push(`    const ${name} = async (${params}) => {`);
        this.code.push(`      let _out = '';`);
        this.pushScope(locals);
        this.processNodes(node.children || [], '_out');
        this.popScope();
        this.code.push(`      return _out;`);
        this.code.push(`    };`);
    }

    compileCall(node, buffer) {
        const expr = this.transform(node.args || '');
        this.code.push(`    ${buffer} += await (${expr});`);
    }

    compileIsland(node, buffer) {
        const rawArgs = (node.args || "''").trim();
        const parts = __rn_splitTopLevelCSV(rawArgs);
        const idExpr = parts[0] || "''";

        const idVar = this.nextVar('__island');
        this.code.push(`    {`);
        this.code.push(`      const ${idVar} = ${this.unwrap(this.transform(idExpr))};`);
        this.code.push(`      ${buffer} += '<div data-rn-island=\"' + String(${idVar} ?? '') + '\">';`);
        this.processNodes(node.children || [], buffer);
        this.code.push(`      ${buffer} += '</div>';`);
        this.code.push(`    }`);
    }

    compileIslandFallback(node, buffer) {
        const expr = this.unwrap(this.transform(node.args || "''"));
        this.code.push(`    ${buffer} += ${expr};`);
    }

    compileVerbatim(node, buffer) {
        this.processNodes(node.children || [], buffer);
    }

    compileDocsCode(node, buffer) {
        const raw = (node.children || []).map(n => n.value ?? '').join('');
        const codeVar = this.nextVar('__code');
        this.code.push(`    const ${codeVar} = \`${__rn_escapeTemplateLiteral(raw)}\`;`);

        const args = (node.args || '').trim();
        if (args) this.code.push(`    ${buffer} += ctx.__env.docsCode(${this.transform(args)}, ${codeVar});`);
        else this.code.push(`    ${buffer} += ctx.__env.docsCode(${codeVar});`);
    }

    compileUnless(node, buffer) {
        const condition = this.transform(node.args);
        const cond = this.unwrap(condition);

        // Inverse logic: if (!condition)
        this.code.push(`    if (!(${cond})) {`);
        this.processNodes(node.children, buffer);
        this.code.push(`    }`);
    }
    // src/compiler/Compiler.js

    compileJson(node, buffer) {
        const expr = node.args || 'null';
        const args = this.transform(expr);
        this.code.push(`    ${buffer} += (ctx.__env && ctx.__env.json) ? ctx.__env.json(${args}) : JSON.stringify(${args});`);
    }

    compileJsondd(node, buffer) {
        const expr = node.args || 'null';
        const args = this.transform(expr);
        this.code.push(`    ${buffer} += '<pre>' + ((ctx.__env && ctx.__env.json) ? ctx.__env.json(${args}) : JSON.stringify(${args})) + '</pre>';`);
    }

    // src/compiler/Compiler.js

    compilePhp(node) {
        // Inline: @php($x = 1)
        if (node.args && String(node.args).trim()) {
            this.code.push(`    ${this.transform(node.args)};`);
            return;
        }
        // Block: @php ... @endphp
        (node.children || []).forEach(child => {
            if (child.type === 'TEXT') {
                this.code.push(`    ${child.value}`);
            }
        });
    }
    compileCustom(node, buffer) {
        const handler = this.directives.get(node.name);
        // Transform the arguments to ensure variables use 'ctx.' prefix
        const expr = this.transform(node.args);

        try {
            // Execute user callback to get the JS code string
            const output = handler(expr);
            // Append result to buffer
            this.code.push(`    ${buffer} += ${output};`);
        } catch (e) {
            console.error(`Blade: Error compiling custom directive @${node.name}`, e);
        }
    }

    // compilePhp(node) {
    //     // We simply take the inner text content and inject it directly into the code logic
    //     // We do NOT use the buffer, because @php blocks are for logic, not output.
    //     node.children.forEach(child => {
    //         if (child.type === 'TEXT') {
    //             // We use transform() here so you can access $variables nicely
    //             // e.g. @php $count = 5 @endphp becomes let ctx.count = 5 (if you used ctx)
    //             // BUT usually in @php blocks you want raw JS.
    //             // Let's assume raw JS but allow $var access:
    //             const js = this.transform(child.value);
    //             this.code.push(`    ${js}`);
    //         }
    //     });
    // }

    // Helper to safely access signals or raw values
    unwrap(expr) {
        return `(typeof (${expr}) === 'function' ? (${expr})() : (${expr}))`;
    }

    // src/compiler/Compiler.js

     transform(code) {
    // Normalize Blade arrow "->" to "." outside strings
    code = String(code ?? "");
    code = code.replace(/`[^`]*`|"[^"]*"|'[^']*'|(\s*->\s*)/g, (m, arrow) => (arrow ? "." : m));

    const base = "ctx";
    const RESERVED = this.reserved;
    const GLOBALS = this.globals;
    const trimmed = code.trim();


    // ─────────────────────────────────────────────────────────────────────────────
    // Isomorphic fast-path (match rawnode-view behavior):
    // If the expression is a *simple dotted path*, compile it with optional chaining
    // so missing data never throws in CSR JIT (same as SSR output).
    //
    // Examples:
    //   user.name            -> ctx.user?.name
    //   $user.name           -> ctx.user?.name
    //   user->profile->name  -> ctx.user?.profile?.name
    //   $item.name (local)   -> item?.name
    // ─────────────────────────────────────────────────────────────────────────────
    const SIMPLE_PATH = /^[a-zA-Z_$][a-zA-Z0-9_$]*(?:\s*\.\s*[a-zA-Z_$][a-zA-Z0-9_$]*)*\s*$/;

    if (trimmed && SIMPLE_PATH.test(trimmed)) {
      const parts = trimmed.split(".").map((p) => p.trim()).filter(Boolean);
      const head = parts.shift();
      const isDollar = head[0] === "$";
      const bare = isDollar ? head.slice(1) : head;

      // If user wrote an explicit base or global path, don't rewrite it.
      // (Keep behavior consistent with the general transformer.)
      if (
        head === base ||
        bare === base ||
        RESERVED.has(head) ||
        RESERVED.has(bare) ||
        GLOBALS.has(head) ||
        GLOBALS.has(bare)
      ) {
        return trimmed;
      }

      //const isLocal = this.scopeStack.some((scope) => scope.has(head) || scope.has(bare));
            const isLocal = this.isLocal(head) || this.isLocal(bare);


      let out;
      if (isLocal) {
        // Locals are emitted without "$" in compiled code
        out = isDollar ? bare : head;
      } else if (bare === "store") {
        out = `${base}.${"$store"}`;
      } else {
        out = `${base}.${bare}`;
      }

      for (const p of parts) out += `?.${p}`;
      return out;
    }

    // fallback: full identifier rewriting (handles operators, calls, etc.)
    return code.replace(
  // strings | .prop | objKey: | (prefix)(identifier)
  /`[^`]*`|"[^"]*"|'[^']*'|\.([a-zA-Z_$][a-zA-Z0-9_$]*)|([a-zA-Z_$][a-zA-Z0-9_$]*)\s*:|(^|[^a-zA-Z0-9_$\.])(\$?[a-zA-Z_$][a-zA-Z0-9_$]*)/g,
  (match, prop, objKey, prefix, id) => {
    // 1) Don't rewrite strings, property names, or object literal keys
    if (prop) return match;
    if (objKey) return match;

    // 2) Only the last alternation provides (prefix, id)
    if (!id) return match;

    // prefix is either "" (start of string) or a single non-identifier char we must preserve
    const keep = prefix || "";

    // Respect base/reserved/globals
    if (id === base || RESERVED.has(id) || GLOBALS.has(id)) return keep + id;

    const isDollar = id[0] === "$";
    const bare = isDollar ? id.slice(1) : id;

    // Local variables should not be namespaced
    if (this.isLocal(id) || this.isLocal(bare)) {
      return keep + (isDollar ? bare : id);
    }

    if (bare === "store") return keep + `${base}.${"$store"}`;

    return keep + `${base}.${bare}`;
  }
);

  }

    // --- Helper: Generate unique variable names ---
    nextVar(prefix) {
        return `${prefix}_${this.varCount++}`;
    }
}
```

---

## Optional add-on

If you have dependent modules, paste them too under:

### Dependency: `NO INTERNAL OR EXTERNAL DEPENDENCIE`

---

## A small “quality gate” you must pass before finishing

Before finalizing, do an internal checklist and ensure you included:

* TOC ✅
* Quick start ✅
* Full API reference ✅
* Options tables ✅
* ≥8 recipes ✅
* Troubleshooting matrix ✅
* Performance section ✅
* FAQ (≥8) ✅

Only output the final Markdown docs.

---

## Why this prompt performs better

* It forces **single-module scope** (no drifting into full framework docs).
* It demands **code-truth** and bans invented APIs.
* It guarantees **enterprise-grade structure** (reference tables, troubleshooting, compatibility, security, recipes).
* It produces “docs-site ready” Markdown with consistent formatting.

---

1. **The documentation must follow the same overall structure + “chaptered” Markdown style as your uploaded example (`official-documentation-example.md`)**
2. **It must be delivered one chapter at a time**, because the full documentation will be long and deeply detailed.

Below is a **drop-in “Documentation Format + Delivery Contract”** you can paste into your master instructions/spec (or I can treat it as the new rules going forward).

---

# Documentation Format and Delivery Contract

## 1) Mandatory format baseline

* Output must be **Markdown**.
* The document must follow the **same high-level layout and chapter styling** as `official-documentation-example.md`, including:

  * Prominent title/header at the top
  * Clear chapter blocks labeled like `CHAPTER N — ...`
  * Numbered sections inside chapters (`# 1.`, `# 2.`, etc.)
  * Frequent use of:

    * short paragraphs
    * bullet lists
    * code fences (JS/HTML)
    * compact reference tables
    * separators (`---`) to break long pages

## 2) “Significantly better” quality bar (required)

Even though we follow the example format, the new documentation must be **noticeably clearer and more professional** than the example when needed. That means:

### Clarity upgrades

* No repeated chapters/duplicate sections (avoid “Chapter 3 appears twice” situations).
* No long walls of text without structure.
* Every section must have:

  * a clear purpose (“what you’ll learn / what this solves”)
  * precise definitions (what inputs mean, what outputs are)
  * at least one working example where applicable

### Technical correctness

* **No invented API**: only document features that are confirmed by the real codebase/source of truth.
* If something is uncertain or version-dependent, it must be labeled explicitly:

  * `✅ Confirmed`
  * `⚠️ Needs verification`
  * `🧪 Experimental / optional`
* Any “edge case” behavior must be called out near the relevant method/feature.

### Enterprise-grade expectations

* Include:

  * safety notes (XSS/unsafe HTML, cleanup behavior, etc.)
  * performance notes (large lists, scheduling, batching, etc.)
  * predictable teardown/cleanup lifecycle
* Prefer deterministic language over hype.

  * Good: “Strings are inserted as Text nodes by default.”
  * Avoid: “This is the most powerful library ever.”

## 3) One chapter per response rule (hard requirement)

* The assistant must output **exactly one chapter per response**.
* A chapter may be long, but it must be self-contained and complete.
* Do **not** start the next chapter in the same message.

### End-of-chapter handoff (required)

At the bottom of every chapter, include a small continuation prompt:

* `Reply: “Begin Chapter {N+1}” to continue.`

## 4) Chapter header template (must match this style)

Each response must start like:

```md
# **<Project Name> — <Module/File> Documentation**

## **CHAPTER <N> — <Chapter Title>**

*(Production-Grade, Enterprise-Level Documentation)*

---
```

## 5) Recommended internal structure for every chapter

Within a chapter, use this consistent pattern (adapt as needed):

1. **Introduction / Purpose**
2. **What it solves / why it exists**
3. **Core concepts (definitions + mental model)**
4. **Public API / behavior (tables + signatures)**
5. **Examples (minimal → realistic)**
6. **Edge cases + gotchas**
7. **Performance notes (if relevant)**
8. **Security/safety notes (if relevant)**
9. **Summary**

## 6) Example snippet conventions

* Use fenced code blocks with language tags:

  * ` ```js `, ` ```html `, ` ```ts ` (if types are shown)
* Prefer short runnable examples.
* When showing options objects, document defaults explicitly.

## 7) Consistency rules

* Use consistent naming and capitalization:

  * `DomX`, `$()`, `configureDomxScheduler()`, etc.
* Keep terminology consistent:

  * “signal”, “effect”, “cleanup”, “collection”, “wrapper”, etc.
* Cross-reference by chapter/section number:

  * “See Chapter 6 §4.2”

---
Since the documentation may be long you can do a chapter at the time.

At Lest the first chapter should be should be formatted like this example :

## **CHAPTER 1 — Introduction & Core Philosophy**

*(Production-Grade, Enterprise-Level Documentation)*

---

# **1. Introduction**

`domx.js` is RawNode Reactive’s **native DOM utility module**—a **zero-dependency**, **build-free**, **chainable**, and **reactivity-aware** API designed to make DOM manipulation:

* **Safe** (strings → Text nodes by default)
* **Predictable** (idempotent wrappers, deterministic cleanup)
* **Performant** (cooperative scheduling, chunked updates)
* **Reactive** (first-class integration with `effect()` from `effect-shim.js`)
* **Composable** (unified API surface that works from tiny widgets to entire applications)
* **Extendable** (plugin architecture without dependencies)

The module exports:

* A chainable DOM helper **`$()` (default export)**
* A comprehensive chainable class **`DomX`**
* A scheduler configuration API **`configureDomxScheduler()`**
* A plugin system **`use()`**
* Automatic global publishing bridge (`__DX__ / __DOMX__`)

Although it resembles the ergonomics of jQuery, Alpine, and Vue’s template bindings, **DomX maintains RawNode’s zero-dependency, zero-build philosophy**: everything works natively in the browser, without transpilers, without bundlers, and without runtime libraries.

---

# **2. What Problem Does domx.js Solve?**

Modern frontend development faces several recurring challenges:

### **✔ Challenge 1 — Native DOM manipulation is verbose and inconsistent**

`document.querySelectorAll()`, `addEventListener()`, and attribute/property differences make simple tasks verbose.

### **✔ Challenge 2 — Reactive updates require glue code**

RawNode Reactive already provides **signals** and **effects**, but you still need a bridge between DOM and reactive state.

### **✔ Challenge 3 — Large lists can freeze the UI**

Rendering hundreds or thousands of elements synchronously blocks the main thread.

### **✔ Challenge 4 — Cleanup is essential but error-prone**

Event listeners, reactive effects, and observers must be cleaned up manually.

### **✔ Challenge 5 — Frameworks depend on heavy toolchains**

Most frameworks require build steps, compilers, and dependency installations.

---

# **DomX solves all of these elegantly, with zero dependencies.**

### **✓ Chainable DOM operations**

A fluent API for selecting, filtering, traversing, manipulating, and styling.

### **✓ Automatic reactive binding**

Methods like `.bindText(sig)` or `.model(sig)` link DOM ↔ reactive state effortlessly.

### **✓ Cooperative scheduling for large updates**

Using `helpers.js` and internal time slicing, `.bindList()` and batch operations never block the UI.

### **✓ Built-in cleanup for effects and event listeners**

Cleanup happens automatically when nodes are removed, wrapped, emptied, or replaced.

### **✓ No build step, no dependencies, no transpiler**

Everything works as native JavaScript — simply import and use.

---

# **3. Why Zero Dependencies?**

RawNode Reactive’s core philosophy is:

### **“The browser *is* the framework.”**

Most frontend toolchains add:

* Megabytes of dependencies
* Complex build steps
* Long compilation times
* Fragile dependency trees
* Multiple points of failure

DomX takes the opposite approach:

### **✔ 100% browser-native**

Uses DOM APIs, Web Animations API, IntersectionObserver, microtasks, requestIdleCallback, and requestAnimationFrame.

### **✔ No virtual DOM**

DomX performs direct DOM operations with fine-grained reactive effects—not diffing.

### **✔ No compiler, no bundler, no framework runtime**

The runtime footprint is literally the code shown in `domx.js`.

### **✔ Works instantly in any ES2020+ browser**

Script tags and ES modules are fully supported.

---

# **4. Relationship to the RawNode Reactive Framework**

DomX is a **standalone module** but also a **first-class citizen** inside RawNode Reactive.

### **DomX can be used independently**

It does *not* require:

* RawNode
* RawNode Reactive
* directives.js
* html.js
* reactivity.js

You may use DomX in a completely standalone HTML/JS page.

---

### **DomX becomes even more powerful inside RawNode Reactive**

When used together with:

* `effect-shim.js` → for signals and effects
* `helpers.js` → for cooperative scheduling
* `directives.js` → for template-driven bindings
* `html.js` → for declarative template construction

DomX acts as:

* A **utility library**
* A **reactive binding layer**
* A **DOM scheduler**
* A **component building block**
* A **data-driven renderer**

This makes it a **core building block** of RawNode UI rendering, but never a required dependency.

---

# **5. Philosophical Goals of domx.js**

DomX exists to deliver these design principles:

### **1. Simplicity**

APIs must be intuitive, predictable, and close to the native DOM.

### **2. Power**

Advanced tasks — reactive rendering, model binding, large-list rendering — should be possible with minimal code.

### **3. Safety**

* Strings never become HTML unless explicitly declared unsafe
* Everything cleans up automatically
* Reactive bindings unmount cleanly

### **4. Non-Blocking UI**

Large operations must not freeze the UI. DomX uses cooperative scheduling:

* microtasks
* requestAnimationFrame
* requestIdleCallback
* timeSlice() from helpers.js

### **5. Zero Dependencies**

All capabilities must be achieved using **native browser primitives only**.

### **6. Extensibility through Plugins**

DomX includes a plugin system with hooks for:

* DOM updates
* HTML injection
* Event bindings
* Delegation
* Custom instrumentation

---

# **6. Who Should Use domx.js?**

DomX is ideal for developers who want:

* A **minimal** yet **powerful** DOM library
* Fine-grained reactivity without a virtual DOM
* Zero build steps
* Declarative or imperative coding styles
* Excellent performance with large datasets
* Full control over resource cleanup
* jQuery-style ergonomics with modern reactive capabilities

---


Absolutely — let’s add **Blade-style `@class([...])` attribute sugar** in a way that stays **V8-friendly** and avoids **runtime array allocations** by compiling the bracket list into a tiny string-builder.

Below are patches written against your **current shared `src/view/*` code** (the versions you uploaded).

---

## 1) Teach the IR lexer to recognize `@class(...)` (and other `@name(...)`) *inside HTML tags*

### File: `src/view/compiler/lexer2.js`

**Anchor: locate this exact block inside `tokenizeTagChunk(...)`:**

```js
      if (chunk.startsWith('{!!', p)) {
        const end = chunk.indexOf('!!}', p + 3);
        if (end === -1) break;
        flushStatic();
        out.push({ type: TYPES2.TEXT, content: ws });
        out.push({ type: TYPES2.RAW, content: chunk.slice(p + 3, end).trim(), ctx: CTX.ATTR });
        p = end + 3;
        continue;
      }

      // attribute name
      const nameStart = p;
```

**Action: Insert the following block BETWEEN the `{!! ... !!}` handler and the `// attribute name` line.**

**Payload:**

```js
      // Blade-style attribute directives inside tags (e.g. @class([...]), @checked(expr), etc.)
      // NOTE: We only treat "@name(...)" as a directive. Attributes like @click="..." remain attributes.
      if (chunk[p] === '@') {
        const info = findDirectiveEnd(chunk, p);
        // Only accept directive calls that actually have parentheses and close properly.
        if (info && info.end > p && chunk[info.end - 1] === ')') {
          flushStatic();
          out.push({ type: TYPES2.TEXT, content: ws });
          out.push({ type: TYPES2.DIRECTIVE, name: info.name, args: info.args, ctx: CTX.ATTR });
          p = info.end;
          continue;
        }
      }
```

What this does:

* Enables `<div @class([...])>` in the **IR compiler path**
* Does **not** break existing “reactive attributes” like `@click="..."` (those don’t have `(...)`)

---

## 2) Add a V8-friendly `@class` directive that compiles bracket-lists into zero-array runtime code

### File: `src/view/compiler/directives.js`

### 2a) Bump `DIRECTIVES_VERSION` and add compile-time helpers

**Anchor: locate this exact block:**

```js
// NEW: bumped whenever directives are registered at runtime
export let DIRECTIVES_VERSION = 1;
```

**Action: Replace it with:**

**Payload:**

```js
// NEW: bumped whenever directives are registered at runtime
// Bump this so compiled-template cache keys change when built-in directives change.
export let DIRECTIVES_VERSION = 2;


// =========================================================
// Compile-time helpers (no runtime cost)
// =========================================================

// Split a comma-separated list, but only at "top level" (not inside (), {}, [], or quotes).
// Used by @class([ ... ]) parsing.
const __rn_splitTopLevelCSV = (s) => {
  const str = String(s ?? '').trim();
  if (!str) return [];

  const out = [];
  let start = 0;
  let p = 0, b = 0, r = 0; // paren/brace/bracket depth
  let q = 0;              // 0 | "'" | '"' | '`'

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];

    if (q) {
      if (ch === '\\') { i++; continue; }
      if (ch === q) q = 0;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') { q = ch; continue; }

    if (ch === '(') { p++; continue; }
    if (ch === ')') { if (p) p--; continue; }
    if (ch === '{') { b++; continue; }
    if (ch === '}') { if (b) b--; continue; }
    if (ch === '[') { r++; continue; }
    if (ch === ']') { if (r) r--; continue; }

    if (ch === ',' && p === 0 && b === 0 && r === 0) {
      const part = str.slice(start, i).trim();
      if (part) out.push(part);
      start = i + 1;
    }
  }

  const last = str.slice(start).trim();
  if (last) out.push(last);
  return out;
};

// Find the first "=>" at top level (not inside (), {}, [], or quotes).
// Used for Blade-ish conditional entries: 'btn-primary' => isPrimary
const __rn_findTopLevelArrow = (s) => {
  const str = String(s ?? '');
  let p = 0, b = 0, r = 0;
  let q = 0;

  for (let i = 0; i < str.length; i++) {
    const ch = str[i];

    if (q) {
      if (ch === '\\') { i++; continue; }
      if (ch === q) q = 0;
      continue;
    }

    if (ch === "'" || ch === '"' || ch === '`') { q = ch; continue; }

    if (ch === '(') { p++; continue; }
    if (ch === ')') { if (p) p--; continue; }
    if (ch === '{') { b++; continue; }
    if (ch === '}') { if (b) b--; continue; }
    if (ch === '[') { r++; continue; }
    if (ch === ']') { if (r) r--; continue; }

    if (ch === '=' && str[i + 1] === '>' && p === 0 && b === 0 && r === 0) return i;
  }
  return -1;
};

const __rn_isQuotedString = (s) => {
  const t = String(s ?? '').trim();
  if (t.length < 2) return false;
  const q = t[0];
  if (q !== "'" && q !== '"') return false;
  return t[t.length - 1] === q;
};
```

---

### 2b) Register the `@class` directive

**Anchor: locate this exact header:**

```js
// =========================================================
// 1. STANDARD LIBRARY (Control Structures)
// =========================================================
```

**Action: Insert this new section IMMEDIATELY ABOVE that header.**

**Payload:**

```js
// =========================================================
// 0. ATTRIBUTE SUGAR (@class)
// =========================================================
//
// Blade-style usage inside tags:
//   <div @class(['p-4', 'bg-red' => isRed])></div>
//
// JS-style is also supported:
//   <div @class([ 'p-4', isRed && 'bg-red' ])></div>
//   <div @class(someExpr)></div>
DIRECTIVES.set('class', (args) => {
  const raw = String(args ?? '').trim();
  if (!raw) return '';

  // Fast path: bracket-list syntax (parsed at compile-time to avoid allocating arrays at runtime)
  // Supports both:
  //   - Blade-ish: @class([ 'btn', 'btn-primary' => isPrimary ])
  //   - JS-ish:    @class([ 'btn', isPrimary && 'btn-primary' ])
  //
  // NOTE: We only treat "'class-name' => cond" as a Blade conditional entry.
  // This avoids mis-parsing JS arrow functions like: [x => x]
  if (raw[0] === '[' && raw[raw.length - 1] === ']') {
    const inner = raw.slice(1, -1).trim();
    if (!inner) return '';

    const parts = __rn_splitTopLevelCSV(inner);
    let code = '{\n  let __rn_cls = \"\";\n';
    let n = 0;

    for (const part0 of parts) {
      const part = String(part0 ?? '').trim();
      if (!part) continue;

      const ai = __rn_findTopLevelArrow(part);
      if (ai !== -1) {
        const keyExpr = part.slice(0, ai).trim();
        const condExpr = part.slice(ai + 2).trim();

        if (keyExpr && condExpr && __rn_isQuotedString(keyExpr)) {
          code += `  if (${condExpr}) __rn_cls = __rn_cls ? (__rn_cls + \" \" + ${keyExpr}) : ${keyExpr};\n`;
          continue;
        }
      }

      // Plain entry (string literal or expression)
      if (__rn_isQuotedString(part)) {
        code += `  __rn_cls = __rn_cls ? (__rn_cls + \" \" + ${part}) : ${part};\n`;
      } else {
        const s = `__rn_s${n++}`;
        code += `  const ${s} = data.$sys.classList(${part}); if (${s}) __rn_cls = __rn_cls ? (__rn_cls + \" \" + ${s}) : ${s};\n`;
      }
    }

    // Only emit the attribute when non-empty (like Blade ergonomics)
    code += '  if (__rn_cls) _out += \"class=\\\\\\\"\" + escape(__rn_cls) + \"\\\\\\\"\";\n';
    code += '}\n';
    return code;
  }

  // Generic expression form (runtime normalization)
  return `{ const __rn_cls = data.$sys.classList(${raw}); if (__rn_cls) _out += \"class=\\\\\\\"\" + escape(__rn_cls) + \"\\\\\\\"\"; }\n`;
});
```

Key performance characteristic:

* `@class([ ... ])` **does not allocate** a JS array at runtime.
  The compiler parses the bracket-list and emits straight-line string builder logic.

---

## 3) Add the fast runtime class normalizer that `@class` uses for expression entries

### File: `src/view/index.js`

### 3a) Add the module-scope normalizer

**Anchor: locate this exact line:**

```js
const __RN_PARENT_TOKEN = '\u0000__RN_PARENT__\u0000';
```

**Action: Insert directly AFTER it:**

**Payload:**

```js

// ---------------------------------------------------------
// Fast class normalization for @class(...)
// - Accepts strings, arrays (nested), and objects {className: truthy}
// - Avoids extra allocations (no Object.keys / no array joins)
// ---------------------------------------------------------
function __rn_normClass(v) {
  if (v == null || v === false || v === true) return '';

  const t = typeof v;

  if (t === 'string') return v.trim();
  if (t === 'number') return Number.isFinite(v) ? String(v) : '';
  if (t === 'bigint') return String(v);

  if (Array.isArray(v)) {
    let out = '';
    for (let i = 0; i < v.length; i++) {
      const s = __rn_normClass(v[i]);
      if (!s) continue;
      out = out ? (out + ' ' + s) : s;
    }
    return out;
  }

  if (t === 'object') {
    let out = '';
    for (const k in v) {
      if (!Object.prototype.hasOwnProperty.call(v, k)) continue;
      if (!v[k]) continue;
      out = out ? (out + ' ' + k) : k;
    }
    return out;
  }

  return String(v).trim();
}
```

### 3b) Expose it on the render context as `classList(...)`

**Anchor: locate this exact method:**

```js
  json(value) {
    const s = JSON.stringify(value ?? null);
    if (!s) return 'null';
    return s
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');
  }
```

**Action: Insert directly AFTER it:**

**Payload:**

```js

  // Normalize class values for Blade-ish @class([...]) and related helpers.
  // Supports: string | array (nested) | object { className: truthy }
  classList(value) {
    return __rn_normClass(value);
  }
```

---

## How you use it

### Blade-style conditional classes

```blade
<div @class([
  'p-4',
  'bg-red' => isRed,
  'opacity-50' => isDisabled,
])>
  Hello
</div>
```

### JS-style expressions in the list (still no runtime array allocation)

```blade
<div @class([
  'p-4',
  isRed && 'bg-red',
  isDisabled ? 'opacity-50' : '',
])></div>
```

### Arbitrary expression form

```blade
<div @class(someClassSpec)></div>
```

Where `someClassSpec` can be:

* `"a b"`
* `['a', cond && 'b']`
* `{ active: isActive, disabled: isDisabled }`
* nested combinations

---

## Notes so it behaves like you expect

* This produces **`class="..."` only when the result is non-empty**.
* Put **all static + conditional class names in the `@class([...])` list**.
  (Don’t also set `class="..."` on the same element unless you’re okay with duplicate class attributes.)

---

If you want the very next “Blade polish” after this: we can add `@style([...])` with the same compile-time bracket-list trick (same lexer support you just added makes it straightforward).

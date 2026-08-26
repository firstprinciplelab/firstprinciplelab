
'use strict';

// src/view/compiler/directives.js  

/**
 * The Directive Registry.
 * Keys are directive names (e.g., 'if', 'auth').
 * Values are functions that take (args) and return a JS code string.
 */
export const DIRECTIVES = new Map();


// NEW: bumped whenever directives are registered at runtime
// Bump this so compiled-template cache keys change and old bad @component compiles won't be reused.
// export let DIRECTIVES_VERSION = 2;
// NEW: bumped whenever directives are registered at runtime
// Bump this so compiled-template cache keys change and old bad @component compiles won't be reused.
// export let DIRECTIVES_VERSION = 3;

export let DIRECTIVES_VERSION = 6;




// =========================================================
// 6. COMPONENT SYSTEM (@component / @slot)
// =========================================================

// Finds the first comma at "top level" (not inside (), {}, [], or quotes).
// Compile-time only (runs when compiling templates, not at render time).
const findTopLevelComma = (s) => {
  let p = 0, b = 0, r = 0;
  let q = 0;

  for (let i = 0; i < s.length; i++) {
    const ch = s[i];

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

    if (ch === ',' && p === 0 && b === 0 && r === 0) return i;
  }
  return -1;
};



// =========================================================
// 6. COMPONENT SYSTEM (@component / @slot) + @props
// =========================================================

// -------------------------
// @hasSlot
// -------------------------
DIRECTIVES.set('hasslot', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : "''";
  return `if (data.$slots && data.$slots.has(${a})) {`;
});

DIRECTIVES.set('endhasslot', () => {
  return `}`;
});


// Alias: @slotExists
DIRECTIVES.set('slotexists', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : "''";
  return `if (data.$slots && data.$slots.has(${a})) {`;
});

DIRECTIVES.set('endslotexists', () => {
  return `}`;
});


// -------------------------
// @unlessSlot
// -------------------------
DIRECTIVES.set('unlessslot', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : "''";
  return `if (!(data.$slots && data.$slots.has(${a}))) {`;
});

DIRECTIVES.set('endunlessslot', () => {
  return `}`;
});


// -------------------------
// @hasAnySlot
// -------------------------
DIRECTIVES.set('hasanyslot', () => {
  return `
    if (data.$slots && Object.keys(data.$slots).some(k => 
      k !== 'has' && data.$slots[k] != null && data.$slots[k] !== ''
    )) {
  `;
});

DIRECTIVES.set('endhasanyslot', () => {
  return `}`;
});


// -------------------------
// @slotDefault
// -------------------------
DIRECTIVES.set('slotdefault', (args) => {
  const raw = String(args ?? '').trim();
  if (!raw) return '';

  const idx = raw.indexOf(',');
  if (idx === -1) return '';

  const slotName = raw.slice(0, idx).trim();
  const fallback = raw.slice(idx + 1).trim();

  return `
    if (!(data.$slots && data.$slots.has(${slotName}))) {
      const __rn_slot_default = (${fallback});
      _out += (data.$sys && typeof data.$sys.raw === 'function')
        ? data.$sys.raw(__rn_slot_default, { context: 'html' })
        : (__rn_slot_default ?? '');
    }
  `;
});




// Finds the first comma at "top level" (not inside (), {}, [], or quotes).
// Compile-time only (runs when compiling templates, not at render time).
const __rn_findTopLevelComma = (s) => {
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

    if (ch === ',' && p === 0 && b === 0 && r === 0) return i;
  }
  return -1;
};

const __rn_splitTopLevelCSV = (s) => {
  const str = String(s ?? '').trim();
  if (!str) return [];

  const out = [];
  let start = 0;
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

const __rn_findTopLevelColon = (s) => {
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

    if (ch === ':' && p === 0 && b === 0 && r === 0) return i;
  }
  return -1;
};

const __rn_isIdent = (s) => /^[A-Za-z_$][A-Za-z0-9_$]*$/.test(String(s ?? ''));

const __rn_parsePropsPairs = (args) => {
  const raw = String(args ?? '').trim();
  if (!raw) return [];

  // Support:
  //  - Blade-ish: @props([ 'title' => 'RawPress', 'description' => '' ])
  //  - JS-ish:    @props({ title: 'RawPress', description: '' })
  let inner = raw;
  const first = raw[0];
  const last = raw[raw.length - 1];
  if ((first === '[' && last === ']') || (first === '{' && last === '}')) {
    inner = raw.slice(1, -1).trim();
  }
  if (!inner) return [];

  const parts = __rn_splitTopLevelCSV(inner);
  const pairs = [];

  for (const part of parts) {
    const p = String(part ?? '').trim();
    if (!p) continue;

    let idx = __rn_findTopLevelArrow(p);
    let sepLen = 2;
    if (idx === -1) {
      idx = __rn_findTopLevelColon(p);
      sepLen = 1;
    }
    if (idx === -1) continue;

    const kRaw = p.slice(0, idx).trim();
    const vRaw = p.slice(idx + sepLen).trim();
    if (!kRaw || !vRaw) continue;

    const k0 = kRaw;
    const q0 = k0[0];
    const q1 = k0[k0.length - 1];

    if ((q0 === "'" && q1 === "'") || (q0 === '"' && q1 === '"')) {
      pairs.push({ staticKey: true, keyLit: JSON.stringify(k0.slice(1, -1)), val: vRaw });
      continue;
    }

    if (__rn_isIdent(k0)) {
      pairs.push({ staticKey: true, keyLit: JSON.stringify(k0), val: vRaw });
      continue;
    }

    // computed/dynamic key expr
    pairs.push({ staticKey: false, keyExpr: k0, val: vRaw });
  }

  return pairs;
};


// -------------------------
// @component / @slot
// -------------------------
DIRECTIVES.set('component', (args) => {
  // startComponent signature is: (name, props, startLen)
  // If user wrote @component('x') with no props, inject {} so _out.length becomes arg #3.
  const a = (args && String(args).trim()) ? String(args).trim() : "''";

  return (__rn_findTopLevelComma(a) === -1)
    ? `data.$sys.startComponent(${a}, {}, _out.length);`
    : `data.$sys.startComponent(${a}, _out.length);`;
});

DIRECTIVES.set('endcomponent', () => {
  return `_out = await data.$sys.endComponent(_out);`;
});

// DIRECTIVES.set('slot', (args) => {
//   const name = args.replace(/['"]/g, '');
//   return `data.$sys.startSlot('${name}', _out.length);`;
// });
DIRECTIVES.set('slot', (args) => {
  // Accept both:
  //   @slot('title')
  //   @slot(titleName)
  //   @slot(getName())
  const a = (args && String(args).trim()) ? String(args).trim() : "''";
  return `data.$sys.startSlot(${a}, _out.length);`;
});


DIRECTIVES.set('endslot', () => {
  return `_out = data.$sys.endSlot(_out);`;
});


// -------------------------
// @props (view + component defaults)
// -------------------------
// Semantics: only assign default when data[key] is strictly undefined.
// So caller-provided null/false/0 win.

DIRECTIVES.set('props', (args) => {
  const pairs = __rn_parsePropsPairs(args);
  if (!pairs.length) return '';

  let code = '{\n  const __rn_d = data;\n';
  let dyn = 0;

  // Semantics:
  // - Only assign default when data[key] is strictly undefined (null/false/0 win).
  // - If a Blade-like $attributes bag exists, remove declared props from it.
  for (const p of pairs) {
    if (p.staticKey) {
      code += `  if (__rn_d[${p.keyLit}] === undefined) __rn_d[${p.keyLit}] = (${p.val});\n`;
      code += `  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget(${p.keyLit});\n`;
      code += `  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget(${p.keyLit});\n`;
    } else {
      const k = `__rn_k${dyn++}`;
      code += `  const ${k} = (${p.keyExpr});\n`;
      code += `  if (__rn_d[${k}] === undefined) __rn_d[${k}] = (${p.val});\n`;
      code += `  if (__rn_d.$attributes && __rn_d.$attributes.__rnAttrBag) __rn_d.$attributes.forget(${k});\n`;
      code += `  if (__rn_d.attributes && __rn_d.attributes.__rnAttrBag) __rn_d.attributes.forget(${k});\n`;
    }
  }

  code += '}\n';
  return code;
});




// =========================================================
// 0. ATTRIBUTE SUGAR (@class)
// =========================================================
//
// Blade-style usage inside tags:
//   <div @class(['p-4', 'bg-red' => isRed])></div>
//
// JS-style is also supported:
//   <div @class(['p-4', isRed && 'bg-red', { disabled: isDisabled }])></div>
//
// Performance goal:
// - If args are a bracket list: @class([ ... ])
//   We parse the list at COMPILE TIME and emit a tiny string builder.
//   => avoids allocating an array at render time.
//
// - If args are any other expression: @class(expr)
//   We call data.$sys.classList(expr) at render time.

const __rn_class_splitTopLevelCSV = (s) => {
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

const __rn_class_findTopLevelArrow = (s) => {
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

const __rn_class_isQuotedString = (s) => {
  const t = String(s ?? '').trim();
  if (t.length < 2) return false;
  const q = t[0];
  if (q !== "'" && q !== '"') return false;
  return t[t.length - 1] === q;
};

DIRECTIVES.set('class', (args) => {
  const raw = String(args ?? '').trim();
  if (!raw) return '';

  // Compile-time bracket-list fast path
  if (raw[0] === '[' && raw[raw.length - 1] === ']') {
    const inner = raw.slice(1, -1).trim();
    if (!inner) return '';

    const parts = __rn_class_splitTopLevelCSV(inner);

    let code = '{\n  let __rn_cls = "";\n';
    let n = 0;

    for (const part0 of parts) {
      const part = String(part0 ?? '').trim();
      if (!part) continue;

      // Blade-ish: 'bg-red' => isRed
      const ai = __rn_class_findTopLevelArrow(part);
      if (ai !== -1) {
        const keyExpr = part.slice(0, ai).trim();
        const condExpr = part.slice(ai + 2).trim();

        // Only treat as Blade conditional when key is a quoted string.
        // This avoids mis-parsing JS arrow functions.
        if (keyExpr && condExpr && __rn_class_isQuotedString(keyExpr)) {
          code += `  if (${condExpr}) __rn_cls = __rn_cls ? (__rn_cls + " " + ${keyExpr}) : ${keyExpr};\n`;
          continue;
        }
      }

      // Plain entry: string literal OR expression
      if (__rn_class_isQuotedString(part)) {
        code += `  __rn_cls = __rn_cls ? (__rn_cls + " " + ${part}) : ${part};\n`;
      } else {
        const s = `__rn_c${n++}`;
        code += `  const ${s} = data.$sys.classList(${part});\n`;
        code += `  if (${s}) __rn_cls = __rn_cls ? (__rn_cls + " " + ${s}) : ${s};\n`;
      }
    }

    // Emit only if non-empty
    code += `  if (__rn_cls) _out += 'class="' + escape(__rn_cls) + '"';\n`;
    code += '}\n';
    return code;
  }

  // Generic expression form
  return `{ const __rn_cls = data.$sys.classList(${raw}); if (__rn_cls) _out += 'class="' + escape(__rn_cls) + '"'; }\n`;
});



// =========================================================
// 0. ATTRIBUTE SUGAR (@style)
// =========================================================
//
// Blade-ish inside tags:
//   <div @style(['padding:1rem', 'display:none' => isHidden])></div>
//
// JS-ish list (still compiled, no runtime array allocation):
//   <div @style(['padding:1rem', isHidden && 'display:none'])></div>
//
// Expression form:
//   <div @style(styleSpec)></div>
//
// styleSpec can be: string | array (nested) | object { cssProp: value }
const __rn_style_splitTopLevelCSV = (s) => {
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

const __rn_style_findTopLevelArrow = (s) => {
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

const __rn_style_isQuotedString = (s) => {
  const t = String(s ?? '').trim();
  if (t.length < 2) return false;
  const q = t[0];
  if (q !== "'" && q !== '"') return false;
  return t[t.length - 1] === q;
};




DIRECTIVES.set('style', (args) => {
  const raw = String(args ?? '').trim();
  if (!raw) return '';

  // Fast path: bracket-list syntax (parsed at compile-time; no runtime array allocation)
  // Supports:
  //   - Blade-ish: @style([ 'display:none' => isHidden ])
  //   - JS-ish:    @style([ isHidden && 'display:none' ])
  if (raw[0] === '[' && raw[raw.length - 1] === ']') {
    const inner = raw.slice(1, -1).trim();
    if (!inner) return '';

    const parts = __rn_style_splitTopLevelCSV(inner);
    let code = '{\n  let __rn_st = \"\";\n';
    let n = 0;

    for (const part0 of parts) {
      const part = String(part0 ?? '').trim();
      if (!part) continue;

      const ai = __rn_style_findTopLevelArrow(part);
      if (ai !== -1) {
        const keyExpr = part.slice(0, ai).trim();
        const condExpr = part.slice(ai + 2).trim();

        // Only treat "'...'" => cond as Blade-ish conditional entry
        // (prevents mis-parsing JS arrow funcs like: [x => x])
        if (keyExpr && condExpr && __rn_style_isQuotedString(keyExpr)) {
          code += `  if (${condExpr}) {\n`;
          code += `    if (__rn_st) {\n`;
          code += `      // Avoid ';;' when the previous chunk already ended with ';'\n`;
          code += `      if (__rn_st.charCodeAt(__rn_st.length - 1) !== 59) __rn_st += \";\";\n`;
          code += `      __rn_st += ${keyExpr};\n`;
          code += `    } else {\n`;
          code += `      __rn_st = ${keyExpr};\n`;
          code += `    }\n`;
          code += `  }\n`;
          continue;
        }
      }

      // Plain entry (string literal or expression)
      if (__rn_style_isQuotedString(part)) {
        code += `  if (__rn_st) {\n`;
        code += `    // Avoid ';;' when the previous chunk already ended with ';'\n`;
        code += `    if (__rn_st.charCodeAt(__rn_st.length - 1) !== 59) __rn_st += \";\";\n`;
        code += `    __rn_st += ${part};\n`;
        code += `  } else {\n`;
        code += `    __rn_st = ${part};\n`;
        code += `  }\n`;
      } else {
        const s = `__rn_s${n++}`;
        code += `  const ${s} = data.$sys.styleList(${part});\n`;
        code += `  if (${s}) {\n`;
        code += `    if (__rn_st) {\n`;
        code += `      // Avoid ';;' when the previous chunk already ended with ';'\n`;
        code += `      if (__rn_st.charCodeAt(__rn_st.length - 1) !== 59) __rn_st += \";\";\n`;
        code += `      __rn_st += ${s};\n`;
        code += `    } else {\n`;
        code += `      __rn_st = ${s};\n`;
        code += `    }\n`;
        code += `  }\n`;
      }
    }

    // Only emit the attribute when non-empty (Blade ergonomics)
    code += '  if (__rn_st) _out += \"style=\\\\\\\"\" + escape(__rn_st) + \"\\\\\\\"\";\n';
    code += '}\n';
    return code;
  }

  // Generic expression form (runtime normalization)
  return `{ const __rn_st = data.$sys.styleList(${raw}); if (__rn_st) _out += \"style=\\\\\\\"\" + escape(__rn_st) + \"\\\\\\\"\"; }\n`;
});




// =========================================================
// 1. STANDARD LIBRARY (Control Structures)
// =========================================================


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


DIRECTIVES.set('if', (args) => `if (${args}) {`);
DIRECTIVES.set('elseif', (args) => `} else if (${args}) {`);
DIRECTIVES.set('else', () => `} else {`);
DIRECTIVES.set('endif', () => `}`);

DIRECTIVES.set('foreach', (args) => {
  const loopMatch = args.match(/^\s*(.*?)\s+as\s+(.*?)\s*$/);
  if (loopMatch) {
    const [_, collection, item] = loopMatch;
    return `for (let ${item} of ${collection}) {`;
  }
  return `for (${args}) {`;
});
DIRECTIVES.set('endforeach', () => `}`);

// =========================================================
// 2. INCLUDES + MARKDOWN FRAGMENTS
// =========================================================

DIRECTIVES.set('include', (args) => {
  return `_out += await data.$sys.include(${args});`;
});

DIRECTIVES.set('markdown', (args) => {
  return `_out += await data.$sys.includeMarkdown(${args});`;
});

DIRECTIVES.set('includeMarkdown', (args) => {
  return `_out += await data.$sys.includeMarkdown(${args});`;
});



// ---- Islands (partial hydration regions) ----
// Usage:
//   @island({ module: "/build/islands/ChatIsland.mjs", props: { roomId: $roomId }, hydrate: "visible", id: "chat", as: "section" })
//     ...SSR fallback HTML...
//   @endisland
//
// Shorthand:
//   @island("/build/islands/ChatIsland.mjs")

DIRECTIVES.set("island", (args) => {
  const raw = (args && String(args).trim()) ? String(args).trim() : "";

  
  const findTopLevelComma = (s) => {
    let p = 0, b = 0, r = 0; // paren/brace/bracket depth
    let quote = 0;           // 0 | "'" | '"' | '`'
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];

      if (quote) {
        if (ch === "\\") { i += 1; continue; }
        if (ch === quote) quote = 0;
        continue;
      }

      if (ch === "'" || ch === '"' || ch === "`") { quote = ch; continue; }
      if (ch === "(") { p++; continue; }
      if (ch === ")") { if (p > 0) p--; continue; }
      if (ch === "{") { b++; continue; }
      if (ch === "}") { if (b > 0) b--; continue; }
      if (ch === "[") { r++; continue; }
      if (ch === "]") { if (r > 0) r--; continue; }

      if (ch === "," && p === 0 && b === 0 && r === 0) return i;
    }
    return -1;
  };

  const normalizeArgs = (s) => {
    const t = (s && String(s).trim()) ? String(s).trim() : "";
    if (!t) return "{}";

    // Already an expression/object/array => keep as-is
    const first = t[0];
    if (first === "{" || first === "(" || first === "[") return t;

    const comma = findTopLevelComma(t);
    if (comma === -1) return t;

    const modExpr = t.slice(0, comma).trim();
    const rest = t.slice(comma + 1).trim();

    if (!rest) return modExpr;

    // @island('mod', { ... })
    if (rest[0] === "{") {
      return `Object.assign({ module: (${modExpr}) }, (${rest}))`;
    }

    // @island('mod', props: ..., hydrate: ...)
    return `({ module: (${modExpr}), ${rest} })`;
  };

  const a = normalizeArgs(raw);

  return `
(() => {
  const __spec = (${a});
  const __rn = data.__rn || (data.__rn = {});
  const __islands = __rn.islands || (__rn.islands = []);
  const __preloads = __rn.preloads || (__rn.preloads = []);
  const __seq = (__rn.__islandSeq = (__rn.__islandSeq || 0) + 1);

  const __obj = (__spec && typeof __spec === "object" && !Array.isArray(__spec)) ? __spec : null;
  const __mod = (typeof __spec === "string")
    ? __spec
    : (__obj && (__obj.module || __obj.src || __obj.import || __obj.url)) || null;

  const __rawKey = (__obj && __obj.id != null) ? String(__obj.id) : ("island" + __seq);
  const __key = __rawKey.replace(/[^a-zA-Z0-9_-]/g, "_");

  const __wrapperId = (__obj && __obj.wrapperId) ? String(__obj.wrapperId) : ("rnr-" + __key);
  const __selector = (__obj && __obj.selector) ? String(__obj.selector) : ("#" + __wrapperId);
  const __tag = (__obj && (__obj.as || __obj.tag)) ? String(__obj.as || __obj.tag) : "div";

  const __rec = __obj
    ? Object.assign({}, __obj, { id: __key, selector: __selector, module: __mod })
    : { id: __key, selector: __selector, module: __mod };

  __islands.push(__rec);

  // Collect module preload hints (strings OR {href/src/module/url})
  const __pushPreload = (p) => {
    if (p == null) return;
    const href = (p && typeof p === "object") ? (p.href || p.src || p.module || p.url) : p;
    if (!href) return;
    const u = String(href);
    if (u && !__preloads.includes(u)) __preloads.push(u);
  };

  __pushPreload(__mod);

  // Optional extras:
  //   preload:  ["/x.mjs", "/y.mjs"]
  //   preloads: ["/x.mjs"]
  //   modulepreload: ["/x.mjs"]
  const __extra = __rec && (__rec.preload || __rec.preloads || __rec.modulepreload || null);
  if (Array.isArray(__extra)) {
    for (const p of __extra) __pushPreload(p);
  }

  const __st = __rn.__islandStack || (__rn.__islandStack = []);
  __st.push({ tag: __tag });

  let __attrs = 'id="' + __wrapperId + '" data-rnr-island="' + __key + '" data-rnr-hydrate="' + __selector + '"';
  if (__rec && __rec.hydrate) __attrs += ' data-rnr-hydrate-on="' + String(__rec.hydrate) + '"';
  _out += "<" + __tag + " " + __attrs + ">";
})();`;
});



DIRECTIVES.set("endisland", () => `
(() => {
  const __rn = data.__rn || (data.__rn = {});
  const __st = __rn.__islandStack || (__rn.__islandStack = []);
  const __top = __st.pop() || { tag: "div" };
  const __tag = (__top && __top.tag) ? __top.tag : "div";
  _out += "</" + __tag + ">";
})();`);


// Sugar helper used by lexer rewrite: @island(...)->fallback(...)
DIRECTIVES.set("islandfallback", (args) => {
  const a = (args && String(args).trim()) ? args : '""';
  const end = DIRECTIVES.get("endisland");

  // NOTE: fallback is RAW output. Caller can wrap with escape(...) if needed.
  return `
(() => {
  const __rn_island_fallback = (${a});
  _out += (data.$sys && typeof data.$sys.raw === 'function')
    ? data.$sys.raw(__rn_island_fallback, { context: 'html' })
    : (__rn_island_fallback ?? '');
})();` + (typeof end === "function" ? end() : "");
});


// =========================================================
// 3. MACRO SYSTEM (Reusable Blocks)
// =========================================================

DIRECTIVES.set('macro', (args) => {
  const parts = args.split(',').map(s => s.trim().replace(/['"]/g, ''));
  const name = parts[0];
  const params = parts.slice(1).join(',');

  return `
    const ${name} = (${params}) => {
      let _out = '';
  `;
});

DIRECTIVES.set('endmacro', () => {
  return `return _out; };`;
});

DIRECTIVES.set('call', (args) => {
   return `_out += ${args};`;
});

// =========================================================
// 5. INHERITANCE SYSTEM
// =========================================================


// =========================================================
// 5. INHERITANCE SYSTEM (Layouts / Sections / Stacks)
// =========================================================

// @extends('layouts.app') OR @extends(layoutName)
DIRECTIVES.set('extends', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : "''";
  return `data.$sys.setExtends(${a});`;
});

// @section('name')
DIRECTIVES.set('section', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : "''";
  return `data.$sys.startSection(${a}, _out.length);`;
});

// @endsection
DIRECTIVES.set('endsection', () => {
  return `_out = data.$sys.endSection(_out);`;
});

// Blade-compatible: @append (end section and append)
DIRECTIVES.set('append', () => {
  return `_out = data.$sys.endSection(_out, "append");`;
});

// Blade-compatible: @overwrite (explicit overwrite)
DIRECTIVES.set('overwrite', () => {
  return `_out = data.$sys.endSection(_out, "replace");`;
});

// @parent inside a section
DIRECTIVES.set('parent', () => {
  return `_out += data.$sys.parent();`;
});

// @show (end the current section as a default and immediately output it)
DIRECTIVES.set('show', () => {
  return `_out = data.$sys.showSection(_out);`;
});

// @yield('name', 'optional default')
DIRECTIVES.set('yield', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : "''";
  return `_out += data.$sys.yield(${a});`;
});

// Conditionals for sections
DIRECTIVES.set('hasSection', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : "''";
  return `if (data.$sys.hasSection(${a})) {`;
});
DIRECTIVES.set('endhasSection', () => `}`);

// =========================================================
// 6. STACKS (@push/@stack) + @once
// =========================================================

// @push('scripts') ... @endpush
DIRECTIVES.set('push', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : "''";
  return `data.$sys.startPush(${a}, _out.length, "push");`;
});
DIRECTIVES.set('endpush', () => `_out = data.$sys.endPush(_out);`);

// @prepend('scripts') ... @endprepend
DIRECTIVES.set('prepend', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : "''";
  return `data.$sys.startPush(${a}, _out.length, "prepend");`;
});
DIRECTIVES.set('endprepend', () => `_out = data.$sys.endPush(_out);`);

// @stack('scripts', '<!-- optional default -->')
DIRECTIVES.set('stack', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : "''";
  return `_out += data.$sys.stack(${a});`;
});

// @once('key') ... @endonce
DIRECTIVES.set('once', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : 'null';
  return `data.$sys.startOnce(${a}, _out.length);`;
});
DIRECTIVES.set('endonce', () => `_out = data.$sys.endOnce(_out);`);

// =========================================================
// 7. INCLUDE VARIANTS + LIST RENDERING
// =========================================================

DIRECTIVES.set('includeIf', (args) => `_out += await data.$sys.includeIf(${args});`);
DIRECTIVES.set('includeWhen', (args) => `_out += await data.$sys.includeWhen(${args});`);
DIRECTIVES.set('includeUnless', (args) => `_out += await data.$sys.includeUnless(${args});`);
DIRECTIVES.set('includeFirst', (args) => `_out += await data.$sys.includeFirst(${args});`);

DIRECTIVES.set('includeMarkdownIf', (args) => `_out += await data.$sys.includeMarkdownIf(${args});`);
DIRECTIVES.set('includeMarkdownWhen', (args) => `_out += await data.$sys.includeMarkdownWhen(${args});`);
DIRECTIVES.set('includeMarkdownUnless', (args) => `_out += await data.$sys.includeMarkdownUnless(${args});`);
DIRECTIVES.set('includeMarkdownFirst', (args) => `_out += await data.$sys.includeMarkdownFirst(${args});`);

// Blade-like: @each(view, items, as?, emptyView?, extra?)
DIRECTIVES.set('each', (args) => `_out += await data.$sys.each(${args});`);

// =========================================================
// 8. EXTRA CONTROL STRUCTURES (Blade-like)
// =========================================================

DIRECTIVES.set('for', (args) => `for (${args}) {`);
DIRECTIVES.set('endfor', () => `}`);

DIRECTIVES.set('while', (args) => `while (${args}) {`);
DIRECTIVES.set('endwhile', () => `}`);

DIRECTIVES.set('switch', (args) => `switch (${args}) {`);
DIRECTIVES.set('case', (args) => `case ${args}:`);
DIRECTIVES.set('default', () => `default:`);
DIRECTIVES.set('endswitch', () => `}`);

DIRECTIVES.set('break', () => `break;`);
DIRECTIVES.set('continue', () => `continue;`);

DIRECTIVES.set('unless', (args) => `if (!(${args})) {`);
DIRECTIVES.set('endunless', () => `}`);

DIRECTIVES.set('isset', (args) => `if ((${args}) != null) {`);
DIRECTIVES.set('endisset', () => `}`);

// @empty() inside @forelse OR @empty(expr) for "is empty" checks
DIRECTIVES.set('empty', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : '';
  if (!a) {
    // forelse-empty branch
    return `} } else {`;
  }
  return `if (data.$sys.isEmpty(${a})) {`;
});
DIRECTIVES.set('endempty', () => `}`);

// @forelse(items as item) ... @empty ... @endforelse
DIRECTIVES.set('forelse', (args) => {
  const loopMatch = args.match(/^\s*(.*?)\s+as\s+(.*?)\s*$/);
  if (loopMatch) {
    const [_, collection, item] = loopMatch;
    return `{ const __rv_fe = data.$sys.startForelse(${collection}); if (__rv_fe.hasAny) { for (let ${item} of __rv_fe.items) {`;
  }
  return `{ const __rv_fe = data.$sys.startForelse(${args}); if (__rv_fe.hasAny) { for (let __item of __rv_fe.items) {`;
});
DIRECTIVES.set('endforelse', () => `} }`);

// =========================================================
// 9. UTILITIES
// =========================================================

// @json(value)
DIRECTIVES.set('json', (args) => `_out += data.$sys.json(${args});`);

// @csrf (hidden input) / @method('PUT')
DIRECTIVES.set('csrf', () => `_out += data.$sys.csrfField();`);
DIRECTIVES.set('method', (args) => `_out += data.$sys.methodField(${args});`);

// Execute code without output: @do(expr)
DIRECTIVES.set('do', (args) => `${args};`);

// Alias: @php(expr) (Laravel-ish sugar)
DIRECTIVES.set('php', (args) => `${args};`);



// =========================================================
// 10. DOCS CODE BLOCKS (@docscode ... @enddocscode)
// =========================================================
//
// @docscode('rawpress', 'example.rn', { ln: true, hl: '3-5', theme: 'vs-modern', picker: true, start: 10 })
//   ... raw text (no tokenization inside) ...
// @enddocscode
//
// NOTE: The lexer is responsible for making the inner region "raw" (no echo/directive parsing).
DIRECTIVES.set('docscode', (args) => {
  const a = (args && String(args).trim()) ? String(args).trim() : '';
  return `data.$sys.startDocsCode([${a}], _out.length);`;
});

DIRECTIVES.set('enddocscode', () => `_out = await data.$sys.endDocsCode(_out);`);



// Optional safety: if a compiler path ever emits these as directives,
// they should not output anything by themselves.
// (The lexer should be the thing preventing tokenization between them.)
DIRECTIVES.set('verbatim', () => ``);
DIRECTIVES.set('endverbatim', () => ``);

// Universal View metadata directives are compile-time descriptors. They are
// consumed by UniversalSourceAnalyzer and intentionally emit no server HTML or
// browser code. Registering both canonical camelCase and lowercase spellings
// keeps the existing case-sensitive compiler contract backward compatible.
for (const name of [
  'capabilities',
  'publicState',
  'publicstate',
  'client',
  'companion',
  'resource',
]) {
  DIRECTIVES.set(name, () => ``);
}



// =========================================================
// 4. PUBLIC API EXPORTS
// =========================================================

export function registerDirective(name, handler) {
  DIRECTIVES.set(name, handler);
  DIRECTIVES_VERSION++; // NEW
}

export function getDirective(name) {
  return DIRECTIVES.get(name);
}

export function getDirectiveNames() {
  return Array.from(DIRECTIVES.keys());
}

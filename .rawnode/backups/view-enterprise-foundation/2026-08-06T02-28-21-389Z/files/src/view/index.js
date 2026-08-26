
'use strict';

// src/view/index.js
import { performance } from 'node:perf_hooks';
import { load, enableWatchMode, clearViewCaches, registerViewCache } from './fs/loader.js';
import { escape } from './runtime/escape.js';
import { registerDirective } from './compiler/directives.js';
import { compileMarkdownView } from './markdown/index.js';

import {createExpressEngine} from './adapters/express.js';
import {rawViewAdapter} from './adapters/fastify.js';
import { RawNodeCache } from '#cache';
import { ViewResolver } from './resolution/ViewResolver.js';
import { ViewSecurityPolicy } from './security/ViewSecurityPolicy.js';
import { ViewProfiler } from './observability/ViewProfiler.js';
import { ViewCacheManager } from './cache/ViewCacheManager.js';
import { ViewManifest } from './manifest/ViewManifest.js';
import { MarkdownPipeline } from './markdown/extensions.js';
import { RawViewError } from './errors/ViewError.js';
import {
  ImportMapManager,
  ImportMapPolicy,
  ImportMapError,
  ImportMapConfigurationError,
  ImportMapSecurityError,
  ImportMapResolutionError,
  resolveImportMapPolicy,
  IMPORT_MAP_PROFILES,
  serializeImportMapForScript,
  isImportMapRenderState,
  ImportMapDoctorCommand,
  ImportMapListCommand,
  ImportMapResolveCommand,
  registerImportMapCommands,
} from './importmap/index.js';



const __RN_PARENT_TOKEN = '\u0000__RN_PARENT__\u0000';


const __RN_DOCSCODE_SSR_STYLE_KEY = '__rn_docscode_ssr_css__';

const __RN_DOCSCODE_SSR_CSS = `
docs-code[ssr] { display:block; margin:1.25rem 0; }
docs-code[ssr] pre{
  margin:0;
  padding:0.95rem 1rem;
  overflow-x:auto;
  border-radius:10px;
  border:1px solid var(--rp-border,#454545);
  background:var(--rp-bg,#1e1e1e);
  color:var(--rp-text,#d4d4d4);
  font-family:var(--rp-font,ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,"Liberation Mono","Courier New",monospace);
  font-size:0.9rem;
  line-height:1.7;
  box-shadow:0 8px 20px rgba(0,0,0,0.28);
}
docs-code[ssr][wrap] pre{ white-space:pre-wrap; word-break:break-word; }
docs-code[ssr] code{ display:block; }
docs-code[ssr] .rp-line{ display:block; position:relative; }
docs-code[ssr] .rp-line--hl{ background:var(--rp-line-hl-bg,rgba(255,255,255,0.05)); border-radius:6px; }
docs-code[ssr][ln] .rp-line, docs-code[ssr][line-numbers] .rp-line, docs-code[ssr][linenumbers] .rp-line{ padding-left:3.5em; }
docs-code[ssr][ln] .rp-line::before, docs-code[ssr][line-numbers] .rp-line::before, docs-code[ssr][linenumbers] .rp-line::before{

  content:attr(data-line);
  position:absolute;
  left:0;
  width:3em;
  text-align:right;
  padding-right:0.5em;
  color:var(--rp-c-linenumber,rgba(255,255,255,0.35));
  user-select:none;
}
docs-code[ssr] .rp-token-comment{ color:var(--rp-c-comment,#6a9955); }
docs-code[ssr] .rp-token-string{ color:var(--rp-c-string,#ce9178); }
docs-code[ssr] .rp-token-keyword{ color:var(--rp-c-keyword,#569cd6); }
docs-code[ssr] .rp-token-variable{ color:var(--rp-c-variable,#9cdcfe); }
docs-code[ssr] .rp-token-func, docs-code[ssr] .rp-token-function{ color:var(--rp-c-func,#dcdcaa); }
docs-code[ssr] .rp-token-classname, docs-code[ssr] .rp-token-type, docs-code[ssr] .rp-token-component{ color:var(--rp-c-class,#4ec9b0); }
docs-code[ssr] .rp-token-property{ color:var(--rp-c-property,#9cdcfe); }
docs-code[ssr] .rp-token-constant{ color:var(--rp-c-constant,#4fc1ff); }
docs-code[ssr] .rp-token-boolean, docs-code[ssr] .rp-token-null{ color:var(--rp-c-boolean,#569cd6); }
docs-code[ssr] .rp-token-number{ color:var(--rp-c-number,#b5cea8); }
docs-code[ssr] .rp-token-operator{ color:var(--rp-c-operator,#d4d4d4); }
docs-code[ssr] .rp-token-punctuation{ color:var(--rp-c-punctuation,#d4d4d4); opacity:0.95; }
docs-code[ssr] .rp-token-tag{ color:var(--rp-c-tag,#569cd6); }
docs-code[ssr] .rp-token-attr{ color:var(--rp-c-attr,#9cdcfe); }
docs-code[ssr] .rp-token-directive{ color:var(--rp-c-directive,#c586c0); }
docs-code[ssr] .rp-token-echo{ color:var(--rp-c-echo,#dcdcaa); }
docs-code[ssr] .rp-token-live{ color:var(--rp-c-live,#4ec9b0); }
`;

let __RN_DOCSCODE_HL_PROMISE = null;
let __RN_DOCSCODE_HL_CACHE = null;

async function __rn_docscode_loadHighlighter() {
  if (__RN_DOCSCODE_HL_CACHE) return __RN_DOCSCODE_HL_CACHE;
  if (__RN_DOCSCODE_HL_PROMISE) return __RN_DOCSCODE_HL_PROMISE;

  __RN_DOCSCODE_HL_PROMISE = Promise.all([
    import('../../resources/assets/js/highlighter/engine.js'),
    import('../../resources/assets/js/highlighter/themes.js')
  ]).then(([engineMod, themesMod]) => {
    __RN_DOCSCODE_HL_CACHE = {
      highlight: engineMod.highlight,
      themes: themesMod.themes || themesMod.default || themesMod
    };
    return __RN_DOCSCODE_HL_CACHE;
  }).catch((err) => {
    __RN_DOCSCODE_HL_PROMISE = null;
    throw err;
  });

  return __RN_DOCSCODE_HL_PROMISE;
}

function __rn_docscode_toPosInt(v, fallback = 1) {
  const n = parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

function __rn_docscode_parseLineSpec(spec) {
  const s = String(spec ?? '').trim();
  if (!s) return null;

  const out = new Set();
  const parts = s.split(',').map(p => p.trim()).filter(Boolean);

  for (const part of parts) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) continue;

    const a = parseInt(m[1], 10);
    const b = m[2] ? parseInt(m[2], 10) : a;
    const start = Math.min(a, b);
    const end = Math.max(a, b);

    for (let i = start; i <= end; i++) out.add(i);
  }

  return out;
}


function __rn_docscode_dedent(str) {
  const text = String(str ?? '');
  const lines = text.replace(/\r\n?/g, '\n').split('\n');

  // drop leading/trailing blank lines
  while (lines.length && lines[0].trim() === '') lines.shift();
  while (lines.length && lines[lines.length - 1].trim() === '') lines.pop();

  let minIndent = Infinity;
  for (const line of lines) {
    if (!line.trim()) continue;
    const m = line.match(/^[ \t]*/);
    const indent = m ? m[0].length : 0;
    if (indent < minIndent) minIndent = indent;
  }

  if (!Number.isFinite(minIndent) || minIndent <= 0) return lines.join('\n');
  return lines.map((l) => (l.trim() ? l.slice(minIndent) : l)).join('\n');
}





// ---------------------------------------------------------
// Fast class normalization for @class(...)
// Supports: string | array (nested) | object { className: truthy }
// Returns "" for null/undefined/false/true
// ---------------------------------------------------------
function __rn_classListNormalize(v) {
  if (v == null || v === false || v === true) return '';

  const t = typeof v;

  if (t === 'string') return v.trim();
  if (t === 'number') return Number.isFinite(v) ? String(v) : '';
  if (t === 'bigint') return String(v);

  if (Array.isArray(v)) {
    let out = '';
    for (let i = 0; i < v.length; i++) {
      const s = __rn_classListNormalize(v[i]);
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


// ---------------------------------------------------------
// Blade-like $attributes bag (zero-deps, fast)
// ---------------------------------------------------------

const __RN_SAFE_ATTR_NAME = /^[A-Za-z_:][A-Za-z0-9:._-]*$/;



function __rn_mergeClass(a, b) {
  const ca = __rn_normClass(a);
  const cb = __rn_normClass(b);
  if (ca && cb) return (ca + ' ' + cb).trim();
  return (ca || cb || '').trim();
}

function __rn_normStyle(v) {
  if (v == null || v === false) return '';
  if (typeof v === 'string') return v.trim();

  if (typeof v === 'object') {
    let out = '';
    for (const k of Object.keys(v)) {
      const val = v[k];
      if (val == null || val === false) continue;
      const key = k.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());
      out += `${key}:${String(val)};`;
    }
    return out.trim();
  }

  return String(v).trim();
}

function __rn_mergeStyle(a, b) {
  const sa = __rn_normStyle(a);
  const sb = __rn_normStyle(b);
  if (!sa) return sb;
  if (!sb) return sa;
  // Keep it simple & fast; avoid extra parsing.
  return (sa.endsWith(';') ? sa : (sa + ';')) + sb;
}

class AttributesBag {
  constructor(input = null) {
    // markers (lets escape() fast-path us as already-safe HTML)
    this.__rnAttrBag = 1;
    this.__rnSafeHtml = 1;

    this.attrs = Object.create(null);

    if (input && typeof input === 'object') {
      for (const k of Object.keys(input)) {
        // safety against prototype pollution keys
        if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
        const v = input[k];
        if (v !== undefined) this.attrs[k] = v;
      }
    }
  }

  has(key) {
    const k = String(key);
    return this.attrs[k] !== undefined;
  }

  get(key, def = undefined) {
    const k = String(key);
    const v = this.attrs[k];
    return (v === undefined) ? def : v;
  }

  forget(key) {
    const k = String(key);
    delete this.attrs[k];
    return this;
  }

  except(keys) {
    if (!keys) return this;
    const arr = Array.isArray(keys) ? keys : [keys];
    for (const k of arr) this.forget(k);
    return this;
  }

  only(keys) {
    const arr = Array.isArray(keys) ? keys : [keys];
    const out = Object.create(null);
    for (const k0 of arr) {
      const k = String(k0);
      if (this.attrs[k] !== undefined) out[k] = this.attrs[k];
    }
    return AttributesBag.fromObject(out);
  }

  static fromObject(obj) {
    const bag = Object.create(AttributesBag.prototype);
    bag.__rnAttrBag = 1;
    bag.__rnSafeHtml = 1;
    bag.attrs = obj || Object.create(null);
    return bag;
  }

  // Blade-ish merge:
  // - defaults applied first, then user attrs override
  // - class/style are merged (defaults first, then user)
  merge(defaults = null) {
    const defObj = (defaults && defaults.__rnAttrBag) ? defaults.attrs : defaults;
    const out = Object.create(null);

    if (defObj && typeof defObj === 'object') {
      for (const k of Object.keys(defObj)) out[k] = defObj[k];
    }
    for (const k of Object.keys(this.attrs)) out[k] = this.attrs[k];

    // merge class/style specially
    const cls = __rn_mergeClass(defObj && defObj.class, this.attrs.class);
    if (cls) out.class = cls; else delete out.class;

    const st = __rn_mergeStyle(defObj && defObj.style, this.attrs.style);
    if (st) out.style = st; else delete out.style;

    return AttributesBag.fromObject(out);
  }

  // Convenience: $attributes.class(...)
  class(value) {
    const out = Object.create(null);
    for (const k of Object.keys(this.attrs)) out[k] = this.attrs[k];

    const cls = __rn_mergeClass(this.attrs.class, value);
    if (cls) out.class = cls; else delete out.class;

    return AttributesBag.fromObject(out);
  }

  // (Optional convenience)
  style(value) {
    const out = Object.create(null);
    for (const k of Object.keys(this.attrs)) out[k] = this.attrs[k];

    const st = __rn_mergeStyle(this.attrs.style, value);
    if (st) out.style = st; else delete out.style;

    return AttributesBag.fromObject(out);
  }

  toString() {
    let out = '';
    const a = this.attrs;

    for (const k of Object.keys(a)) {
      if (!__RN_SAFE_ATTR_NAME.test(k)) continue;

      let v = a[k];
      if (v === undefined || v === null || v === false) continue;

      if (k === 'class') {
        v = __rn_normClass(v);
        if (!v) continue;
      } else if (k === 'style') {
        v = __rn_normStyle(v);
        if (!v) continue;
      }

      if (v === true) {
        out += ' ' + k;
      } else {
        out += ' ' + k + '="' + escape(v) + '"';
      }
    }

    return out;
  }

  toHtml() { return this.toString(); }

  [Symbol.toPrimitive]() {
    return this.toString();
  }
}


class RenderContext {
  constructor(baseData, rootDir, loadOpts, runtime = null) {
    this.baseData = baseData;
    this.rootDir = rootDir;
    this.loadOpts = loadOpts;
    this.runtime = runtime && typeof runtime === 'object' ? runtime : Object.create(null);
    this.view = this.runtime.view || null;
    this.resolver = this.runtime.resolver || null;
    this.profiler = this.runtime.profiler || null;
    this.security = this.runtime.security || null;

    // child first, then parent layout render (if any)
    this.phase = 'child';
    this.layout = null;

    // Sections
    this.blocks = Object.create(null);    // child overrides (and final resolved)
    this.defaults = Object.create(null);  // parent defaults (used for @parent/@show)
    this.sectionStack = [];

    // Stacks
    this.stacks = Object.create(null);
    this.pushStack = [];

    // Once
    this.onceSet = new Set();
    this.onceStack = [];

    // Components / slots
    this.componentStack = [];
        // DocsCode blocks (@docscode ... @enddocscode)
    this.docsCodeStack = [];
    this.includeStack = [];

  }

  async resolveView(name) {
    return this.resolver && typeof this.resolver.resolve === 'function'
      ? await this.resolver.resolve(name, this.loadOpts)
      : name;
  }

  async loadView(name) {
    const resolved = await this.resolveView(name);
    return await load(resolved, this.rootDir, this.loadOpts);
  }

  // ---- Layout ----
  setExtends(name) { this.layout = name; }

  // ---- Sections ----
  parent() { return __RN_PARENT_TOKEN; }

  startSection(name, startLen) {
    this.sectionStack.push({ name: String(name ?? ''), startLen });
  }

  endSection(buffer, mode = 'replace') {
    const rec = this.sectionStack.pop();
    if (!rec) return buffer;

    const name = rec.name;
    const content = buffer.slice(rec.startLen);
    const originalBuffer = buffer.slice(0, rec.startLen);
    const trimmed = content.trim();

    if (this.phase === 'parent') {
      // Parent defines defaults; never overwrite a child override
      if (this.defaults[name] === undefined) this.defaults[name] = trimmed;
      if (this.blocks[name] === undefined) this.blocks[name] = trimmed;
      return originalBuffer;
    }

    const existing = this.blocks[name];
    if (mode === 'append') this.blocks[name] = existing ? (existing + trimmed) : trimmed;
    else if (mode === 'prepend') this.blocks[name] = existing ? (trimmed + existing) : trimmed;
    else this.blocks[name] = trimmed;

    return originalBuffer;
  }

  showSection(buffer, def = '') {
    const top = this.sectionStack[this.sectionStack.length - 1];
    if (!top) return buffer;
    const name = top.name;
    const b = this.endSection(buffer);
    return b + this.yield(name, def);
  }

  yield(name, def = '') {
    const key = String(name ?? '');
    let v = this.blocks[key];

    if (v == null || v === '') {
      v = (this.defaults[key] !== undefined) ? this.defaults[key] : (def ?? '');
    }

    if (v && v.includes(__RN_PARENT_TOKEN)) {
      const parent = (this.defaults[key] !== undefined) ? this.defaults[key] : (def ?? '');
      v = v.split(__RN_PARENT_TOKEN).join(parent);
    }

    return v;
  }

  // Back-compat (old name)
  yieldContent(name, def = '') { return this.yield(name, def); }

  hasSection(name) {
    const key = String(name ?? '');
    return (this.blocks[key] != null && this.blocks[key] !== '')
      || (this.defaults[key] != null && this.defaults[key] !== '');
  }

  // ---- Stacks ----
  startPush(name, startLen, mode = 'push') {
    this.pushStack.push({ name: String(name ?? ''), startLen, mode });
  }

  endPush(buffer) {
    const rec = this.pushStack.pop();
    if (!rec) return buffer;

    const name = rec.name;
    const content = buffer.slice(rec.startLen);
    const originalBuffer = buffer.slice(0, rec.startLen);
    const trimmed = content.trim();

    if (!trimmed) return originalBuffer;

    const arr = this.stacks[name] || (this.stacks[name] = []);
    if (rec.mode === 'prepend') arr.unshift(trimmed);
    else arr.push(trimmed);

    return originalBuffer;
  }

  stack(name, def = '') {
    const key = String(name ?? '');
    const arr = this.stacks[key];
    if (arr && arr.length) return arr.join('');
    return def ?? '';
  }

  // ---- Once ----
  startOnce(key, startLen) {
    this.onceStack.push({ key, startLen });
  }

  endOnce(buffer) {
    const rec = this.onceStack.pop();
    if (!rec) return buffer;

    const content = buffer.slice(rec.startLen);
    const originalBuffer = buffer.slice(0, rec.startLen);

    const k = (rec.key != null) ? String(rec.key) : content;

    if (this.onceSet.has(k)) return originalBuffer;
    this.onceSet.add(k);
    return originalBuffer + content;
  }

    // ---- DocsCode ----
  startDocsCode(args, startLen) {
    const arr = Array.isArray(args) ? args : [];
    const rec = {
      startLen: (typeof startLen === 'number' && startLen >= 0) ? startLen : 0,
      lang: 'rawpress',
      file: '',
      opts: null,
    };

    // Signature options:
    // 1) @docscode({ lang, file, ln, wrap, hl, theme, picker, start, attrs: {...} })
    if (arr.length === 1 && arr[0] && typeof arr[0] === 'object' && !Array.isArray(arr[0])) {
      const o = arr[0];
      rec.lang = o.lang ?? o.language ?? rec.lang;
      rec.file = o.file ?? o.filename ?? o.title ?? '';
      rec.opts = o;

    } else {
      // 2) @docscode(lang?, file?, opts?)
      if (arr[0] != null) rec.lang = arr[0];
      if (arr[1] != null && (typeof arr[1] !== 'object' || Array.isArray(arr[1]))) rec.file = arr[1];
      if (arr[1] && typeof arr[1] === 'object' && !Array.isArray(arr[1])) rec.opts = arr[1];
      else if (arr[2] && typeof arr[2] === 'object' && !Array.isArray(arr[2])) rec.opts = arr[2];
    }

    rec.lang = String(rec.lang ?? 'rawpress').trim() || 'rawpress';
    rec.file = (rec.file != null) ? String(rec.file) : '';

    this.docsCodeStack.push(rec);
  }




    async endDocsCode(buffer) {
    const rec = this.docsCodeStack.pop();
    if (!rec) return buffer;

    const startLen = (rec.startLen != null) ? rec.startLen : 0;


        let content = buffer.slice(startLen);
    const originalBuffer = buffer.slice(0, startLen);

    content = __rn_docscode_dedent(content).trim();

    const opts = (rec.opts && typeof rec.opts === 'object') ? rec.opts : null;

 

    // Reserved attrs for <docs-code>
       // Reserved attrs for <docs-code> (support aliases across both render paths)
    const theme =
      opts?.theme ??
      opts?.themeName ??
      opts?.themename ??
      opts?.['theme-name'];

    const font = opts?.font ?? opts?.fontStack;

    const hl =
      opts?.hl ??
      opts?.highlight ??
      opts?.highlightLines ??
      opts?.['highlight-lines'];

    const startLineRaw =
      opts?.start ??
      opts?.startLine ??
      opts?.startline ??
      opts?.['start-line'];

    const picker = opts?.picker ?? opts?.themePicker ?? opts?.['theme-picker'];
    const wrap = opts?.wrap ?? opts?.wrapLines ?? opts?.wordWrap;

    const ln =
      opts?.ln ??
      opts?.lineNumbers ??
      opts?.linenumbers ??
      opts?.['line-numbers'];

    // Optional: SSR-highlight the fallback HTML (no JS needed)
    const ssrHighlight = !!(opts?.ssrHighlight ?? opts?.ssr);


    let attrs = ` lang="${escape(rec.lang)}"`;
    if (rec.file) attrs += ` file="${escape(rec.file)}"`;

    if (theme) attrs += ` theme="${escape(theme)}"`;
    if (font) attrs += ` font="${escape(font)}"`;
    if (hl) attrs += ` hl="${escape(hl)}"`;
    if (startLineRaw != null && startLineRaw !== '' && startLineRaw !== false) attrs += ` start="${escape(startLineRaw)}"`;
    if (picker) attrs += ` picker`;
    if (wrap) attrs += ` wrap`;
    if (ln) attrs += ` ln`;
    if (ssrHighlight) attrs += ` ssr`;

    // Optional extra attrs via opts.attrs (sanitized)
       // Optional extra attrs via opts.attrs / opts.attributes (sanitized)
    const extra = opts?.attrs ?? opts?.attributes;
    if (extra && typeof extra === 'object') {
      for (const k of Object.keys(extra)) {
        if (!/^[a-zA-Z0-9:_-]+$/.test(k)) continue;

        const kl = String(k).toLowerCase();

        // prevent collisions with reserved/core attributes (including aliases)
        if (
          kl === 'lang' ||
          kl === 'file' ||
          kl === 'title' ||

          kl === 'theme' ||
          kl === 'theme-name' ||
          kl === 'themename' ||

          kl === 'font' ||

          kl === 'hl' ||
          kl === 'highlight' ||
          kl === 'highlight-lines' ||

          kl === 'start' ||
          kl === 'start-line' ||
          kl === 'startline' ||

          kl === 'picker' ||
          kl === 'wrap' ||

          kl === 'ln' ||
          kl === 'line-numbers' ||
          kl === 'linenumbers' ||

          kl === 'ssr' ||
          kl === 'ssr-highlight' ||
          kl === 'ssrhighlight'
        ) continue;


        const v = extra[k];
        if (v === undefined || v === null || v === false) continue;
        if (v === true) attrs += ` ${k}`;
        else attrs += ` ${k}="${escape(v)}"`;
      }
    }

    // Default SSR fallback: visible before the custom element upgrades
    let fallback = `<pre><code>${escape(content)}</code></pre>`;

    // Optional SSR highlight path
    if (ssrHighlight) {
      try {
        const startLine = __rn_docscode_toPosInt(startLineRaw, 1);

        let highlightLines = __rn_docscode_parseLineSpec(hl);
        if (highlightLines && highlightLines.size && startLine > 1) {
          const shifted = new Set();
          for (const n of highlightLines) shifted.add(n + (startLine - 1));
          highlightLines = shifted;
        }

        const wrapLines = !!ln || (highlightLines && highlightLines.size > 0);

        const { highlight, themes } = await __rn_docscode_loadHighlighter();

        const themeName = (theme != null) ? String(theme) : 'vs-modern';
        const t = (themes && themes[themeName]) || (themes && themes['vs-modern']) || (themes && themes['vs-dark']) || null;
        const colors = t?.colors || {};

        const pick = (k, fb) => (colors && colors[k]) ? colors[k] : fb;

        const fontStack = (font != null && String(font).trim())
          ? String(font)
          : (t?.font || '');

        const preStyle = [
          fontStack ? `--rp-font:${fontStack}` : '',
          `--rp-bg:${pick('bg', '#1e1e1e')}`,
          `--rp-border:${pick('border', '#454545')}`,
          `--rp-text:${pick('text', '#d4d4d4')}`,

          `--rp-c-comment:${pick('comment', '#6a9955')}`,
          `--rp-c-string:${pick('string', '#ce9178')}`,
          `--rp-c-keyword:${pick('keyword', '#569cd6')}`,
          `--rp-c-variable:${pick('variable', '#9cdcfe')}`,
          `--rp-c-func:${pick('func', '#dcdcaa')}`,
          `--rp-c-class:${pick('class', '#4ec9b0')}`,
          `--rp-c-property:${pick('property', '#9cdcfe')}`,
          `--rp-c-constant:${pick('constant', '#4fc1ff')}`,
          `--rp-c-boolean:${pick('boolean', '#569cd6')}`,
          `--rp-c-number:${pick('number', '#b5cea8')}`,
          `--rp-c-operator:${pick('operator', '#d4d4d4')}`,
          `--rp-c-punctuation:${pick('punctuation', '#d4d4d4')}`,

          `--rp-c-tag:${pick('tag', '#569cd6')}`,
          `--rp-c-attr:${pick('attr', '#9cdcfe')}`,

          `--rp-c-directive:${pick('directive', '#c586c0')}`,
          `--rp-c-echo:${pick('echo', '#dcdcaa')}`,
          `--rp-c-live:${pick('live', '#4ec9b0')}`,

          `--rp-c-linenumber:${pick('lineNumber', 'rgba(255,255,255,0.35)')}`,
          `--rp-line-hl-bg:${pick('lineHighlight', 'rgba(255,255,255,0.05)')}`,
        ].filter(Boolean).join(';');

        const highlighted = highlight(content, rec.lang, {
          wrapLines,
          startLine,
          highlightLines: highlightLines && highlightLines.size ? highlightLines : undefined,
        });

        let ssrCssOnce = '';
        if (this.onceSet && !this.onceSet.has(__RN_DOCSCODE_SSR_STYLE_KEY)) {
          this.onceSet.add(__RN_DOCSCODE_SSR_STYLE_KEY);
          ssrCssOnce = `<style>${__RN_DOCSCODE_SSR_CSS}</style>`;
        }

        fallback = `${ssrCssOnce}<pre style="${escape(preStyle)}"><code>${highlighted}</code></pre>`;
      } catch (_) {
        // If SSR highlighting fails for any reason, keep the plain fallback
      }
    }

    // Payload for DocsCode: safe <script type="text/plain">
    const scriptSafe = content.replace(/<\/script/gi, '<\\/script');

    return `${originalBuffer}<docs-code${attrs}>${fallback}<script type="text/plain">${scriptSafe}</script></docs-code>`;
  }



  // ---- Utilities ----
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



    // Normalize class values for Blade-ish @class([...]) sugar.
  classList(value) {
    return __rn_classListNormalize(value);
  }


    // Normalize style values for Blade-ish @style([...]) sugar.
  // Supports: string | array (nested) | object { cssProp: value }
  styleList(value) {
    return __rn_normStyle(value);
  }



  csrfToken() {
    const t = this.baseData.csrfToken ?? this.baseData._csrf ?? this.baseData.csrf ?? '';
    return (typeof t === 'function') ? (t() ?? '') : (t ?? '');
  }

  csrfField() {
    const t = this.csrfToken();
    if (!t) return '';
    return `<input type="hidden" name="_token" value="${escape(t)}">`;
  }

  methodField(method) {
    const m = String(method ?? '').toUpperCase();
    if (!m) return '';
    return `<input type="hidden" name="_method" value="${escape(m)}">`;
  }

  isEmpty(v) {
    if (v == null) return true;
    if (Array.isArray(v) || typeof v === 'string') return v.length === 0;
    if (typeof v === 'object') return Object.keys(v).length === 0;
    return false;
  }

  startForelse(items) {
    if (!items) return { items: [], hasAny: false };
    if (Array.isArray(items)) return { items, hasAny: items.length > 0 };
    if (typeof items[Symbol.iterator] === 'function') {
      const arr = Array.from(items);
      return { items: arr, hasAny: arr.length > 0 };
    }
    if (typeof items === 'object') {
      const arr = Object.values(items);
      return { items: arr, hasAny: arr.length > 0 };
    }
    return { items: [], hasAny: false };
  }

 


    // ---- Components ----
  startComponent(name, props = {}, startLen) {
    // Back-compat: old compiled templates could call startComponent(name, _out.length)
    if (startLen === undefined && typeof props === 'number') {
      startLen = props;
      props = {};
    }

    if (typeof startLen !== 'number' || !Number.isFinite(startLen) || startLen < 0) {
      startLen = 0;
    }

    if (!props || typeof props !== 'object') props = {};

    this.componentStack.push({
      name,
      props,
      startLen,
      slots: Object.create(null)
    });
  }

  async endComponent(buffer) {
    const comp = this.componentStack.pop();
    if (!comp) return buffer;

    const startLen = (typeof comp.startLen === 'number' && Number.isFinite(comp.startLen) && comp.startLen >= 0)
      ? comp.startLen
      : 0;

    const defaultContent = buffer.slice(startLen);
    const originalBuffer = buffer.slice(0, startLen);

    // Prototype chain keeps baseData lookups fast
    const compData = Object.create(this.baseData);

    // Props
    const propsObj = (comp.props && typeof comp.props === 'object') ? comp.props : null;
    if (propsObj) Object.assign(compData, propsObj);

    // Blade-like $attributes (initially contains ALL passed keys; @props(...) forgets declared ones)
    const __rn_attrs = new AttributesBag(propsObj);
    compData.attributes = __rn_attrs;
    compData.$attributes = __rn_attrs;

    // Named slots (and Blade-ish $name convenience)
    const slotsObj = (comp.slots && typeof comp.slots === 'object') ? comp.slots : Object.create(null);
    // Strict slot mode (component must define allowedSlots array)
if (compData.strictSlots === true && Array.isArray(compData.allowedSlots)) {
  for (const provided of Object.keys(slotsObj)) {
    if (!compData.allowedSlots.includes(provided)) {
      throw new Error(
        `[RawNodeView] Unknown slot "${provided}" passed to component "${comp.name}".`
      );
    }
  }
}

    for (const k of Object.keys(slotsObj)) {
      const v = slotsObj[k];
      compData[k] = v;
      compData[`$${k}`] = v;
    }


    // Auto-inject $hasSlotName booleans (e.g., $hasTitle)
for (const k of Object.keys(slotsObj)) {
  const v = slotsObj[k];
  const has = v != null && v !== '';
  const flagName = `$has${k.charAt(0).toUpperCase()}${k.slice(1)}`;
  compData[flagName] = has;
}



    

    const slot = defaultContent.trim();
    compData.slot = slot;
    compData.$slot = slot;

   compData.$slots = slotsObj;


// $slots.has(name)
compData.$slots.has = function(name) {
  const key = String(name ?? '');
  const v = slotsObj[key];
  return v != null && v !== '';
};


// Slot render cache (per component render cycle)
const __slotRenderCache = Object.create(null);

compData.$slots.render = function(name) {
  const key = String(name ?? '');
  if (__slotRenderCache[key] !== undefined) {
    return __slotRenderCache[key];
  }
  const v = slotsObj[key];
  const result = (v != null && v !== '') ? v : '';
  __slotRenderCache[key] = result;
  return result;
};


// $slots.any()
compData.$slots.any = function() {
  return Object.keys(slotsObj).some(k => 
    slotsObj[k] != null && slotsObj[k] !== ''
  );
};

// Slot fallthrough chain: $slots.fallthrough('a','b','c')
compData.$slots.fallthrough = function(...names) {
  for (const n of names) {
    const key = String(n ?? '');
    const v = slotsObj[key];
    if (v != null && v !== '') return v;
  }
  return '';
};


// Slot forwarding helper: $slots.forward()
// compData.$slots.forward = function() {
//   return slotsObj;
// };

compData.$slots.forward = function(options = null) {
  if (!options) return slotsObj;

  const out = Object.create(null);
  const keys = Object.keys(slotsObj);

  if (options.only && Array.isArray(options.only)) {
    for (const k of options.only) {
      if (slotsObj[k] != null) out[k] = slotsObj[k];
    }
    return out;
  }

  if (options.except && Array.isArray(options.except)) {
    for (const k of keys) {
      if (!options.except.includes(k) && slotsObj[k] != null) {
        out[k] = slotsObj[k];
      }
    }
    return out;
  }

  return slotsObj;
};




    compData.$sys = this;

    // ---------------------------------------------------------
// Slot inheritance (pass unused parent slots to child)
// ---------------------------------------------------------
if (this.componentStack.length > 0) {
  const parentFrame = this.componentStack[this.componentStack.length - 1];

  if (parentFrame && parentFrame.slots) {
    for (const key of Object.keys(parentFrame.slots)) {
      if (!slotsObj[key]) {
        slotsObj[key] = parentFrame.slots[key];
      }
    }
  }
}


    const compFn = await this.loadView(comp.name);
    const renderedHtml = await compFn(compData, escape);

    return originalBuffer + renderedHtml;
  }

  startSlot(name, startLen) {
    this.componentStack.push({
      isSlot: true,
      name: String(name ?? ''),
      startLen
    });
  }

  endSlot(buffer) {
    const slot = this.componentStack.pop();
    if (!slot || !slot.isSlot) return buffer;

    const startLen = (typeof slot.startLen === 'number' && Number.isFinite(slot.startLen) && slot.startLen >= 0)
      ? slot.startLen
      : 0;

    const content = buffer.slice(startLen);
    const originalBuffer = buffer.slice(0, startLen);

    const parent = this.componentStack[this.componentStack.length - 1];
    if (parent && parent.slots) parent.slots[slot.name] = content.trim();

    return originalBuffer;
  }


  async renderComponent(name, props = {}, slots = {}, slotHtml = '') {
    const componentSlots = Object.create(null);

    if (slots && typeof slots === 'object') {
      for (const key of Object.keys(slots)) {
        const value = slots[key];
        if (value !== undefined && value !== null) {
          componentSlots[key] = String(value);
        }
      }
    }

    const defaultSlot = slotHtml != null && slotHtml !== ''
      ? String(slotHtml)
      : (componentSlots.default != null ? String(componentSlots.default) : '');

    if (defaultSlot && componentSlots.default == null) {
      componentSlots.default = defaultSlot;
    }

    this.componentStack.push({
      name,
      props: props && typeof props === 'object' ? props : {},
      startLen: 0,
      slots: componentSlots,
    });

    return await this.endComponent(defaultSlot);
  }


 
  // ---- Includes ----
  _createIncludeData(pData = null) {
    const d = Object.create(this.baseData);
    if (pData && typeof pData === 'object') Object.assign(d, pData);
    d.$sys = this;
    return d;
  }

  _createMarkdownData(pData = null) {
    const d = {
      ...(this.baseData && typeof this.baseData === 'object' ? this.baseData : {}),
    };

    if (pData && typeof pData === 'object') Object.assign(d, pData);
    return d;
  }

  _normalizeMarkdownOptions(options = null) {
    return (options && typeof options === 'object' && !Array.isArray(options))
      ? { ...options }
      : {};
  }

  _createMarkdownComponentRenderer(options = null) {
    if (options && options.components === false) return null;

    return async ({ name, props = {}, slot = '', slots = {} } = {}) => {
      if (!name) return '';
      return await this.renderComponent(name, props, slots, slot);
    };
  }

  async include(name, pData = null) {
    this.includeStack.push(String(name ?? ''));
    try {
      const fn = await this.loadView(name);
      const d = this._createIncludeData(pData);
      return await fn(d, escape);
    } finally {
      this.includeStack.pop();
    }
  }

  async includeIf(name, pData = null) {
    try {
      return await this.include(name, pData);
    } catch (err) {
      if (err && err.code === 'ENOENT') return '';
      throw err;
    }
  }

  async includeWhen(cond, name, pData = null) {
    return cond ? await this.include(name, pData) : '';
  }

  async includeUnless(cond, name, pData = null) {
    return !cond ? await this.include(name, pData) : '';
  }

  async includeFirst(names, pData = null) {
    if (!names) return '';
    const list = Array.isArray(names) ? names : [names];
    for (const n of list) {
      try {
        return await this.include(n, pData);
      } catch (err) {
        if (err && err.code === 'ENOENT') continue;
        throw err;
      }
    }
    return '';
  }

  async compileMarkdown(name, pData = null, options = null) {
    const data = this._createMarkdownData(pData);
    const markdownOptions = this._normalizeMarkdownOptions(options);

    if (markdownOptions.components !== false && typeof markdownOptions.renderComponent !== 'function') {
      const renderer = this._createMarkdownComponentRenderer(markdownOptions);
      if (renderer) markdownOptions.renderComponent = renderer;
    }

    return await compileMarkdownView(name, this.rootDir, data, markdownOptions);
  }

  async includeMarkdown(name, pData = null, options = null) {
    const compiled = await this.compileMarkdown(name, pData, options);
    return compiled.html;
  }

  async includeMarkdownIf(name, pData = null, options = null) {
    try {
      return await this.includeMarkdown(name, pData, options);
    } catch (err) {
      if (err && err.code === 'ENOENT') return '';
      throw err;
    }
  }

  async includeMarkdownWhen(cond, name, pData = null, options = null) {
    return cond ? await this.includeMarkdown(name, pData, options) : '';
  }

  async includeMarkdownUnless(cond, name, pData = null, options = null) {
    return !cond ? await this.includeMarkdown(name, pData, options) : '';
  }

  async includeMarkdownFirst(names, pData = null, options = null) {
    if (!names) return '';
    const list = Array.isArray(names) ? names : [names];
    for (const n of list) {
      try {
        return await this.includeMarkdown(n, pData, options);
      } catch (err) {
        if (err && err.code === 'ENOENT') continue;
        throw err;
      }
    }
    return '';
  }

  async each(view, items, as = 'item', emptyView = null, extra = null) {
    let hadAny = false;
    let out = '';

    if (items) {
      if (Array.isArray(items)) {
        if (items.length) hadAny = true;
        for (const it of items) {
          const locals = Object.create(null);
          locals[as] = it;
          if (extra && typeof extra === 'object') Object.assign(locals, extra);
          out += await this.include(view, locals);
        }
      } else if (typeof items[Symbol.iterator] === 'function') {
        for (const it of items) {
          hadAny = true;
          const locals = Object.create(null);
          locals[as] = it;
          if (extra && typeof extra === 'object') Object.assign(locals, extra);
          out += await this.include(view, locals);
        }
      } else if (typeof items === 'object') {
        const keys = Object.keys(items);
        if (keys.length) hadAny = true;
        for (const k of keys) {
          const locals = Object.create(null);
          locals[as] = items[k];
          locals.key = k;
          if (extra && typeof extra === 'object') Object.assign(locals, extra);
          out += await this.include(view, locals);
        }
      }
    }

    if (!hadAny && emptyView) {
      out += await this.include(emptyView, (extra && typeof extra === 'object') ? extra : null);
    }

    return out;
  }
}

const normalizeViewCompiler = (raw) => {
  const s = String(raw || "").trim();
  if (s === "legacy") return "legacy";
  if (s.startsWith("ir")) return "ir"; // accepts: ir, ir-dom, ir-ssr, etc.
  return "ir";
};

function __rn_isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function __rn_asArray(value) {
  if (value == null) return [];
  return Array.isArray(value) ? value : [value];
}

function __rn_patternToRegExp(pattern) {
  const source = String(pattern ?? '*')
    .replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0000')
    .replace(/\*/g, '[^.]*')
    .replace(/\u0000/g, '.*');
  return new RegExp(`^${source}$`);
}

function __rn_matchesViewPattern(pattern, viewName) {
  if (typeof pattern === 'function') return !!pattern(viewName);
  if (pattern instanceof RegExp) return pattern.test(String(viewName));
  const patterns = __rn_asArray(pattern);
  if (!patterns.length) return false;

  for (const entry of patterns) {
    if (entry === '*' || entry === viewName) return true;
    if (String(entry).includes('*') && __rn_patternToRegExp(entry).test(String(viewName))) return true;
  }

  return false;
}

async function __rn_mergeCallbackData(current, next) {
  if (next == null) return current;
  if (typeof next === 'function') return __rn_mergeCallbackData(current, await next(current));
  if (__rn_isPlainObject(next)) return { ...current, ...next };
  return current;
}

async function __rn_writeWithBackpressure(writer, chunk) {
  if (!writer || chunk == null || chunk === '') return;
  if (typeof writer.write !== 'function') throw new Error('[RawView.stream] writer.write() is required.');
  const ok = writer.write(chunk);
  if (ok === false && typeof writer.once === 'function') {
    await new Promise((resolve) => writer.once('drain', resolve));
  }
}


/**
 * The Public API for RawNode View.
 */
class RawView {
  constructor(options = {}) {
    if (!options.root) {
      throw new Error('[RawView] "root" option is required.');
    }

    this.options = options;
    this.app = options.app || null;
    this.root = options.root;

    const helperBag = (map = {}) => this.helpersMap(map);
    Object.assign(helperBag, {
      is_array: Array.isArray,
      ...(options.helpers && typeof options.helpers === 'object' ? options.helpers : {}),
    });
    this.helpers = helperBag;

    this.shared = Object.assign(Object.create(null), options.shared || {});
    this.composers = [];
    this.creators = [];

    this.compiler = options.compiler || process.env.RAWNODE_VIEW_COMPILER || 'ir';
    this.hydrate = !!(options.hydrate || process.env.RAWNODE_VIEW_HYDRATE);

    this.Cache = RawNodeCache;
    this.cache = new RawNodeCache(options.cache || { maxItems: 1000 });
    // Use the configured instance cache for compiled templates, components, and
    // layouts. The loader's small legacy fallback remains available only for
    // direct standalone load() calls that do not belong to a RawView instance.
    this._unregisterTemplateCache = registerViewCache(this.cache);

    this.events = options.events || this._safeResolve('events', null);
    this.logger = options.logger || this._safeResolve('logger', null);

    this.security = options.security instanceof ViewSecurityPolicy
      ? options.security
      : new ViewSecurityPolicy(options.security || {});

    this.markdownPipeline = options.markdownPipeline instanceof MarkdownPipeline
      ? options.markdownPipeline
      : new MarkdownPipeline(options.markdown || {});

    this.resolver = options.resolver instanceof ViewResolver
      ? options.resolver
      : new ViewResolver({
          root: this.root,
          namespaces: options.namespaces || options.namespace || null,
          themes: options.themes || options.themeRoots || null,
          tenants: options.tenants || options.tenantRoots || null,
          theme: options.theme || null,
          tenant: options.tenant || null,
          allowAbsolutePaths: options.allowAbsolutePaths !== false,
          strictRoot: options.strictRoot !== false,
        });

    this.profiler = options.profiler instanceof ViewProfiler
      ? options.profiler
      : new ViewProfiler({
          enabled: options.observability !== false,
          ...(options.observability && typeof options.observability === 'object' ? options.observability : {}),
          events: this.events,
          logger: this.logger,
        });

    this.manifest = null;
    if (options.manifest instanceof ViewManifest) {
      this.manifest = options.manifest;
    } else if (options.manifest && typeof options.manifest === 'object') {
      this.manifest = new ViewManifest(options.manifest, { root: this.root });
    }

    this.cacheManager = new ViewCacheManager({
      view: this,
      RawNodeCache,
      clearViewCaches,
      load,
      instanceCache: this.cache,
      manifest: this.manifest,
    });

    this.docsResolver = (typeof options.docsResolver === 'function') ? options.docsResolver : null;

    this._registerBuiltInSecurityHelpers();

    if (options.shared) this.share(options.shared);
    if (options.directives && typeof options.directives === 'object') this.directives(options.directives);
    if (Array.isArray(options.composers)) {
      for (const entry of options.composers) this.composer(entry.pattern || entry.view || '*', entry.callback || entry.fn, entry);
    }
    if (Array.isArray(options.creators)) {
      for (const entry of options.creators) this.creator(entry.pattern || entry.view || '*', entry.callback || entry.fn, entry);
    }

    if (options.watch) {
      enableWatchMode(this.root).catch((err) => this.logger?.warn?.('[rawnode-view] watch mode failed', err));
    }
  }

  _safeResolve(key, fallback = null) {
    try {
      if (this.app && typeof this.app.resolve === 'function') return this.app.resolve(key);
    } catch {
      // optional binding
    }
    return fallback;
  }

  _emit(name, payload = {}) {
    try {
      if (this.events && typeof this.events.dispatch === 'function') this.events.dispatch(name, payload);
      else if (this.events && typeof this.events.emit === 'function') this.events.emit(name, payload);
    } catch {
      // view events must never break rendering
    }
  }

  _registerBuiltInSecurityHelpers() {
    Object.assign(this.helpers, this.security.helpers());

    this.helpers.island = (name, options = {}) => {
      const opts = options && typeof options === 'object' ? options : {};
      const hydrate = opts.hydrate || opts.mode || 'load';
      const props = opts.props || {};
      const fallback = opts.fallback || opts.html || '';
      const json = JSON.stringify(props)
        .replace(/</g, '\u003c')
        .replace(/>/g, '\u003e')
        .replace(/&/g, '\u0026');

      return this.security.trusted(
        `<div data-rn-island="${escape(name)}" data-rn-hydrate="${escape(hydrate)}" data-rn-props="${escape(json)}">${fallback}</div>`
      );
    };
  }

  setDocsResolver(resolver) {
    this.docsResolver = (typeof resolver === 'function') ? resolver : null;
    return this;
  }

  docsResolver(resolver) {
    return this.setDocsResolver(resolver);
  }

  directive(name, callback) {
    registerDirective(name, callback);
    return this;
  }

  directives(map = {}) {
    for (const [name, callback] of Object.entries(map || {})) this.directive(name, callback);
    return this;
  }

  helper(name, fn) {
    if (typeof name === 'object' && name !== null) return this.helpersMap(name);
    this.helpers[name] = fn;
    return this;
  }

  helpersMap(map = {}) {
    for (const [name, fn] of Object.entries(map || {})) this.helpers[name] = fn;
    return this;
  }

  helpers(map = {}) {
    return this.helpersMap(map);
  }

  share(key, value) {
    if (key && typeof key === 'object') {
      Object.assign(this.shared, key);
      return this;
    }
    if (typeof key === 'string') {
      this.shared[key] = value;
      return this;
    }
    throw new Error('[RawView.share] use share(object) or share(key, value).');
  }

  composer(pattern, callback, options = {}) {
    if (typeof callback !== 'function') throw new Error('[RawView.composer] callback must be a function.');
    this.composers.push({ pattern, callback, priority: options.priority ?? 0 });
    this.composers.sort((a, b) => a.priority - b.priority);
    return this;
  }

  creator(pattern, callback, options = {}) {
    if (typeof callback !== 'function') throw new Error('[RawView.creator] callback must be a function.');
    this.creators.push({ pattern, callback, priority: options.priority ?? 0 });
    this.creators.sort((a, b) => a.priority - b.priority);
    return this;
  }

  namespace(name, root) {
    this.resolver.namespace(name, root);
    return this;
  }

  theme(name, root = undefined) {
    this.resolver.theme(name, root);
    return this;
  }

  tenant(name, root = undefined) {
    this.resolver.tenant(name, root);
    return this;
  }

  useManifest(manifest) {
    this.manifest = manifest instanceof ViewManifest ? manifest : new ViewManifest(manifest, { root: this.root });
    this.cacheManager.manifest = this.manifest;
    return this;
  }

  markdownExtension(name, extension = true) {
    this.markdownPipeline.extension(name, extension);
    return this;
  }

  markdownTransform(stage, fn) {
    this.markdownPipeline.transform(stage, fn);
    return this;
  }

  metrics() {
    return this.profiler.snapshot();
  }

  prometheus() {
    return this.profiler.prometheus();
  }

  async _runViewCallbacks(kind, entries, viewName, data, renderOpts = null) {
    let current = data && typeof data === 'object' ? { ...data } : {};
    for (const entry of entries) {
      if (!entry || !__rn_matchesViewPattern(entry.pattern, viewName)) continue;
      const out = await entry.callback({
        app: this.app,
        view: this,
        viewName,
        data: current,
        options: renderOpts || {},
        kind,
      });
      current = await __rn_mergeCallbackData(current, out);
    }
    return current;
  }

  async _resolveViewName(viewName, renderOpts = null) {
    if (!this.resolver || typeof this.resolver.resolve !== 'function') return viewName;
    return await this.resolver.resolve(viewName, renderOpts || {});
  }

  async _loadView(originalName, resolvedName, loadOpts) {
    if (this.manifest) {
      const manifestHit = await this.manifest.load(originalName, loadOpts)
        || await this.manifest.load(resolvedName, loadOpts);
      if (manifestHit) return manifestHit;
    }
    return await load(resolvedName, this.root, loadOpts);
  }


  /**
   * Render SSR HTML. Optional renderOpts can override compiler/hydrate per render.
   * renderOpts:
   *  - compiler: "legacy" | "ir"
   *  - hydrate: boolean
   */

    async render(viewName, data = {}, renderOpts = null) {
    const opts = renderOpts && typeof renderOpts === 'object' ? renderOpts : {};
    const compiler = opts.compiler || this.compiler;
    const hydrate = (opts.hydrate !== undefined) ? !!opts.hydrate : this.hydrate;
    const loadOpts = {
      compiler,
      target: 'ssr',
      hydrate,
      tenant: opts.tenant,
      theme: opts.theme,
      locale: opts.locale,
      templateCache: this.cache,
    };

    const span = this.profiler.start('render', { viewName, compiler, hydrate });

    try {
      let composedData = {
        ...this.shared,
        ...(data && typeof data === 'object' && !Array.isArray(data) ? data : {}),
      };

      let phaseStartedAt = performance.now();
      composedData = await this._runViewCallbacks('creator', this.creators, viewName, composedData, opts);
      composedData = await this._runViewCallbacks('composer', this.composers, viewName, composedData, opts);
      const composeMS = performance.now() - phaseStartedAt;

      const baseData = {
        ...this.helpers,
        ...this.security.helpers(),
        ...composedData,
      };

      const runtime = {
        view: this,
        resolver: this.resolver,
        profiler: this.profiler,
        security: this.security,
      };

      const context = new RenderContext(baseData, this.root, loadOpts, runtime);
      phaseStartedAt = performance.now();
      const resolvedViewName = await this._resolveViewName(viewName, loadOpts);
      const childFn = await this._loadView(viewName, resolvedViewName, loadOpts);
      const childLoadMS = performance.now() - phaseStartedAt;

      const runData = Object.create(baseData);
      runData.$sys = context;

      phaseStartedAt = performance.now();
      let output = await childFn(runData, escape);
      const childRenderMS = performance.now() - phaseStartedAt;

      let layoutLoadMS = 0;
      let layoutRenderMS = 0;
      if (context.layout) {
        context.phase = 'parent';
        phaseStartedAt = performance.now();
        const resolvedLayout = await this._resolveViewName(context.layout, loadOpts);
        const parentFn = await this._loadView(context.layout, resolvedLayout, loadOpts);
        layoutLoadMS = performance.now() - phaseStartedAt;
        phaseStartedAt = performance.now();
        output = await parentFn(runData, escape);
        layoutRenderMS = performance.now() - phaseStartedAt;
      }

      this.profiler.finish(span, {
        bytes: Buffer.byteLength(String(output || '')),
        composeMS,
        childLoadMS,
        childRenderMS,
        layoutLoadMS,
        layoutRenderMS,
        compiledCacheItems: Number(this.cache?.store?.map?.size ?? this.cache?.store?.size ?? 0),
      });
      return output;
    } catch (err) {
      this.profiler.error(span, err);
      const filePath = await this._resolveViewName(viewName, loadOpts).catch(() => null);
      throw await RawViewError.from(err, {
        viewName,
        filePath,
        operation: 'render',
        compiler,
        target: 'ssr',
        hydrate,
      });
    }
  }



    async compileMarkdown(viewName, data = {}, options = {}) {
    const baseData = {
      ...this.helpers,
      ...this.security.helpers(),
      ...this.shared,
      ...(data && typeof data === 'object' && !Array.isArray(data) ? data : {}),
    };

    const markdownOptions = (options && typeof options === 'object' && !Array.isArray(options))
      ? { ...options }
      : {};

    if (!markdownOptions.pipeline && this.markdownPipeline) {
      markdownOptions.pipeline = this.markdownPipeline;
    }

    if (markdownOptions.components !== false && typeof markdownOptions.renderComponent !== 'function') {
      const renderOpts = markdownOptions.componentRenderOpts || markdownOptions.layoutRenderOpts || null;
      const compiler = renderOpts?.compiler || this.compiler;
      const hydrate = (renderOpts?.hydrate !== undefined) ? !!renderOpts.hydrate : this.hydrate;
      const context = new RenderContext(baseData, this.root, {
        compiler,
        target: 'ssr',
        hydrate,
        templateCache: this.cache,
      }, { view: this, resolver: this.resolver, profiler: this.profiler, security: this.security });

      markdownOptions.renderComponent = async ({ name, props = {}, slot = '', slots = {} } = {}) => {
        if (!name) return '';
        return await context.renderComponent(name, props, slots, slot);
      };
    }

    return await compileMarkdownView(viewName, this.root, baseData, markdownOptions);
  }

 async markdown(viewName, data = {}, options = {}) {
    const compiled = await this.compileMarkdown(viewName, data, options);
    return compiled.markdown;
  }

  async renderMarkdown(viewName, data = {}, options = {}) {
    const compiled = await this.compileMarkdown(viewName, data, options);
    return compiled.html;
  }

  async includeMarkdown(viewName, data = {}, options = {}) {
    return await this.renderMarkdown(viewName, data, options);
  }

   async renderDocs(viewName, data = {}, options = {}) {
    const hasOwn = (obj, key) => Object.prototype.hasOwnProperty.call(obj, key);

    const mergeClassNames = (...values) => {
      const tokens = [];

      for (const value of values) {
        if (!value) continue;

        const parts = Array.isArray(value)
          ? value.flatMap((entry) => String(entry ?? '').split(/\s+/))
          : String(value).split(/\s+/);

        for (const part of parts) {
          if (!part) continue;
          if (!tokens.includes(part)) tokens.push(part);
        }
      }

      return tokens.join(' ');
    };

    const compiled = await this.compileMarkdown(viewName, data, options);
    const baseData = (data && typeof data === 'object' && !Array.isArray(data)) ? data : Object.create(null);

    let resolvedDocs = null;
    if (typeof this.docsResolver === 'function') {
      resolvedDocs = await this.docsResolver({
        viewName,
        data: baseData,
        compiled,
        options,
        view: this,
      });
    }

    const resolvedLayout = resolvedDocs && hasOwn(resolvedDocs, 'layout')
      ? resolvedDocs.layout
      : undefined;

    const layout = hasOwn(options, 'layout')
      ? options.layout
      : (compiled.meta.layout ?? resolvedLayout ?? 'layouts/docs');

    if (layout === false || layout == null || layout === '') {
      return compiled.html;
    }

    const resolvedMeta = resolvedDocs && resolvedDocs.meta && typeof resolvedDocs.meta === 'object'
      ? resolvedDocs.meta
      : null;

    const mergedMeta = {
      ...(resolvedMeta || {}),
      ...(compiled.meta || {}),
    };

    if (resolvedMeta && compiled.meta && (resolvedMeta.bodyClass || compiled.meta.bodyClass)) {
      mergedMeta.bodyClass = mergeClassNames(resolvedMeta.bodyClass, compiled.meta.bodyClass);
    }

    const resolvedData = (resolvedDocs && typeof resolvedDocs === 'object')
      ? { ...resolvedDocs }
      : Object.create(null);

    delete resolvedData.layout;
    delete resolvedData.meta;

    const title =
      (hasOwn(options, 'title') ? options.title : undefined) ??
      baseData.title ??
      mergedMeta.title ??
      compiled.title ??
      'Documentation';

    const description =
      (hasOwn(options, 'description') ? options.description : undefined) ??
      baseData.description ??
      mergedMeta.description ??
      null;

    return await this.render(layout, {
      ...baseData,
      ...resolvedData,
      meta: mergedMeta,
      doc: compiled,
      content: compiled.html,
      markdown: compiled.markdown,
      toc: compiled.toc,
      title,
      description,
    }, options.layoutRenderOpts ?? null);
  }

  async docs(viewName, data = {}, options = {}) {
    return await this.renderDocs(viewName, data, options);
  }


  /**
   * Returns the compiled DOM module text for a view (IR compiler).
   * You serve this to the browser (ES module).
   */

    async clientModule(viewName, opts = {}) {
    const hasOwn = (o, k) => Object.prototype.hasOwnProperty.call(o, k);

    const preferred = (opts && opts.compiler != null) ? String(opts.compiler) : this.compiler;
    const compiler = (preferred && preferred.startsWith('ir')) ? preferred : 'ir';
    const hydrate = (opts && hasOwn(opts, 'hydrate')) ? !!opts.hydrate : true;
    const loadOpts = {
      compiler,
      target: 'dom',
      hydrate,
      tenant: opts.tenant,
      theme: opts.theme,
      locale: opts.locale,
      templateCache: this.cache,
    };

    const span = this.profiler.start('clientModule', { viewName, compiler, hydrate });

    try {
      const resolvedViewName = await this._resolveViewName(viewName, loadOpts);
      if (this.manifest) {
        const hit = await this.manifest.load(viewName, loadOpts) || await this.manifest.load(resolvedViewName, loadOpts);
        if (hit) {
          this.profiler.finish(span, { manifest: true, bytes: Buffer.byteLength(String(hit || '')) });
          return hit;
        }
      }
      const code = await load(resolvedViewName, this.root, loadOpts);
      this.profiler.finish(span, { manifest: false, bytes: Buffer.byteLength(String(code || '')) });
      return code;
    } catch (err) {
      this.profiler.error(span, err);
      throw await RawViewError.from(err, { viewName, operation: 'clientModule', compiler, target: 'dom', hydrate });
    }
  }

  async *iterate(viewName, data = {}, options = {}) {
    const chunkSize = Math.max(1, Number(options.chunkSize || 64 * 1024));
    const html = await this.render(viewName, data, options.render || options);

    for (let i = 0; i < html.length; i += chunkSize) {
      if (options.signal?.aborted) throw new Error('[RawView.iterate] aborted');
      yield html.slice(i, i + chunkSize);
      if (options.yieldMicrotask !== false) await Promise.resolve();
    }
  }

  async stream(viewName, data = {}, writer = null, options = {}) {
    if (!writer) throw new Error('[RawView.stream] writer is required.');
    for await (const chunk of this.iterate(viewName, data, options)) {
      await __rn_writeWithBackpressure(writer, chunk);
    }
    if (options.end !== false && typeof writer.end === 'function') writer.end();
    return writer;
  }

  async clearCache(options = null) {
    return await this.cacheManager.clear(options || undefined);
  }

  async warm(views = [], options = {}) {
    return await this.cacheManager.warm(views, options);
  }

  async close() {
    try { this._unregisterTemplateCache?.(); } catch {}
    this._unregisterTemplateCache = null;
    try { await this.cache?.close?.(); } catch {}
    return this;
  }

  
}

const View = RawView;

export {
  createExpressEngine,
  rawViewAdapter,
  RawView,
  View,
  ViewResolver,
  ViewSecurityPolicy,
  ViewProfiler,
  ViewCacheManager,
  ViewManifest,
  MarkdownPipeline,
  RawViewError,
  ImportMapManager,
  ImportMapPolicy,
  ImportMapError,
  ImportMapConfigurationError,
  ImportMapSecurityError,
  ImportMapResolutionError,
  resolveImportMapPolicy,
  IMPORT_MAP_PROFILES,
  serializeImportMapForScript,
  isImportMapRenderState,
  ImportMapDoctorCommand,
  ImportMapListCommand,
  ImportMapResolveCommand,
  registerImportMapCommands,
}
export default {
  createExpressEngine,
  rawViewAdapter,
  RawView,
  View,
  ViewResolver,
  ViewSecurityPolicy,
  ViewProfiler,
  ViewCacheManager,
  ViewManifest,
  MarkdownPipeline,
  RawViewError,
  ImportMapManager,
  ImportMapPolicy,
  ImportMapError,
  ImportMapConfigurationError,
  ImportMapSecurityError,
  ImportMapResolutionError,
  resolveImportMapPolicy,
  IMPORT_MAP_PROFILES,
  serializeImportMapForScript,
  isImportMapRenderState,
  ImportMapDoctorCommand,
  ImportMapListCommand,
  ImportMapResolveCommand,
  registerImportMapCommands,
}



export { ViewServiceProvider } from './ViewServiceProvider.js';
export { precompileViews } from './manifest/precompile.js';
export {
  ViewClearCommand,
  ViewWarmCommand,
  ViewPrecompileCommand,
  ViewDoctorCommand,
  registerViewCommands,
} from './console/ViewCommands.js';
export { RawNodeIslands, bootRawNodeIslands } from './runtime/islands.js';

// resources/assets/js/components/DocsCode.js

import { highlight } from '../highlighter/engine.js';
import {
  applyScopeStylesCss,
  getTheme,
  resolveThemeKey,
  themeKeys,
  themes,
} from '../highlighter/themes.js';


function toPositiveInt(v, fallback = 1) {
  const n = parseInt(String(v ?? ''), 10);
  return Number.isFinite(n) && n > 0 ? n : fallback;
}

// Fast deterministic hash (used only to cache highlight output)
function fnv1a32(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const CODE_THEME_STORAGE_KEY = 'rawnode-docs-code-theme';
const DEFAULT_THEME = 'rawnode-auto';

function safeStorageGet(key) {
  try {
    return globalThis.localStorage?.getItem?.(key) || '';
  } catch {
    return '';
  }
}

function safeStorageSet(key, value) {
  try {
    globalThis.localStorage?.setItem?.(key, value);
  } catch {}
}

export default class DocsCode extends HTMLElement {
   static get observedAttributes() {
    return [
      'lang',

      // file/title aliases
      'file',
      'title',

      // theme aliases (HTML lowercases themeName -> themename)
      'theme',
      'theme-name',
      'themename',

      'font',

      // line number aliases (HTML lowercases lineNumbers -> linenumbers)
      'ln',
      'line-numbers',
      'linenumbers',

      'wrap',

      // highlight aliases
      'hl',
      'highlight',
      'highlight-lines',

      // start line aliases (HTML lowercases startLine -> startline)
      'start',
      'start-line',
      'startline',

      'picker',
      'persist-theme',
      'persisttheme',

      // SSR aliases (HTML lowercases ssrHighlight -> ssrhighlight)
      'ssr',
      'ssr-highlight',
      'ssrhighlight',
    ];
  }



   constructor() {
    super();
    this.attachShadow({ mode: 'open' });

    // Cache normalized code + highlight output so theme changes don't re-highlight
    this._code = null;          // normalized code string
    this._codeHash = '';        // hash of normalized code
    this._ssrLightHtml = null;  // highlighted HTML found in light DOM (SSR mode)
    this._ssrKey = null;        // key describing the SSR-highlighted variant
    this._hlCacheKey = null;    // key describing cached highlight output
    this._hlCacheHtml = null;   // cached highlight HTML
  }

  connectedCallback() {
    this.render();
  }

  disconnectedCallback() {
    clearTimeout(this._copyStateTimer);
  }

  attributeChangedCallback() {
    if (this.isConnected) this.render();
  }

  refresh() {
    this._code = null;
    this._codeHash = '';
    this._ssrLightHtml = null;
    this._ssrKey = null;
    this._hlCacheKey = null;
    this._hlCacheHtml = null;

    if (this.isConnected) this.render();
  }

  getCode() {
    if (this._code != null) return this._code;

    const script = this.querySelector('script[type="text/plain"]');
    const fallbackCode = this.querySelector('pre code');

    let rawCode = '';
    let needsEntityDecode = false;

    if (script) {
      // Best path: exact raw source payload emitted by the Markdown/view renderer.
      rawCode = script.textContent || '';
    } else if (fallbackCode) {
      // SDSPA/morph safety path:
      // Some DOM morphers can drop or disturb inert <script type="text/plain"> payloads.
      // When that happens, never use this.innerHTML, because it includes the fallback
      // <pre><code> wrapper and DocsCode would highlight that wrapper as code.
      rawCode = fallbackCode.textContent || '';
    } else {
      // Last-resort legacy path for hand-authored <docs-code> blocks.
      rawCode = this.innerHTML || this.textContent || '';
      needsEntityDecode = true;
    }

    // Undo the view-engine safety transform: </script> -> <\/script>
    if (script) rawCode = rawCode.replace(new RegExp('<\\\\/script', 'gi'), '</script>');

    // Only decode entities when we truly had to read raw innerHTML.
    // textContent from <pre><code> is already decoded by the browser.
    if (needsEntityDecode) {
      const txt = document.createElement('textarea');
      txt.innerHTML = rawCode;
      rawCode = txt.value;
    }

    rawCode = this.dedent(rawCode).trim();

    this._code = rawCode;
    this._codeHash = fnv1a32(rawCode);

    // SSR mode: reuse already-highlighted fallback HTML when available.
    if (
      (this.hasAttribute('ssr') || this.hasAttribute('ssr-highlight') || this.hasAttribute('ssrhighlight')) &&
      !this._ssrLightHtml
    ) {
      if (fallbackCode && fallbackCode.querySelector('[class^="rp-token-"], [class*=" rp-token-"], .rp-line')) {
        this._ssrLightHtml = fallbackCode.innerHTML;
      }
    }

    return rawCode;
  }

  shouldPersistTheme() {
    return this.hasAttribute('persist-theme') || this.hasAttribute('persisttheme');
  }

  requestedThemeName() {
    const explicit =
      this.getAttribute('theme') ||
      this.getAttribute('theme-name') ||
      this.getAttribute('themename') ||
      '';

    if (explicit) return resolveThemeKey(explicit, DEFAULT_THEME);

    if (this.shouldPersistTheme()) {
      const persisted = safeStorageGet(CODE_THEME_STORAGE_KEY);
      if (persisted) return resolveThemeKey(persisted, DEFAULT_THEME);
    }

    const inherited =
      this.closest?.('[data-code-theme]')?.getAttribute?.('data-code-theme') ||
      document.documentElement?.getAttribute?.('data-rn-code-theme') ||
      '';

    return resolveThemeKey(inherited || DEFAULT_THEME, DEFAULT_THEME);
  }

  setThemePreference(themeName) {
    const canonical = resolveThemeKey(themeName, DEFAULT_THEME);
    this.setAttribute('theme', canonical);

    if (this.shouldPersistTheme()) {
      safeStorageSet(CODE_THEME_STORAGE_KEY, canonical);
    }
  }

  render() {

       const lang = (this.getAttribute('lang') || 'rawpress').toLowerCase().trim();

    // file/title aliases
    const file = this.getAttribute('file') || this.getAttribute('title') || '';

    // lineNumbers aliases (HTML lowercases camelCase attrs)
    const showLineNumbers =
      this.hasAttribute('ln') ||
      this.hasAttribute('line-numbers') ||
      this.hasAttribute('linenumbers');

    const wrap = this.hasAttribute('wrap');
    const showThemePicker = this.hasAttribute('picker');

    const themeName = this.requestedThemeName();
    const theme = getTheme(themeName, DEFAULT_THEME);
    const c = theme?.colors || {};
    const fontStack = this.getAttribute('font') || theme?.font || "'Fira Code', monospace";

    this.dataset.theme = themeName;
    this.dataset.scheme = theme?.scheme || 'dark';

    const rawCode = this.getCode();

    //const startAttr = this.getAttribute('start') || this.getAttribute('start-line') || '';
        const startAttr =
      this.getAttribute('start') ||
      this.getAttribute('start-line') ||
      this.getAttribute('startline') ||
      '';

    const startLine = toPositiveInt(startAttr, 1);

    //const hlSpec = this.getAttribute('hl') || this.getAttribute('highlight') || '';
        const hlSpec =
      this.getAttribute('hl') ||
      this.getAttribute('highlight') ||
      this.getAttribute('highlight-lines') ||
      '';

    let highlightLines = this.parseLineSpec(hlSpec);

    // If line numbers start at N, treat "hl" as visible line numbers (shift by N-1)
    if (highlightLines && highlightLines.size && startLine > 1) {
      const shifted = new Set();
      for (const n of highlightLines) shifted.add(n + (startLine - 1));
      highlightLines = shifted;
    }

    const wrapLines = showLineNumbers || (highlightLines && highlightLines.size > 0);

    // Cache key: highlighter output depends on lang + wrapLines + startLine (if wrapping) + hl spec + code
    const hlNorm = String(hlSpec).replace(/\s+/g, '');
    const hlKey = `${lang}|${wrapLines ? 1 : 0}|${wrapLines ? startLine : 1}|${hlNorm}|${this._codeHash || ''}`;

    let highlighted;

    // 1) If we already computed the exact same highlight variant, reuse it
    if (this._hlCacheKey === hlKey && this._hlCacheHtml != null) {
      highlighted = this._hlCacheHtml;

    // 2) If SSR already produced highlighted HTML matching this variant, reuse it once
    } else if (this._ssrLightHtml && (this._ssrKey == null || this._ssrKey === hlKey)) {
      if (this._ssrKey == null) this._ssrKey = hlKey;
      highlighted = this._ssrLightHtml;
      this._hlCacheKey = hlKey;
      this._hlCacheHtml = highlighted;

    // 3) Otherwise compute highlight now
    } else {
      highlighted = highlight(rawCode, lang, {
        wrapLines,
        startLine,
        highlightLines: highlightLines && highlightLines.size ? highlightLines : undefined,
      });
      this._hlCacheKey = hlKey;
      this._hlCacheHtml = highlighted;
    }


    const pick = (key, fallback) => (c && c[key] ? c[key] : fallback);

    const themeVariables = `
      :host {
        --rp-font: ${fontStack};
        --rp-bg: ${pick('bg', '#0b111a')};
        --rp-header: ${pick('header', '#101823')};
        --rp-border: ${pick('border', 'rgba(112,135,156,0.28)')};
        --rp-text: ${pick('text', '#d8dee7')};

        --rp-accent: ${pick('accent', '#69b957')};
        --rp-accent-text: ${pick('accentText', '#08110b')};
        --rp-accent-soft: ${pick('accentSoft', 'rgba(105,185,87,0.12)')};
        --rp-muted: ${pick('muted', '#7f8c9f')};
        --rp-selection: ${pick('selection', 'rgba(105,185,87,0.24)')};
        --rp-focus: ${pick('focus', 'rgba(105,185,87,0.42)')};
        --rp-shadow: ${pick('shadow', 'rgba(0,0,0,0.36)')};
        --rp-button-bg: ${pick('buttonBg', 'rgba(255,255,255,0.025)')};
        --rp-button-hover-bg: ${pick('buttonHoverBg', 'rgba(105,185,87,0.13)')};
        --rp-scrollbar-thumb: ${pick('scrollbarThumb', 'rgba(105,185,87,0.30)')};
        --rp-scrollbar-track: ${pick('scrollbarTrack', 'transparent')};
        --rp-success: ${pick('success', '#7fc466')};
        --rp-danger: ${pick('danger', '#ff7b72')};

        --rp-c-comment: ${pick('comment', '#718578')};
        --rp-c-string: ${pick('string', '#9edb8f')};
        --rp-c-keyword: ${pick('keyword', '#69b957')};
        --rp-c-variable: ${pick('variable', '#d1dae5')};
        --rp-c-func: ${pick('func', pick('function', '#9bcfff'))};
        --rp-c-class: ${pick('class', pick('type', '#78d1bd'))};
        --rp-c-property: ${pick('property', pick('variable', '#b7dca4'))};
        --rp-c-constant: ${pick('constant', pick('number', '#e7c875'))};
        --rp-c-boolean: ${pick('boolean', pick('keyword', '#f2a766'))};
        --rp-c-number: ${pick('number', '#c6a8e8')};
        --rp-c-operator: ${pick('operator', '#9fb0c3')};
        --rp-c-punctuation: ${pick('punctuation', pick('operator', '#8292a4'))};

        --rp-c-tag: ${pick('tag', '#7ccf97')};
        --rp-c-attr: ${pick('attr', '#d7bd73')};

        --rp-c-directive: ${pick('directive', pick('keyword', '#7fc466'))};
        --rp-c-echo: ${pick('echo', pick('func', '#9bcfff'))};
        --rp-c-live: ${pick('live', pick('class', '#78d1bd'))};

        --rp-c-linenumber: ${pick('lineNumber', 'rgba(216,222,231,0.32)')};
        --rp-line-hl-bg: ${pick('lineHighlight', 'rgba(105,185,87,0.12)')};
      }
    `;

    const scopeCss = applyScopeStylesCss(theme, {
      scopedColorsEnabled: theme?.scopedColors,
    });


    const title = file ? file : `${lang.toUpperCase()} Snippet`;
    const themeLabel = theme?.name || themeName;

    const themePickerHtml = showThemePicker ? this.renderThemePicker(themeName) : '';

    if (!this.hasAttribute('role')) this.setAttribute('role', 'region');
    if (!this.hasAttribute('aria-label')) {
      this.setAttribute('aria-label', `Code example: ${title}`);
    }

    this.shadowRoot.innerHTML = `
      <style>
        ${themeVariables}

        :host {
          display: block;
          margin: 1.5rem 0;
          position: relative;
          overflow: hidden;
          box-sizing: border-box;
          color-scheme: ${theme?.scheme || 'dark'};
          color: var(--rp-text);
          background:
            radial-gradient(circle at 12% -20%, var(--rp-accent-soft), transparent 22rem),
            var(--rp-bg);
          border: 1px solid var(--rp-border);
          border-radius: 0.875rem;
          font-family: var(--rp-font);
          box-shadow: 0 0.85rem 2.2rem var(--rp-shadow);
          transition:
            border-color 150ms ease,
            box-shadow 150ms ease,
            transform 150ms ease;
        }

        :host(:focus-within) {
          border-color: var(--rp-accent);
          box-shadow:
            0 0 0 0.2rem var(--rp-focus),
            0 0.85rem 2.2rem var(--rp-shadow);
        }

        *, *::before, *::after {
          box-sizing: border-box;
        }

        ::selection {
          color: var(--rp-text);
          background: var(--rp-selection);
        }

        .header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          min-height: 2.9rem;
          padding: 0.55rem 0.8rem 0.55rem 0.9rem;
          gap: 0.75rem;
          color: var(--rp-text);
          background:
            linear-gradient(90deg, var(--rp-accent-soft), transparent 34%),
            var(--rp-header);
          border-bottom: 1px solid var(--rp-border);
        }

        .title-group {
          display: flex;
          align-items: center;
          gap: 0.6rem;
          min-width: 0;
        }

        .lang-pill {
          flex: 0 0 auto;
          padding: 0.24rem 0.52rem;
          color: var(--rp-accent);
          background: var(--rp-accent-soft);
          border: 1px solid var(--rp-border);
          border-radius: 999px;
          font-family: var(--rp-font);
          font-size: 0.68rem;
          font-weight: 700;
          letter-spacing: 0.08em;
          line-height: 1.2;
          text-transform: uppercase;
          user-select: none;
        }

        .file-name {
          min-width: 0;
          max-width: min(52vw, 42rem);
          overflow: hidden;
          color: var(--rp-text);
          font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          font-size: 0.82rem;
          font-weight: 600;
          line-height: 1.35;
          opacity: 0.92;
          text-overflow: ellipsis;
          white-space: nowrap;
        }

        .right {
          display: flex;
          align-items: center;
          justify-content: flex-end;
          flex: 0 0 auto;
          gap: 0.45rem;
        }

        .theme-label {
          color: var(--rp-muted);
          font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          font-size: 0.72rem;
          line-height: 1;
          user-select: none;
          white-space: nowrap;
        }

        select.theme-picker,
        button.copy {
          min-height: 2rem;
          border: 1px solid var(--rp-border);
          border-radius: 0.55rem;
          outline: none;
          transition:
            border-color 140ms ease,
            background-color 140ms ease,
            color 140ms ease,
            box-shadow 140ms ease,
            transform 140ms ease;
        }

        select.theme-picker {
          max-width: 12rem;
          padding: 0.28rem 1.8rem 0.28rem 0.52rem;
          color: var(--rp-text);
          background: var(--rp-button-bg);
          font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          font-size: 0.74rem;
          cursor: pointer;
        }

        select.theme-picker:focus,
        button.copy:focus-visible {
          border-color: var(--rp-accent);
          box-shadow: 0 0 0 0.2rem var(--rp-focus);
        }

        button.copy {
          padding: 0.32rem 0.62rem;
          color: var(--rp-text);
          background: var(--rp-button-bg);
          font-family: ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
          font-size: 0.78rem;
          font-weight: 600;
          cursor: pointer;
          user-select: none;
        }

        button.copy:hover {
          color: var(--rp-accent);
          background: var(--rp-button-hover-bg);
          border-color: var(--rp-accent);
          transform: translateY(-1px);
        }

        button.copy:active {
          transform: translateY(0);
        }

        button.copy[data-state='success'] {
          color: var(--rp-success);
          border-color: var(--rp-success);
          background: var(--rp-accent-soft);
        }

        button.copy[data-state='error'] {
          color: var(--rp-danger);
          border-color: var(--rp-danger);
        }

        pre {
          margin: 0;
          padding: 1rem 1.05rem 1.1rem;
          overflow: auto;
          color: var(--rp-text);
          background: transparent;
          font-family: var(--rp-font);
          font-size: clamp(0.78rem, 0.76rem + 0.12vw, 0.9rem);
          line-height: 1.72;
          tab-size: 2;
          white-space: pre;
          scrollbar-color: var(--rp-scrollbar-thumb) var(--rp-scrollbar-track);
          scrollbar-width: thin;
        }

        pre::-webkit-scrollbar {
          width: 0.65rem;
          height: 0.65rem;
        }

        pre::-webkit-scrollbar-track {
          background: var(--rp-scrollbar-track);
        }

        pre::-webkit-scrollbar-thumb {
          background: var(--rp-scrollbar-thumb);
          border: 0.15rem solid transparent;
          border-radius: 999px;
          background-clip: padding-box;
        }

        :host([wrap]) pre {
          white-space: pre-wrap;
          overflow-wrap: anywhere;
          word-break: break-word;
        }

        code {
          display: block;
          min-width: max-content;
          color: inherit;
          background: transparent;
          font: inherit;
        }

        :host([wrap]) code {
          min-width: 0;
        }

        .rp-line {
          display: block;
          position: relative;
          min-height: 1.72em;
          padding-inline: 0.28rem;
          border-left: 2px solid transparent;
        }

        .rp-line--hl {
          background: var(--rp-line-hl-bg);
          border-left-color: var(--rp-accent);
          border-radius: 0.35rem;
        }

        :host([ln]) .rp-line,
        :host([line-numbers]) .rp-line,
        :host([linenumbers]) .rp-line {
          padding-left: 4.1em;
        }

        :host([ln]) .rp-line::before,
        :host([line-numbers]) .rp-line::before,
        :host([linenumbers]) .rp-line::before {
          content: attr(data-line);
          position: absolute;
          left: 0;
          width: 3.25em;
          padding-right: 0.8em;
          color: var(--rp-c-linenumber);
          border-right: 1px solid var(--rp-border);
          font-variant-numeric: tabular-nums;
          opacity: 0.9;
          text-align: right;
          user-select: none;
        }

        .rp-token-comment { color: var(--rp-c-comment); font-style: italic; }
        .rp-token-string { color: var(--rp-c-string); }
        .rp-token-keyword { color: var(--rp-c-keyword); font-weight: 600; }
        .rp-token-variable { color: var(--rp-c-variable); }
        .rp-token-func,
        .rp-token-function { color: var(--rp-c-func); }
        .rp-token-classname,
        .rp-token-type,
        .rp-token-component { color: var(--rp-c-class); }
        .rp-token-property { color: var(--rp-c-property); }
        .rp-token-constant { color: var(--rp-c-constant); }
        .rp-token-boolean { color: var(--rp-c-boolean); }
        .rp-token-null { color: var(--rp-c-boolean); opacity: 0.92; }
        .rp-token-number { color: var(--rp-c-number); }
        .rp-token-operator { color: var(--rp-c-operator); }
        .rp-token-punctuation { color: var(--rp-c-punctuation); opacity: 0.95; }
        .rp-token-tag { color: var(--rp-c-tag); }
        .rp-token-attr { color: var(--rp-c-attr); }
        .rp-token-directive { color: var(--rp-c-directive); font-weight: 600; }
        .rp-token-echo { color: var(--rp-c-echo); }
        .rp-token-live { color: var(--rp-c-live); font-weight: 600; }

        .sr-status {
          position: absolute;
          width: 1px;
          height: 1px;
          padding: 0;
          margin: -1px;
          overflow: hidden;
          clip: rect(0, 0, 0, 0);
          white-space: nowrap;
          border: 0;
        }

        ${scopeCss}

        @media (max-width: 640px) {
          .header {
            align-items: flex-start;
            padding: 0.58rem 0.65rem;
          }

          .theme-label {
            display: none;
          }

          .file-name {
            max-width: 38vw;
          }

          select.theme-picker {
            max-width: 8.5rem;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          :host,
          select.theme-picker,
          button.copy {
            transition: none !important;
          }
        }
      </style>

      <div class="header" part="header" raw-ignore>
        <div class="title-group" part="title-group">
          <span class="lang-pill" part="language">${this.escapeText(lang)}</span>
          <span class="file-name" part="filename" title="${this.escapeAttr(title)}">${this.escapeText(title)}</span>
        </div>

        <div class="right" part="actions">
          <span class="theme-label" part="theme-label">${this.escapeText(themeLabel)}</span>
          ${themePickerHtml}
          <button
            class="copy"
            part="copy-button"
            type="button"
            data-state="idle"
            aria-label="Copy code to clipboard"
          >Copy</button>
        </div>
      </div>

      <pre part="pre" raw-ignore tabindex="0"><code part="code">${highlighted}</code></pre>
      <span class="sr-status" aria-live="polite" aria-atomic="true"></span>
    `;

    const btn = this.shadowRoot.querySelector('button.copy');
    btn?.addEventListener('click', () => this.copyToClipboard(rawCode, btn));

    const picker = this.shadowRoot.querySelector('select.theme-picker');
    picker?.addEventListener('change', (e) => {
      const v = e.target.value;
      if (v && v !== themeName) this.setThemePreference(v);
    });
  }

  dedent(text) {
    const raw = String(text || '');
    const lines = raw.replace(/\r\n/g, '\n').split('\n');

    while (lines.length && !lines[0].trim()) lines.shift();
    if (lines.length <= 1) return lines.join('\n');

    const first = lines.find(l => l.trim());
    const m = first ? first.match(/^\s+/) : null;
    if (!m) return lines.join('\n');

    const indent = m[0];
    const canStrip = lines.every(l => !l.trim() || l.startsWith(indent));
    if (!canStrip) return lines.join('\n');

    return lines.map(l => (l.startsWith(indent) ? l.slice(indent.length) : l)).join('\n');
  }

  parseLineSpec(spec) {
    const s = String(spec || '').trim();
    if (!s) return null;

    const out = new Set();
    for (const part of s.split(',').map(x => x.trim()).filter(Boolean)) {
      const m = part.match(/^(\d+)(?:-(\d+))?$/);
      if (!m) continue;
      const a = parseInt(m[1], 10);
      const b = m[2] ? parseInt(m[2], 10) : a;
      if (!Number.isFinite(a) || !Number.isFinite(b)) continue;
      const start = Math.min(a, b);
      const end = Math.max(a, b);
      for (let n = start; n <= end; n++) out.add(n);
    }
    return out;
  }

  setCopyState(buttonEl, state, label, duration = 1100) {
    if (!buttonEl) return;

    const status = this.shadowRoot?.querySelector?.('.sr-status');
    const original = buttonEl.dataset.originalLabel || buttonEl.textContent || 'Copy';

    buttonEl.dataset.originalLabel = original;
    buttonEl.dataset.state = state;
    buttonEl.textContent = label;
    if (status) status.textContent = label;

    clearTimeout(this._copyStateTimer);
    this._copyStateTimer = setTimeout(() => {
      if (!buttonEl.isConnected) return;
      buttonEl.dataset.state = 'idle';
      buttonEl.textContent = original;
      if (status) status.textContent = '';
    }, duration);
  }

  async copyToClipboard(text, buttonEl) {
    const copy = async () => {
      if (navigator.clipboard?.writeText && globalThis.isSecureContext) {
        await navigator.clipboard.writeText(text);
        return;
      }

      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.setAttribute('readonly', '');
      textarea.style.position = 'fixed';
      textarea.style.left = '-9999px';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();

      try {
        const ok = document.execCommand('copy');
        if (!ok) throw new Error('Copy command was rejected.');
      } finally {
        textarea.remove();
      }
    };

    try {
      await copy();
      this.setCopyState(buttonEl, 'success', 'Copied');
    } catch (error) {
      console.warn('[RawNode DocsCode] Copy failed:', error);
      this.setCopyState(buttonEl, 'error', 'Copy failed', 1600);
    }
  }

  renderThemePicker(selected) {
    const opts = themeKeys
      .map((key) => {
        const label = themes[key]?.name || key;
        const selectedAttr = key === selected ? ' selected' : '';
        return `<option value="${this.escapeAttr(key)}"${selectedAttr}>${this.escapeText(label)}</option>`;
      })
      .join('');

    return `<select class="theme-picker" part="theme-picker" title="Code color theme" aria-label="Code color theme">${opts}</select>`;
  }

  escapeText(s) {
    return String(s || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  escapeAttr(s) {
    return this.escapeText(s).replace(/"/g, '&quot;');
  }
}

// Optional side-effect registration for "drop-in" usage.
// Safe guard prevents double-defines.
if (typeof window !== 'undefined' && window.customElements && !window.customElements.get('docs-code')) {
  window.customElements.define('docs-code', DocsCode);
}

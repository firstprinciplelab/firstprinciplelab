// resources/assets/js/components/DocsCode.js

import { highlight } from '../highlighter/engine.js';
import { themes } from '../highlighter/themes.js';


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

    // themeName aliases (HTML lowercases camelCase attrs)
    let themeName = (
      this.getAttribute('theme') ||
      this.getAttribute('theme-name') ||
      this.getAttribute('themename') ||
      'vs-modern'
    ).toLowerCase().trim();


    let theme = themes[themeName];
    if (!theme) {
      console.warn(`RawPress: Theme "${themeName}" not found. Falling back to vs-modern.`);
      themeName = 'vs-modern';
      theme = themes[themeName];
    }

    const c = theme.colors || {};
    const fontStack = this.getAttribute('font') || theme.font || "'Fira Code', monospace";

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


    const pick = (k, fb) => (c && c[k] ? c[k] : fb);

    const themeVariables = `
      :host {
        --rp-font: ${fontStack};
        --rp-bg: ${pick('bg', '#1e1e1e')};
        --rp-header: ${pick('header', '#252526')};
        --rp-border: ${pick('border', '#454545')};
        --rp-text: ${pick('text', '#d4d4d4')};

        --rp-c-comment: ${pick('comment', '#6a9955')};
        --rp-c-string: ${pick('string', '#ce9178')};
        --rp-c-keyword: ${pick('keyword', '#569cd6')};
        --rp-c-variable: ${pick('variable', '#9cdcfe')};
        --rp-c-func: ${pick('func', pick('function', '#dcdcaa'))};
        --rp-c-class: ${pick('class', pick('type', '#4ec9b0'))};
        --rp-c-property: ${pick('property', pick('variable', '#9cdcfe'))};
        --rp-c-constant: ${pick('constant', pick('number', '#4fc1ff'))};
        --rp-c-boolean: ${pick('boolean', pick('keyword', '#569cd6'))};
        --rp-c-number: ${pick('number', '#b5cea8')};
        --rp-c-operator: ${pick('operator', '#d4d4d4')};
        --rp-c-punctuation: ${pick('punctuation', pick('operator', '#d4d4d4'))};

        --rp-c-tag: ${pick('tag', '#569cd6')};
        --rp-c-attr: ${pick('attr', '#9cdcfe')};

        --rp-c-directive: ${pick('directive', pick('keyword', '#c586c0'))};
        --rp-c-echo: ${pick('echo', pick('func', '#dcdcaa'))};
        --rp-c-live: ${pick('live', pick('class', '#4ec9b0'))};

        --rp-c-linenumber: ${pick('lineNumber', 'rgba(255,255,255,0.35)')};
        --rp-line-hl-bg: ${pick('lineHighlight', 'rgba(255,255,255,0.05)')};
      }
    `;

    const title = file ? file : `${lang.toUpperCase()} Snippet`;
    const themeLabel = theme?.name || themeName;

    const themePickerHtml = showThemePicker ? this.renderThemePicker(themeName) : '';

    this.shadowRoot.innerHTML = `
      <style>
        ${themeVariables}

        :host {
          display: block;
          margin: 1.5rem 0;
          position: relative;
          background: var(--rp-bg);
          border-radius: 10px;
          border: 1px solid var(--rp-border);
          overflow: hidden;
          font-family: var(--rp-font);
          box-shadow: 0 8px 20px rgba(0,0,0,0.28);
        }

        .header {
          display: flex;
          justify-content: space-between;
          align-items: center;
          background: var(--rp-header);
          padding: 0.55rem 0.9rem;
          border-bottom: 1px solid var(--rp-border);
          gap: 0.75rem;
        }

        .title-group {
          display: flex;
          align-items: center;
          gap: 0.55rem;
          min-width: 0;
        }

        .lang-pill {
          font-size: 11px;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          padding: 0.2rem 0.5rem;
          border-radius: 999px;
          border: 1px solid var(--rp-border);
          opacity: 0.9;
          user-select: none;
        }

        .file-name {
          font-size: 0.92rem;
          opacity: 0.9;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
          max-width: 52vw;
        }

        .right {
          display: flex;
          align-items: center;
          gap: 0.5rem;
        }

        .theme-label {
          font-size: 12px;
          opacity: 0.75;
          user-select: none;
          white-space: nowrap;
        }

        select.theme-picker {
          background: transparent;
          color: var(--rp-text);
          border: 1px solid var(--rp-border);
          border-radius: 8px;
          padding: 0.25rem 0.5rem;
          font-family: var(--rp-font);
          font-size: 12px;
          outline: none;
        }

        button.copy {
          background: transparent;
          border: 1px solid var(--rp-border);
          color: var(--rp-text);
          padding: 0.35rem 0.6rem;
          font-size: 0.85rem;
          border-radius: 8px;
          cursor: pointer;
          transition: 0.15s ease;
          user-select: none;
        }

        button.copy:hover {
          opacity: 0.95;
          transform: translateY(-1px);
        }

        pre {
          margin: 0;
          padding: 0.95rem 1rem;
          overflow-x: auto;
          color: var(--rp-text);
          font-size: 0.9rem;
          line-height: 1.7;
          white-space: pre;
        }

        :host([wrap]) pre {
          white-space: pre-wrap;
          word-break: break-word;
        }

        code {
          display: block;
          font-family: var(--rp-font);
        }

        .rp-line {
          display: block;
          position: relative;
        }

        .rp-line--hl {
          background: var(--rp-line-hl-bg);
          border-radius: 6px;
        }

        :host([ln]) .rp-line,
        :host([line-numbers]) .rp-line,
        :host([linenumbers]) .rp-line {
          padding-left: 3.5em;
        }

        :host([ln]) .rp-line::before,
        :host([line-numbers]) .rp-line::before,
        :host([linenumbers]) .rp-line::before {
          content: attr(data-line);
          position: absolute;
          left: 0;
          width: 3em;
          text-align: right;
          color: var(--rp-c-linenumber);
          opacity: 0.9;
          user-select: none;
        }


        .rp-token-comment { color: var(--rp-c-comment); }
        .rp-token-string { color: var(--rp-c-string); }
        .rp-token-keyword { color: var(--rp-c-keyword); }

        .rp-token-variable { color: var(--rp-c-variable); }
        .rp-token-func,
        .rp-token-function { color: var(--rp-c-func); }

        .rp-token-classname,
        .rp-token-type,
        .rp-token-component { color: var(--rp-c-class); }

        .rp-token-property { color: var(--rp-c-property); }
        .rp-token-constant { color: var(--rp-c-constant); }
        .rp-token-boolean { color: var(--rp-c-boolean); }
        .rp-token-null { color: var(--rp-c-boolean); opacity: 0.9; }

        .rp-token-number { color: var(--rp-c-number); }
        .rp-token-operator { color: var(--rp-c-operator); }
        .rp-token-punctuation { color: var(--rp-c-punctuation); opacity: 0.95; }

        .rp-token-tag { color: var(--rp-c-tag); }
        .rp-token-attr { color: var(--rp-c-attr); }

        .rp-token-directive { color: var(--rp-c-directive); }
        .rp-token-echo { color: var(--rp-c-echo); }
        .rp-token-live { color: var(--rp-c-live); }

      </style>

      <div class="header" raw-ignore>
        <div class="title-group">
          <span class="lang-pill">${this.escapeText(lang)}</span>
          <span class="file-name" title="${this.escapeText(title)}">${this.escapeText(title)}</span>
        </div>

        <div class="right">
          <span class="theme-label">${this.escapeText(themeLabel)}</span>
          ${themePickerHtml}
          <button class="copy" type="button">Copy</button>
        </div>
      </div>

      <pre raw-ignore><code>${highlighted}</code></pre>
    `;

    const btn = this.shadowRoot.querySelector('button.copy');
    btn?.addEventListener('click', () => this.copyToClipboard(rawCode, btn));

    const picker = this.shadowRoot.querySelector('select.theme-picker');
    picker?.addEventListener('change', (e) => {
      const v = e.target.value;
      if (v && v !== themeName) this.setAttribute('theme', v);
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

  async copyToClipboard(text, buttonEl) {
    try {
      await navigator.clipboard.writeText(text);
      const old = buttonEl.textContent;
      buttonEl.textContent = 'Copied!';
      setTimeout(() => (buttonEl.textContent = old), 900);
    } catch (e) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
        const old = buttonEl.textContent;
        buttonEl.textContent = 'Copied!';
        setTimeout(() => (buttonEl.textContent = old), 900);
      } finally {
        document.body.removeChild(ta);
      }
    }
  }

  renderThemePicker(selected) {
    const keys = Object.keys(themes).sort();
    const opts = keys
      .map(k => `<option value="${this.escapeAttr(k)}"${k === selected ? ' selected' : ''}>${this.escapeText(themes[k]?.name || k)}</option>`)
      .join('');
    return `<select class="theme-picker" title="Theme">${opts}</select>`;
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
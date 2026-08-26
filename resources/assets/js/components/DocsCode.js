// resources/assets/js/components/DocsCode.js
'use strict';

import {
  defaultHighlighter,
  highlightDetailed,
  parseHighlightLines,
} from '../highlighter/engine.js';
import {
  applyScopeStylesCss,
  getTheme,
  listThemeKeys,
  resolveThemeKey,
  themes,
} from '../highlighter/themes.js';
import { resolveCodeHighlighterProfile } from '../highlighter/core/profiles.js';
import { WorkerHighlightError } from '../highlighter/core/errors.js';
import {
  byteLength,
  decodeHtmlEntities,
  escapeAttribute,
  escapeHtml,
  fnv1a64,
  normalizeNewlines,
  sanitizeColor,
  sanitizeFontFamily,
  stableStringify,
} from '../highlighter/core/safe.js';
import { sharedWorkerHighlighter } from '../highlighter/worker/WorkerHighlighter.js';
import { applyDocsCodeSharedStyles } from '../highlighter/browser/shared-styles.js';
import { codeThemeController } from '../highlighter/browser/CodeThemeController.js';
import { createSsrMetadata, ssrMetadataAttributes, verifySsrHighlight } from '../highlighter/browser/SsrTrust.js';
import { applyCspNonce, setStyleText, setTrustedHtml } from '../highlighter/browser/TrustedDom.js';

const CODE_THEME_STORAGE_KEY = 'rawnode-docs-code-theme';
const DEFAULT_THEME = 'rawnode-auto';
const DEFAULT_FONT = "'Fira Code', ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace";
const SOURCE_ATTRIBUTES = new Set(['normalization', 'trim']);
const RENDER_ATTRIBUTES = new Set([
  'lang', 'grammar', 'profile', 'ln', 'line-numbers', 'linenumbers', 'hl', 'highlight', 'highlight-lines',
  'start', 'start-line', 'startline', 'line-number-mode', 'added-lines', 'removed-lines', 'warning-lines', 'error-lines', 'focus-lines', 'line-annotations', 'annotations',
  'max-source-bytes', 'max-output-bytes', 'ssr', 'ssr-highlight', 'ssrhighlight',
]);
const THEME_ATTRIBUTES = new Set(['theme', 'theme-name', 'themename', 'font', 'scoped-colors']);

function toPositiveInt(value, fallback = 1) {
  const number = Number.parseInt(String(value ?? ''), 10);
  return Number.isSafeInteger(number) && number > 0 ? number : fallback;
}
function safeStorageGet(key) { try { return globalThis.localStorage?.getItem?.(key) || ''; } catch { return ''; } }
function safeStorageSet(key, value) { try { globalThis.localStorage?.setItem?.(key, value); } catch {} }

export default class DocsCode extends HTMLElement {
  static get observedAttributes() {
    return [
      'lang', 'grammar', 'profile', 'file', 'title', 'theme', 'theme-name', 'themename', 'theme-lock', 'theme-sync', 'font',
      'ln', 'line-numbers', 'linenumbers', 'wrap', 'hl', 'highlight', 'highlight-lines',
      'start', 'start-line', 'startline', 'line-number-mode', 'picker', 'persist-theme', 'persisttheme',
      'ssr', 'ssr-highlight', 'ssrhighlight', 'normalization', 'trim', 'lazy', 'async', 'worker',
      'added-lines', 'removed-lines', 'warning-lines', 'error-lines', 'focus-lines', 'line-annotations', 'annotations',
      'max-source-bytes', 'max-output-bytes', 'toolbar', 'collapsed', 'scoped-colors', 'locale', 'csp-nonce', 'nonce',
    ];
  }

  constructor() {
    super();
    this.attachShadow({ mode: 'open' });
    this._sourceOverride = null;
    this._lineAnnotationsOverride = null;
    this._sourceCache = null;
    this._renderKey = '';
    this._themeKey = '';
    this._renderSequence = 0;
    this._renderPromise = null;
    this._renderQueued = false;
    this._abortController = null;
    this._copyStateTimer = null;
    this._intersectionObserver = null;
    this._sourceObserver = null;
    this._visible = !this.hasAttribute('lazy');
    this._themeUnregister = null;
    this._coordinatedTheme = '';
    this._lastResult = null;
    this._shellReady = false;
  }

  connectedCallback() {
    this.ensureShell();
    this.observeSource();
    this._themeUnregister ||= codeThemeController.register(this);
    if (this.hasAttribute('lazy') && typeof IntersectionObserver === 'function') {
      this._visible = false;
      this._intersectionObserver ||= new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting || entry.intersectionRatio > 0)) return;
        this._visible = true;
        this._intersectionObserver?.disconnect();
        this._intersectionObserver = null;
        void this.reconcile();
      }, { rootMargin: '320px 0px' });
      this._intersectionObserver.observe(this);
      this.renderPlainPreview();
    } else {
      this._visible = true;
      void this.reconcile();
    }
  }

  disconnectedCallback() {
    clearTimeout(this._copyStateTimer);
    this._abortController?.abort?.('component-disconnected');
    this._abortController = null;
    this._intersectionObserver?.disconnect?.();
    this._intersectionObserver = null;
    this._sourceObserver?.disconnect?.();
    this._sourceObserver = null;
    this._themeUnregister?.();
    this._themeUnregister = null;
  }

  attributeChangedCallback(name, oldValue, newValue) {
    if (oldValue === newValue || !this.isConnected) return;
    if (SOURCE_ATTRIBUTES.has(name)) this.invalidate('source');
    else if (THEME_ATTRIBUTES.has(name)) this.invalidate('theme');
    else if (RENDER_ATTRIBUTES.has(name) || name === 'wrap') this.invalidate('render');
    else if (name === 'csp-nonce' || name === 'nonce') this.shadowRoot?.querySelectorAll?.('style')?.forEach?.((style) => applyCspNonce(style, this));
    void this.reconcile();
  }

  get source() { return this.getCode(); }
  set source(value) { this.setSource(value); }
  get language() { return this.getAttribute('lang') || 'rawpress'; }
  set language(value) { this.setAttribute('lang', String(value || 'rawpress')); }
  get theme() { return this.requestedThemeName(); }
  set theme(value) { this.setThemePreference(value); }
  get options() { return this.resolveOptions(); }
  get lineAnnotations() { return this.resolveLineAnnotations(resolveCodeHighlighterProfile(this.getAttribute('profile') || 'compat'), 1); }
  set lineAnnotations(value) { this.setLineAnnotations(value); }

  setSource(value, options = {}) {
    this._sourceOverride = String(value ?? '');
    if (options.normalization) this.setAttribute('normalization', String(options.normalization));
    this.invalidate('source');
    if (this.isConnected) void this.reconcile();
    return this;
  }

  updateSource(updater) {
    const current = this.getCode();
    return this.setSource(typeof updater === 'function' ? updater(current) : updater);
  }

  setLineAnnotations(value) {
    this._lineAnnotationsOverride = value == null ? null : normalizeLineAnnotations(value, { maxEntries: 2_048 });
    this.invalidate('render');
    if (this.isConnected) void this.reconcile();
    return this;
  }

  configure(options = {}) {
    const attributes = {
      lang: options.language ?? options.lang,
      theme: options.theme,
      file: options.file ?? options.title,
      profile: options.profile,
      normalization: options.normalization,
      trim: options.trim,
      toolbar: Array.isArray(options.toolbar) ? options.toolbar.join(',') : options.toolbar,
    };
    for (const [name, value] of Object.entries(attributes)) if (value != null) this.setAttribute(name, String(value));
    for (const [name, enabled] of Object.entries({ wrap: options.wrap, picker: options.picker, 'line-numbers': options.lineNumbers, lazy: options.lazy })) {
      if (enabled === true) this.setAttribute(name, ''); else if (enabled === false) this.removeAttribute(name);
    }
    if (options.lineAnnotations !== undefined) this.setLineAnnotations(options.lineAnnotations);
    if (options.source !== undefined) this.setSource(options.source);
    return this;
  }

  invalidate(kind = 'all') {
    if (kind === 'all' || kind === 'source') this._sourceCache = null;
    if (kind === 'all' || kind === 'source' || kind === 'render') this._renderKey = '';
    if (kind === 'all' || kind === 'theme') this._themeKey = '';
    return this;
  }

  refresh(options = {}) {
    if (options.force === true) this.invalidate('all');
    return this.reconcile(options);
  }

  render(options = {}) { return this.reconcile(options); }
  whenRendered() { return this._renderPromise || Promise.resolve(this._lastResult); }

  reconcile(options = {}) {
    if (!this.isConnected || !this._visible) return Promise.resolve(this._lastResult);
    if (options.force === true) this.invalidate('all');
    if (this._renderQueued && this._renderPromise) return this._renderPromise;
    this._renderQueued = true;
    this._renderPromise = Promise.resolve().then(() => this.performReconcile(options)).finally(() => {
      this._renderQueued = false;
      this._renderPromise = null;
    });
    return this._renderPromise;
  }

  async performReconcile() {
    this.ensureShell();
    const sequence = ++this._renderSequence;
    const configuration = this.resolveOptions();
    const snapshot = this.readSourceSnapshot();
    const source = snapshot.code;
    const before = new CustomEvent('rawnode:code:before-render', {
      bubbles: true, composed: true, cancelable: true,
      detail: { sourceBytes: snapshot.bytes, language: configuration.language, profile: configuration.profile.name },
    });
    if (!this.dispatchEvent(before)) return this._lastResult;

    this.updateTheme(configuration);
    this.updateChrome(configuration);
    const renderKey = `${snapshot.hash}|${configuration.language}|${configuration.profile.name}|${stableStringify(configuration.renderFingerprint)}`;
    if (renderKey === this._renderKey) return this._lastResult;

    this._abortController?.abort?.('superseded');
    const controller = new AbortController();
    this._abortController = controller;
    this.setAttribute('aria-busy', 'true');
    const pre = this._elements.pre;
    const focus = this.shadowRoot.activeElement === pre;
    const scroll = { top: pre.scrollTop, left: pre.scrollLeft };

    try {
      const ssr = this.resolveSsrHtml(source, configuration);
      let result;
      if (ssr) {
        result = {
          html: ssr.html,
          language: configuration.language,
          sourceHash: snapshot.hash,
          sourceBytes: snapshot.bytes,
          durationMs: 0,
          cache: 'ssr',
          fallback: false,
          metadata: { ssr: true, verified: ssr.report.verified === true },
        };
      } else {
        result = await this.computeHighlight(source, configuration, controller.signal);
      }
      if (sequence !== this._renderSequence || controller.signal.aborted) return this._lastResult;
      setTrustedHtml(this._elements.code, result.html);
      this.applyClientMetadata(source, configuration, result);
      this._renderKey = renderKey;
      this._lastResult = Object.freeze({ ...result, renderKey, theme: configuration.themeName });
      pre.scrollTop = scroll.top; pre.scrollLeft = scroll.left;
      if (focus) pre.focus({ preventScroll: true });
      this.dispatchEvent(new CustomEvent('rawnode:code:rendered', {
        bubbles: true, composed: true,
        detail: { language: result.language, sourceBytes: result.sourceBytes, durationMs: result.durationMs, cache: result.cache, fallback: result.fallback, ssr: result.metadata?.ssr === true },
      }));
      return this._lastResult;
    } catch (error) {
      if (controller.signal.aborted) return this._lastResult;
      this._elements.code.textContent = source;
      this.dataset.fallback = 'true';
      this.dispatchEvent(new CustomEvent('rawnode:code:error', { bubbles: true, composed: true, detail: { error, language: configuration.language, sourceBytes: snapshot.bytes } }));
      console.warn('[RawNode DocsCode] render failed:', error);
      return null;
    } finally {
      if (sequence === this._renderSequence) this.removeAttribute('aria-busy');
    }
  }

  async computeHighlight(source, configuration, signal) {
    const options = {
      profile: configuration.profile,
      wrapLines: configuration.wrapLines,
      startLine: configuration.startLine,
      highlightLines: configuration.absoluteHighlightLines,
      lineStates: configuration.lineStates,
      lineAnnotations: configuration.lineAnnotations,
      maxOutputBytes: configuration.maxOutputBytes,
      limits: { maxSourceBytes: configuration.maxSourceBytes },
      includeTokens: false,
      signal,
    };
    const definition = defaultHighlighter.registry.get(configuration.language);
    const useWorker = configuration.profile.async.enabled !== false
      && configuration.useWorker
      && byteLength(source) >= configuration.profile.async.thresholdBytes
      && definition?.workerSafe !== false
      && definition?.builtIn !== false;
    if (useWorker) {
      const worker = sharedWorkerHighlighter({ timeoutMs: configuration.profile.async.timeoutMs, maxQueued: configuration.profile.async.maxQueued });
      if (worker.available()) {
        try {
          return await worker.highlight(source, configuration.language, {
            ...options,
            timeoutMs: configuration.profile.async.timeoutMs,
          });
        } catch (error) {
          if (signal.aborted) throw error;
          this.dispatchEvent(new CustomEvent('rawnode:code:fallback', {
            bubbles: true,
            composed: true,
            detail: { reason: 'worker-failed', error },
          }));
          return this.workerFallback(source, configuration, options, error);
        }
      }
      const error = new WorkerHighlightError('Module workers are unavailable for a large code block.', {
        code: 'HIGHLIGHTER_WORKER_UNAVAILABLE',
        details: { sourceBytes: byteLength(source), thresholdBytes: configuration.profile.async.thresholdBytes },
      });
      this.dispatchEvent(new CustomEvent('rawnode:code:fallback', {
        bubbles: true,
        composed: true,
        detail: { reason: 'worker-unavailable', error },
      }));
      return this.workerFallback(source, configuration, options, error);
    }
    return highlightDetailed(source, configuration.language, options);
  }

  workerFallback(source, configuration, options, error) {
    const policy = configuration.profile.async.noWorkerPolicy || 'sync';
    if (policy === 'throw') throw error;
    if (policy === 'sync') return highlightDetailed(source, configuration.language, options);
    const result = highlightDetailed(source, 'text', { ...options, profile: configuration.profile });
    return Object.freeze({
      ...result,
      fallback: true,
      error,
      metadata: Object.freeze({ ...(result.metadata || {}), reason: error?.code || 'worker-fallback' }),
    });
  }

  resolveOptions() {
    const profileName = this.getAttribute('profile')
      || globalThis.RawNode?.codeHighlighter?.profile
      || globalThis.rawnode?.codeHighlighter?.profile
      || 'compat';
    const profile = resolveCodeHighlighterProfile(profileName);
    const language = (this.getAttribute('grammar') || this.getAttribute('lang') || 'rawpress').toLowerCase().trim();
    const startLine = toPositiveInt(this.getAttribute('start') || this.getAttribute('start-line') || this.getAttribute('startline'), 1);
    const lineNumberMode = this.getAttribute('line-number-mode') === 'absolute' ? 'absolute' : 'relative';
    const spec = this.getAttribute('hl') || this.getAttribute('highlight') || this.getAttribute('highlight-lines') || '';
    const sourceHighlightLines = this.parseLineSpec(spec, profile);
    const absoluteHighlightLines = sourceHighlightLines?.size && startLine > 1 && lineNumberMode === 'relative' ? sourceHighlightLines.shift(startLine - 1) : sourceHighlightLines;
    const absoluteRange = (attribute) => {
      const range = this.parseLineSpec(this.getAttribute(attribute) || '', profile);
      return range?.size && startLine > 1 && lineNumberMode === 'relative' ? range.shift(startLine - 1) : range;
    };
    const lineStates = Object.freeze({
      added: absoluteRange('added-lines'),
      removed: absoluteRange('removed-lines'),
      warning: absoluteRange('warning-lines'),
      error: absoluteRange('error-lines'),
      focused: absoluteRange('focus-lines'),
    });
    const lineAnnotations = this.resolveLineAnnotations(profile, lineNumberMode === 'relative' ? startLine : 1);
    const hasLineStates = Object.values(lineStates).some((range) => Number(range?.size || 0) > 0);
    const showLineNumbers = this.hasAttribute('ln') || this.hasAttribute('line-numbers') || this.hasAttribute('linenumbers');
    const wrapLines = showLineNumbers || !!absoluteHighlightLines?.size || hasLineStates;
    const themeName = this.requestedThemeName();
    const theme = getTheme(themeName, DEFAULT_THEME);
    const maxSourceBytes = toPositiveInt(this.getAttribute('max-source-bytes'), profile.limits.maxSourceBytes);
    const maxOutputBytes = toPositiveInt(this.getAttribute('max-output-bytes'), profile.limits.maxOutputBytes);
    const useWorker = this.hasAttribute('worker') || this.hasAttribute('async') || profile.async.worker === true;
    return {
      profile, language, startLine, lineNumberMode, spec, sourceHighlightLines, absoluteHighlightLines, lineStates, lineAnnotations,
      showLineNumbers, wrapLines, wrap: this.hasAttribute('wrap'), themeName, theme,
      file: this.getAttribute('file') || this.getAttribute('title') || '',
      picker: this.hasAttribute('picker'), toolbar: this.toolbarActions(), maxSourceBytes, maxOutputBytes, useWorker,
      renderFingerprint: { startLine, lineNumberMode, highlight: absoluteHighlightLines?.toString?.() || '', lineStates: Object.fromEntries(Object.entries(lineStates).map(([key, value]) => [key, value?.toString?.() || ''])), lineAnnotations, wrapLines, maxSourceBytes, maxOutputBytes },
    };
  }

  resolveLineAnnotations(profile, startLine = 1) {
    let source = this._lineAnnotationsOverride;
    if (source == null) {
      const encoded = this.getAttribute('line-annotations') || this.getAttribute('annotations') || '';
      if (!encoded) return null;
      if (byteLength(encoded) > 64 * 1024) {
        if (profile.strictConfiguration) throw new TypeError('Line annotations exceed 65536 bytes.');
        return null;
      }
      try { source = JSON.parse(encoded); }
      catch (error) {
        if (profile.strictConfiguration) throw error;
        this.dispatchEvent(new CustomEvent('rawnode:code:fallback', { bubbles: true, composed: true, detail: { reason: 'line-annotations-invalid', error } }));
        return null;
      }
    }
    try {
      const normalized = normalizeLineAnnotations(source, { maxEntries: Math.min(2_048, profile.limits.maxHighlightRanges || 2_048) });
      if (!normalized) return null;
      if (startLine <= 1) return normalized;
      return Object.freeze(Object.fromEntries(Object.entries(normalized).map(([line, annotation]) => [String(Number(line) + startLine - 1), annotation])));
    } catch (error) {
      if (profile.strictConfiguration) throw error;
      this.dispatchEvent(new CustomEvent('rawnode:code:fallback', { bubbles: true, composed: true, detail: { reason: 'line-annotations-invalid', error } }));
      return null;
    }
  }

  readSourceSnapshot() {
    const raw = this.readRawSource();
    const normalization = this.getAttribute('normalization') || 'legacy';
    const trim = this.getAttribute('trim') || (normalization === 'legacy' ? 'legacy' : 'outer-lines');
    const rawHash = fnv1a64(`${normalization}\0${trim}\0${raw.value}`);
    if (this._sourceCache?.rawHash === rawHash) {
      if (this._sourceCache.fallbackCode !== raw.fallbackCode || this._sourceCache.sourceKind !== raw.kind) {
        this._renderKey = '';
        this._sourceCache = Object.freeze({ ...this._sourceCache, fallbackCode: raw.fallbackCode, sourceKind: raw.kind });
      }
      return this._sourceCache;
    }
    let code = normalizeNewlines(raw.value);
    if (normalization === 'legacy') code = this.dedent(code);
    else if (normalization === 'common-indent') code = this.commonIndent(code);
    if (trim === 'legacy') code = code.trim();
    else if (trim === 'outer-lines') code = trimOuterBlankLines(code);
    const snapshot = Object.freeze({ code, hash: fnv1a64(code), bytes: byteLength(code), rawHash, fallbackCode: raw.fallbackCode, sourceKind: raw.kind });
    this._sourceCache = snapshot;
    return snapshot;
  }

  readRawSource() {
    if (this._sourceOverride != null) return { value: this._sourceOverride, fallbackCode: this.querySelector('pre code'), kind: 'property' };
    const script = this.querySelector('script[type="text/plain"]');
    const fallbackCode = this.querySelector('pre code');
    if (script) return { value: String(script.textContent || '').replace(/<\\\/script/gi, '</script'), fallbackCode, kind: 'script' };
    if (fallbackCode) return { value: fallbackCode.textContent || '', fallbackCode, kind: 'fallback' };
    const raw = this.innerHTML || this.textContent || '';
    return { value: decodeHtmlEntities(raw), fallbackCode: null, kind: 'legacy' };
  }

  getCode() { return this.readSourceSnapshot().code; }

  resolveSsrHtml(source, configuration) {
    if (!(this.hasAttribute('ssr') || this.hasAttribute('ssr-highlight') || this.hasAttribute('ssrhighlight'))) return null;
    const fallbackCode = this._sourceCache?.fallbackCode || this.querySelector('pre code');
    if (!fallbackCode?.querySelector?.('[class^="rp-token-"], [class*=" rp-token-"], .rp-line')) return null;
    const definition = defaultHighlighter.registry.get(configuration.language);
    const renderOptions = {
      wrapLines: configuration.wrapLines,
      startLine: configuration.startLine,
      highlightLines: configuration.absoluteHighlightLines,
      lineStates: configuration.lineStates,
      lineAnnotations: configuration.lineAnnotations,
      canonicalLanguage: definition?.name || configuration.language,
      grammarVersion: definition?.version || null,
      ssrVerifier: globalThis.RawNodeDocsCode?.verifySsrMetadata,
      requireSsrSignature: globalThis.RawNodeDocsCode?.requireSsrSignature === true,
    };
    const report = verifySsrHighlight(fallbackCode, source, configuration.language, renderOptions, configuration.profile.ssrTrust);
    if (!report.reusable) {
      this.dispatchEvent(new CustomEvent('rawnode:code:ssr-mismatch', { bubbles: true, composed: true, detail: report }));
      return null;
    }
    return { html: fallbackCode.innerHTML, report };
  }

  applyClientMetadata(source, configuration, result) {
    const metadata = createSsrMetadata(source, configuration.language, {
      wrapLines: configuration.wrapLines,
      startLine: configuration.startLine,
      highlightLines: configuration.absoluteHighlightLines,
      lineStates: configuration.lineStates,
      lineAnnotations: configuration.lineAnnotations,
    }, result);
    for (const [name, value] of Object.entries(ssrMetadataAttributes(metadata))) this._elements.code.setAttribute(name, value);
    this.dataset.language = result.language || configuration.language;
    this.dataset.profile = configuration.profile.name;
    this.dataset.cache = result.cache || 'miss';
    if (result.fallback) this.dataset.fallback = 'true'; else delete this.dataset.fallback;
  }

  ensureShell() {
    if (this._shellReady) return;
    setTrustedHtml(this.shadowRoot, `
      <style data-rn-theme></style>
      <div class="header" part="header" raw-ignore>
        <div class="title-group" part="title-group"><span class="lang-pill" part="language"></span><span class="file-name" part="filename"></span></div>
        <div class="right" part="actions">
          <span class="theme-label" part="theme-label"></span>
          <select class="theme-picker" part="theme-picker" title="Code color theme" aria-label="Code color theme" hidden></select>
          <button class="action copy" part="copy-button" type="button" data-action="copy" data-state="idle">Copy</button>
          <button class="action" type="button" data-action="copy-lines" data-secondary="true" hidden>Copy lines</button>
          <button class="action" type="button" data-action="wrap" data-secondary="true" aria-pressed="false" hidden>Wrap</button>
          <button class="action" type="button" data-action="collapse" data-secondary="true" aria-pressed="false" hidden>Collapse</button>
          <button class="action" type="button" data-action="download" data-secondary="true" hidden>Download</button>
        </div>
      </div>
      <div class="loading" aria-hidden="true"></div>
      <pre part="pre" raw-ignore tabindex="0"><code part="code"></code></pre>
      <span class="status" aria-live="polite" aria-atomic="true"></span>`);
    applyDocsCodeSharedStyles(this.shadowRoot, this);
    this._elements = {
      themeStyle: this.shadowRoot.querySelector('[data-rn-theme]'),
      lang: this.shadowRoot.querySelector('.lang-pill'), file: this.shadowRoot.querySelector('.file-name'),
      themeLabel: this.shadowRoot.querySelector('.theme-label'), picker: this.shadowRoot.querySelector('.theme-picker'),
      pre: this.shadowRoot.querySelector('pre'), code: this.shadowRoot.querySelector('code'), status: this.shadowRoot.querySelector('.status'),
      actions: new Map([...this.shadowRoot.querySelectorAll('[data-action]')].map((node) => [node.dataset.action, node])),
    };
    applyCspNonce(this._elements.themeStyle, this);
    this.shadowRoot.addEventListener('click', (event) => this.handleClick(event));
    this._elements.picker.addEventListener('change', (event) => this.setThemePreference(event.target.value));
    this._shellReady = true;
  }

  observeSource() {
    if (this._sourceObserver || typeof MutationObserver !== 'function') return;
    this._sourceObserver = new MutationObserver((records) => {
      if (!records.some((record) => record.type !== 'attributes' || record.target !== this)) return;
      this.invalidate('source');
      void this.reconcile();
    });
    this._sourceObserver.observe(this, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
    });
  }

  renderPlainPreview() {
    this.ensureShell();
    try { this._elements.code.textContent = this.getCode(); } catch {}
  }

  updateChrome(configuration) {
    const title = configuration.file || `${configuration.language.toUpperCase()} Snippet`;
    this._elements.lang.textContent = configuration.language;
    this._elements.file.textContent = title;
    this._elements.file.title = title;
    this._elements.themeLabel.textContent = configuration.theme?.name || configuration.themeName;
    if (!this.hasAttribute('role')) this.setAttribute('role', 'region');
    if (!this.hasAttribute('aria-label') || this.dataset.autoAriaLabel === '1') {
      this.setAttribute('aria-label', `Code example: ${title}`); this.dataset.autoAriaLabel = '1';
    }
    this.updateToolbar(configuration);
  }

  updateToolbar(configuration) {
    const actions = new Set(configuration.toolbar);
    for (const [name, button] of this._elements.actions) {
      button.hidden = name !== 'copy' && !actions.has(name);
      if (name === 'wrap') button.setAttribute('aria-pressed', this.hasAttribute('wrap') ? 'true' : 'false');
      if (name === 'collapse') button.setAttribute('aria-pressed', this.hasAttribute('collapsed') ? 'true' : 'false');
    }
    this._elements.picker.hidden = !configuration.picker;
    if (configuration.picker) {
      const keys = listThemeKeys();
      const html = keys.map((key) => `<option value="${escapeAttribute(key)}"${key === configuration.themeName ? ' selected' : ''}>${escapeHtml(themes[key]?.name || getTheme(key)?.name || key)}</option>`).join('');
      if (this._elements.picker.dataset.optionsHash !== fnv1a64(html)) { setTrustedHtml(this._elements.picker, html); this._elements.picker.dataset.optionsHash = fnv1a64(html); }
      this._elements.picker.value = configuration.themeName;
    }
  }

  updateTheme(configuration) {
    const theme = configuration.theme || getTheme(DEFAULT_THEME);
    const colors = theme?.colors || {};
    const font = sanitizeFontFamily(this.getAttribute('font') || theme?.font, DEFAULT_FONT);
    const pick = (key, fallback) => sanitizeColor(colors[key], fallback);
    const fingerprint = `${configuration.themeName}|${font}|${this.hasAttribute('scoped-colors')}`;
    if (fingerprint === this._themeKey) return;
    this._themeKey = fingerprint;
    this.dataset.theme = configuration.themeName;
    this.dataset.scheme = theme?.scheme || 'dark';
    const variables = {
      '--rp-font': font, '--rp-scheme': theme?.scheme || 'dark', '--rp-bg': pick('bg', '#0b111a'), '--rp-header': pick('header', '#101823'),
      '--rp-border': pick('border', 'rgba(112,135,156,.28)'), '--rp-text': pick('text', '#d8dee7'), '--rp-accent': pick('accent', '#69b957'),
      '--rp-accent-text': pick('accentText', '#08110b'), '--rp-accent-soft': pick('accentSoft', 'rgba(105,185,87,.12)'), '--rp-muted': pick('muted', '#7f8c9f'),
      '--rp-selection': pick('selection', 'rgba(105,185,87,.24)'), '--rp-focus': pick('focus', 'rgba(105,185,87,.42)'), '--rp-shadow': pick('shadow', 'rgba(0,0,0,.36)'),
      '--rp-button-bg': pick('buttonBg', 'rgba(255,255,255,.025)'), '--rp-button-hover-bg': pick('buttonHoverBg', 'rgba(105,185,87,.13)'),
      '--rp-scrollbar-thumb': pick('scrollbarThumb', 'rgba(105,185,87,.30)'), '--rp-scrollbar-track': pick('scrollbarTrack', 'transparent'),
      '--rp-success': pick('success', '#7fc466'), '--rp-danger': pick('danger', '#ff7b72'), '--rp-c-comment': pick('comment', '#718578'),
      '--rp-c-string': pick('string', '#9edb8f'), '--rp-c-keyword': pick('keyword', '#69b957'), '--rp-c-variable': pick('variable', '#d1dae5'),
      '--rp-c-func': pick('func', pick('function', '#9bcfff')), '--rp-c-class': pick('class', pick('type', '#78d1bd')), '--rp-c-property': pick('property', pick('variable', '#b7dca4')),
      '--rp-c-constant': pick('constant', pick('number', '#e7c875')), '--rp-c-boolean': pick('boolean', pick('keyword', '#f2a766')), '--rp-c-number': pick('number', '#c6a8e8'),
      '--rp-c-operator': pick('operator', '#9fb0c3'), '--rp-c-punctuation': pick('punctuation', pick('operator', '#8292a4')), '--rp-c-tag': pick('tag', '#7ccf97'),
      '--rp-c-attr': pick('attr', '#d7bd73'), '--rp-c-directive': pick('directive', pick('keyword', '#7fc466')), '--rp-c-echo': pick('echo', pick('func', '#9bcfff')),
      '--rp-c-live': pick('live', pick('class', '#78d1bd')), '--rp-c-linenumber': pick('lineNumber', 'rgba(216,222,231,.32)'), '--rp-line-hl-bg': pick('lineHighlight', 'rgba(105,185,87,.12)'),
    };
    const variableCss = Object.entries(variables).map(([name, value]) => `${name}:${value};`).join('');
    const scopeCss = applyScopeStylesCss(theme, { scopedColorsEnabled: this.hasAttribute('scoped-colors') || theme?.scopedColors });
    setStyleText(this._elements.themeStyle, `:host{${variableCss}}${scopeCss}`, this);
  }

  requestedThemeName() {
    const explicit = this.getAttribute('theme') || this.getAttribute('theme-name') || this.getAttribute('themename') || '';
    if (explicit && !this.hasAttribute('theme-sync')) return resolveThemeKey(explicit, DEFAULT_THEME);
    if (this._coordinatedTheme) return resolveThemeKey(this._coordinatedTheme, DEFAULT_THEME);
    if (explicit) return resolveThemeKey(explicit, DEFAULT_THEME);
    if (this.shouldPersistTheme()) { const persisted = safeStorageGet(CODE_THEME_STORAGE_KEY); if (persisted) return resolveThemeKey(persisted, DEFAULT_THEME); }
    const inherited = this.closest?.('[data-code-theme]')?.getAttribute?.('data-code-theme') || document.documentElement?.getAttribute?.('data-rn-code-theme') || '';
    return resolveThemeKey(inherited || DEFAULT_THEME, DEFAULT_THEME);
  }

  shouldPersistTheme() { return this.hasAttribute('persist-theme') || this.hasAttribute('persisttheme'); }
  setThemePreference(themeName) {
    const canonical = resolveThemeKey(themeName, DEFAULT_THEME);
    this._coordinatedTheme = canonical;
    this.setAttribute('theme', canonical);
    if (this.shouldPersistTheme()) safeStorageSet(CODE_THEME_STORAGE_KEY, canonical);
    codeThemeController.set(canonical, { persist: this.shouldPersistTheme(), source: 'picker' });
    return canonical;
  }
  applyCoordinatedTheme(themeName) {
    const explicit = this.getAttribute('theme') || this.getAttribute('theme-name') || this.getAttribute('themename') || '';
    if (explicit && !this.hasAttribute('theme-sync')) return false;
    this._coordinatedTheme = resolveThemeKey(themeName, DEFAULT_THEME);
    this.invalidate('theme');
    void this.reconcile();
    return true;
  }

  toolbarActions() {
    const raw = this.getAttribute('toolbar');
    if (raw == null) return Object.freeze(['copy']);
    const values = String(raw || 'copy').split(',').map((value) => value.trim().toLowerCase()).filter(Boolean);
    return Object.freeze([...new Set(['copy', ...values].filter((value) => ['copy', 'copy-lines', 'wrap', 'collapse', 'download'].includes(value)))]);
  }

  async handleClick(event) {
    const action = event.target?.closest?.('[data-action]')?.dataset?.action;
    if (action === 'copy') return this.copy();
    if (action === 'copy-lines') return this.copySelectedLines();
    if (action === 'wrap') { this.toggleAttribute('wrap'); return; }
    if (action === 'collapse') { this.toggleAttribute('collapsed'); return; }
    if (action === 'download') return this.download();
    const line = event.target?.closest?.('.rp-line')?.getAttribute?.('data-line');
    if (line) this.dispatchEvent(new CustomEvent('rawnode:code:line', { bubbles: true, composed: true, detail: { line: Number(line), file: this.getAttribute('file') || null } }));
  }

  async copy() { return this.copyText(this.getCode(), this._elements.actions.get('copy')); }
  async copySelectedLines() {
    const configuration = this.resolveOptions();
    const range = configuration.absoluteHighlightLines;
    if (!range?.size) return this.copy();
    const lines = normalizeNewlines(this.getCode()).split('\n');
    const selected = [];
    for (let index = 0; index < lines.length; index++) if (range.has(configuration.startLine + index)) selected.push(lines[index]);
    return this.copyText(selected.join('\n'), this._elements.actions.get('copy-lines'));
  }

  async copyText(text, button) {
    const copy = async () => {
      if (navigator.clipboard?.writeText && globalThis.isSecureContext) return navigator.clipboard.writeText(text);
      const active = this.shadowRoot.activeElement || document.activeElement;
      const textarea = document.createElement('textarea'); textarea.value = text; textarea.setAttribute('readonly', '');
      textarea.style.cssText = 'position:fixed;left:-9999px;opacity:0'; document.body.appendChild(textarea); textarea.select();
      try { if (!document.execCommand('copy')) throw new Error('Copy command was rejected.'); }
      finally { textarea.remove(); active?.focus?.({ preventScroll: true }); }
    };
    try {
      await copy(); this.setCopyState(button, 'success', this.message('copied', 'Copied'));
      this.dispatchEvent(new CustomEvent('rawnode:code:copy', { bubbles: true, composed: true, detail: { bytes: byteLength(text), selected: button?.dataset?.action === 'copy-lines' } }));
      return true;
    } catch (error) {
      this.setCopyState(button, 'error', this.message('copyFailed', 'Copy failed'), 1600);
      this.dispatchEvent(new CustomEvent('rawnode:code:error', { bubbles: true, composed: true, detail: { error, operation: 'copy' } }));
      return false;
    }
  }

  download() {
    const source = this.getCode();
    const filename = this.getAttribute('file') || `snippet.${this.language === 'rawpress' ? 'rnv' : this.language}`;
    const url = URL.createObjectURL(new Blob([source], { type: 'text/plain;charset=utf-8' }));
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = filename; anchor.hidden = true; document.body.appendChild(anchor); anchor.click(); anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }

  setCopyState(button, state, label, duration = 1100) {
    if (!button) return;
    const original = button.dataset.originalLabel || button.textContent || this.message('copy', 'Copy');
    button.dataset.originalLabel = original; button.dataset.state = state; button.textContent = label; this._elements.status.textContent = label;
    clearTimeout(this._copyStateTimer);
    this._copyStateTimer = setTimeout(() => { if (!button.isConnected) return; button.dataset.state = 'idle'; button.textContent = original; this._elements.status.textContent = ''; }, duration);
  }

  message(key, fallback) {
    const locale = this.getAttribute('locale') || document.documentElement?.lang || 'en';
    return globalThis.RawNodeDocsCode?.messages?.[locale]?.[key] || globalThis.RawNodeDocsCode?.messages?.en?.[key] || fallback;
  }

  focusLine(line, options = {}) {
    const target = this.shadowRoot.querySelector(`.rp-line[data-line="${Number(line)}"]`);
    target?.scrollIntoView?.({ block: options.block || 'center', behavior: options.behavior || 'smooth' });
    this._elements.pre.focus({ preventScroll: true });
    return !!target;
  }
  scrollToLine(line, options = {}) { return this.focusLine(line, options); }
  selectLines(spec) { this.setAttribute('highlight-lines', String(spec || '')); return this; }
  snapshot() { return Object.freeze({ connected: this.isConnected, sourceBytes: this._sourceCache?.bytes || 0, sourceHash: this._sourceCache?.hash || null, renderKey: this._renderKey || null, theme: this.dataset.theme || null, language: this.dataset.language || this.language, profile: this.dataset.profile || null, result: this._lastResult }); }

  parseLineSpec(spec, profile = resolveCodeHighlighterProfile('compat')) {
    try { return parseHighlightLines(spec, { maxRanges: profile.limits.maxHighlightRanges, maxSpan: profile.limits.maxHighlightSpan, strict: profile.strictConfiguration }); }
    catch (error) { if (profile.strictConfiguration) throw error; this.dispatchEvent(new CustomEvent('rawnode:code:fallback', { bubbles: true, composed: true, detail: { reason: 'line-range-invalid', error } })); return null; }
  }

  dedent(text) {
    const lines = normalizeNewlines(text).split('\n');
    while (lines.length && !lines[0].trim()) lines.shift();
    if (lines.length <= 1) return lines.join('\n');
    const first = lines.find((line) => line.trim());
    const match = first ? first.match(/^\s+/) : null;
    if (!match) return lines.join('\n');
    const indent = match[0];
    if (!lines.every((line) => !line.trim() || line.startsWith(indent))) return lines.join('\n');
    return lines.map((line) => line.startsWith(indent) ? line.slice(indent.length) : line).join('\n');
  }

  commonIndent(text) {
    const lines = normalizeNewlines(text).split('\n');
    const nonEmpty = lines.filter((line) => line.trim());
    if (!nonEmpty.length) return lines.join('\n');
    const width = Math.min(...nonEmpty.map((line) => line.match(/^[\t ]*/)?.[0].length || 0));
    return width > 0 ? lines.map((line) => line.trim() ? line.slice(width) : line).join('\n') : lines.join('\n');
  }

  escapeText(value) { return escapeHtml(value); }
  escapeAttr(value) { return escapeAttribute(value); }
}

function normalizeLineAnnotations(value, options = {}) {
  if (!value) return null;
  const entries = value instanceof Map ? [...value.entries()] : Object.entries(value);
  const maxEntries = Math.max(1, Number(options.maxEntries) || 2_048);
  if (entries.length > maxEntries) throw new TypeError(`Line annotations exceed ${maxEntries} entries.`);
  const output = Object.create(null);
  for (const [rawLine, rawAnnotation] of entries) {
    const line = Number(rawLine);
    if (!Number.isSafeInteger(line) || line < 1) continue;
    const annotation = typeof rawAnnotation === 'string' ? { label: rawAnnotation } : rawAnnotation;
    if (!annotation || typeof annotation !== 'object') continue;
    const label = annotation.label == null ? '' : String(annotation.label).slice(0, 512);
    const title = annotation.title == null ? '' : String(annotation.title).slice(0, 2_048);
    const className = /^rp-line--[a-z0-9_-]+$/i.test(String(annotation.className || '')) ? String(annotation.className) : '';
    if (!label && !title && !className) continue;
    output[String(line)] = Object.freeze({ ...(label ? { label } : {}), ...(title ? { title } : {}), ...(className ? { className } : {}) });
  }
  return Object.keys(output).length ? Object.freeze(output) : null;
}

function trimOuterBlankLines(value) {
  const lines = normalizeNewlines(value).split('\n');
  while (lines.length && !lines[0].trim()) lines.shift();
  while (lines.length && !lines[lines.length - 1].trim()) lines.pop();
  return lines.join('\n');
}

if (typeof window !== 'undefined' && window.customElements && !window.customElements.get('docs-code')) window.customElements.define('docs-code', DocsCode);

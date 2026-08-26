'use strict';

import {
  createHighlighter,
  LineRangeSet,
  parseHighlightLines,
} from '../../resources/assets/js/highlighter/engine.js';
import {
  auditThemeContrast,
  getTheme,
  importVsCodeTheme,
  listThemes,
  registerTheme,
  themeSnapshot,
  validateTheme,
} from '../../resources/assets/js/highlighter/themes.js';
import { createSsrMetadata, ssrMetadataAttributes } from '../../resources/assets/js/highlighter/browser/SsrTrust.js';
import { byteLength, escapeAttribute, escapeHtml, now } from '../../resources/assets/js/highlighter/core/safe.js';
import { CodeHighlighterStudioManager } from './studio/CodeHighlighterStudioManager.js';

export class CodeHighlighterManager {
  constructor(options = {}) {
    this.app = options.app || null;
    this.config = normalizeConfig(options.config || options);
    this.events = options.events || safeResolve(this.app, 'events');
    this.logger = options.logger || safeResolve(this.app, 'logger') || console;
    this.runtime = options.runtime || createHighlighter({
      profile: this.config.profile,
      profileOverrides: {
        limits: this.config.limits,
        cache: this.config.cache,
        metrics: this.config.observability,
        diagnostics: { historyLimit: this.config.observability.historyLimit },
        async: this.config.worker,
      },
      cacheOptions: this.config.cache,
      metricsOptions: this.config.observability,
      diagnosticsOptions: { historyLimit: this.config.observability.historyLimit },
    });
    this.studio = options.studio || new CodeHighlighterStudioManager({ manager: this, root: options.root || this.app?.rootPath || process.cwd() });
    this.closed = false;
  }

  highlight(source, language = this.config.defaultLanguage, options = {}) {
    const started = now();
    const result = this.runtime.highlightDetailed(source, language, this.options(options));
    this.emit('code-highlighter:highlighted', summary(result, now() - started));
    return options.detailed === true ? result : result.html;
  }
  highlightDetailed(source, language = this.config.defaultLanguage, options = {}) { return this.runtime.highlightDetailed(source, language, this.options(options)); }
  async highlightAsync(source, language = this.config.defaultLanguage, options = {}) { return this.runtime.highlightAsync(source, language, this.options(options)); }
  tokenize(source, language = this.config.defaultLanguage, options = {}) { return this.runtime.tokenize(source, language, this.options(options)); }
  tokenizeDetailed(source, language = this.config.defaultLanguage, options = {}) { return this.runtime.tokenizeDetailed(source, language, this.options(options)); }
  render(source, language = this.config.defaultLanguage, target = 'html', options = {}) { return this.runtime.render(source, language, target, this.options(options)); }
  toHtml(source, language = this.config.defaultLanguage, options = {}) { return this.runtime.toHtml(source, language, this.options(options)); }
  toPlain(source, language = this.config.defaultLanguage, options = {}) { return this.runtime.toPlain(source, language, this.options(options)); }
  toTokens(source, language = this.config.defaultLanguage, options = {}) { return this.runtime.toTokens(source, language, this.options(options)); }
  toSemanticTokens(source, language = this.config.defaultLanguage, options = {}) { return this.runtime.toSemanticTokens(source, language, this.options(options)); }
  toAnsi(source, language = this.config.defaultLanguage, options = {}) { return this.runtime.toAnsi(source, language, this.options(options)); }
  detect(source, options = {}) { return this.runtime.detect(source, options); }

  codeBlockPlan(options = {}) {
    const language = options.language || options.lang || this.config.defaultLanguage;
    const theme = options.theme || this.config.defaultTheme;
    const requestedStartLine = Number(options.startLine);
    const startLine = Number.isSafeInteger(requestedStartLine) && requestedStartLine > 0 ? requestedStartLine : 1;
    const lineNumberMode = options.lineNumberMode === 'absolute' ? 'absolute' : 'relative';
    const rangeOptions = {
      maxRanges: this.config.limits.maxHighlightRanges,
      maxSpan: this.config.limits.maxHighlightSpan,
    };
    const parseRange = (value) => normalizeRange(value, rangeOptions);
    const absolute = (range) => shiftRange(range, lineNumberMode === 'relative' ? startLine - 1 : 0, rangeOptions);
    const sourceHighlightLines = parseRange(options.highlightLines);
    const highlightLines = absolute(sourceHighlightLines);
    const sourceLineStates = Object.freeze({
      added: parseRange(options.addedLines || options.lineStates?.added),
      removed: parseRange(options.removedLines || options.lineStates?.removed),
      warning: parseRange(options.warningLines || options.lineStates?.warning),
      error: parseRange(options.errorLines || options.lineStates?.error),
      focused: parseRange(options.focusLines || options.lineStates?.focused || options.lineStates?.focus),
    });
    const lineStates = Object.freeze(Object.fromEntries(Object.entries(sourceLineStates).map(([key, range]) => [key, absolute(range)])));
    const sourceLineAnnotations = normalizeLineAnnotations(options.lineAnnotations, {
      maxEntries: this.config.limits.maxHighlightRanges,
    });
    const lineAnnotations = shiftLineAnnotations(sourceLineAnnotations, lineNumberMode === 'relative' ? startLine - 1 : 0);
    const hasLineStates = Object.values(lineStates).some((range) => Number(range?.size || 0) > 0);
    const renderOptions = {
      ...this.options(options),
      wrapLines: options.lineNumbers === true || !!highlightLines?.size || hasLineStates || !!lineAnnotations,
      startLine,
      highlightLines,
      lineStates,
      lineAnnotations,
      includeTokens: false,
    };
    return Object.freeze({
      language, theme, startLine, lineNumberMode,
      sourceHighlightLines, highlightLines, sourceLineStates, lineStates,
      sourceLineAnnotations, lineAnnotations, renderOptions,
    });
  }

  highlightCodeBlock(source, options = {}) {
    const plan = this.codeBlockPlan(options);
    return this.runtime.highlightDetailed(source, plan.language, plan.renderOptions);
  }

  renderCodeBlock(source, options = {}) {
    const plan = this.codeBlockPlan(options);
    const result = this.runtime.highlightDetailed(source, plan.language, plan.renderOptions);
    const signature = resolveSyncSignature(options.ssrSignature, source, plan, result);
    return this.composeCodeBlock(source, options, result, plan, signature);
  }

  async renderCodeBlockAsync(source, options = {}) {
    const plan = this.codeBlockPlan(options);
    const result = await this.runtime.highlightAsync(source, plan.language, plan.renderOptions);
    const signature = await resolveAsyncSignature(options.ssrSignature, source, plan, result);
    return this.composeCodeBlock(source, options, result, plan, signature);
  }

  async composeCodeBlockAsync(source, options, result, plan = this.codeBlockPlan(options)) {
    const signature = await resolveAsyncSignature(options?.ssrSignature, source, plan, result);
    return this.composeCodeBlock(source, options, result, plan, signature);
  }

  composeCodeBlock(source, options = {}, result, plan = this.codeBlockPlan(options), signature = options.ssrSignature) {
    if (!result || typeof result.html !== 'string') throw new TypeError('composeCodeBlock() requires a highlighted result.');
    const metadata = createSsrMetadata(source, plan.language, {
      ...plan.renderOptions,
      ssrTrusted: options.ssrTrusted ?? this.config.ssr.trusted,
      ssrSignature: signature,
    }, result);
    const metaAttrs = attributes(ssrMetadataAttributes(metadata));
    const hostAttrs = [
      `lang="${escapeAttribute(plan.language)}"`, `theme="${escapeAttribute(plan.theme)}"`, 'ssr',
      options.file ? `file="${escapeAttribute(options.file)}"` : '',
      options.lineNumbers ? 'line-numbers' : '', options.wrap ? 'wrap' : '', options.picker ? 'picker' : '',
      options.profile ? `profile="${escapeAttribute(options.profile)}"` : '',
      rangeHostAttribute('highlight-lines', options.highlightLines),
      rangeHostAttribute('added-lines', options.addedLines || options.lineStates?.added),
      rangeHostAttribute('removed-lines', options.removedLines || options.lineStates?.removed),
      rangeHostAttribute('warning-lines', options.warningLines || options.lineStates?.warning),
      rangeHostAttribute('error-lines', options.errorLines || options.lineStates?.error),
      rangeHostAttribute('focus-lines', options.focusLines || options.lineStates?.focused || options.lineStates?.focus),
      plan.sourceLineAnnotations ? `line-annotations="${escapeAttribute(JSON.stringify(plan.sourceLineAnnotations))}"` : '',
      plan.startLine !== 1 ? `start-line="${plan.startLine}"` : '',
      plan.lineNumberMode === 'absolute' ? 'line-number-mode="absolute"' : '',
    ].filter(Boolean).join(' ');
    const script = String(source ?? '').replace(/<\/script/gi, '<\\/script');
    const includeFallback = options.includeFallback ?? this.config.ssr.includeFallback;
    const fallback = includeFallback ? `<pre><code ${metaAttrs}>${result.html}</code></pre>` : '';
    return `<docs-code ${hostAttrs}><script type="text/plain">${script}</script>${fallback}</docs-code>`;
  }

  registerLanguage(name, tokenizer, options = {}) { return this.runtime.registerLanguage(name, tokenizer, options); }
  registerTheme(name, theme, options = {}) { return registerTheme(name, theme, options); }
  importTheme(name, input, options = {}) {
    const imported = importVsCodeTheme(input, {
      fallbackTheme: this.theme(options.fallbackTheme || this.config.defaultTheme),
      name: options.name || name,
      strict: options.strict === true,
      scopedColors: options.scopedColors,
    });
    return options.register === false ? imported : this.registerTheme(name, imported, options);
  }
  validateTheme(theme, options = {}) { return validateTheme(theme, options); }
  auditTheme(theme, options = {}) { return auditThemeContrast(typeof theme === 'string' ? this.theme(theme) : theme, options); }
  theme(name) { return getTheme(name, this.config.defaultTheme); }
  languages() { return this.runtime.languages(); }
  themes() { return listThemes(); }
  clearCache() { this.runtime.clearCache(); return this; }
  freeze() { this.runtime.freeze(); return this; }

  async doctor(options = {}) {
    const checks = [];
    const probe = (name, fn) => { try { const value = fn(); checks.push({ ok: true, name, value }); } catch (error) { checks.push({ ok: false, name, error: { code: error.code || null, message: error.message } }); } };
    probe('runtime-health', () => this.runtime.health());
    probe('source-conservation', () => this.runtime.tokenizeDetailed('<a href=/foo>', 'html', { throwOnError: true }).tokens.map((token) => token.value).join('') === '<a href=/foo>');
    probe('rawpress', () => this.runtime.highlight('{{ $value }}', 'rawpress').includes('rp-token'));
    probe('theme', () => !!getTheme(this.config.defaultTheme));
    probe('line-ranges', () => parseHighlightLines('1,3-5', { maxRanges: 10, maxSpan: 10 }).has(4));
    const report = Object.freeze({ ok: checks.every((check) => check.ok), checkedAt: new Date().toISOString(), profile: this.config.profile, checks: Object.freeze(checks), health: this.health() });
    if (options.emit !== false) this.emit('code-highlighter:doctor', report);
    return report;
  }

  benchmark(options = {}) {
    const iterations = Math.max(1, Number(options.iterations) || 1_000);
    const source = String(options.source || `export class Example { async run(value) { return await Promise.resolve(value ?? 42); } }`);
    const language = options.language || 'js';
    for (let index = 0; index < Math.min(100, iterations); index++) this.runtime.highlight(source, language, { cache: false });
    const started = now();
    for (let index = 0; index < iterations; index++) this.runtime.highlight(source, language, { cache: false });
    const durationMs = now() - started;
    return Object.freeze({ iterations, language, sourceBytes: byteLength(source), durationMs, operationsPerSecond: iterations / (durationMs / 1_000), averageMs: durationMs / iterations });
  }

  health() { return Object.freeze({ ...this.runtime.health(), enabled: this.config.enabled, themes: listThemes().length, closed: this.closed }); }
  snapshot() { return Object.freeze({ config: redactConfig(this.config), runtime: this.runtime.snapshot(), themes: themeSnapshot(), studio: this.studio.snapshot() }); }
  metrics() { return this.runtime.metrics.snapshot(); }
  prometheus() { return this.runtime.metrics.prometheus(); }

  options(options) {
    return {
      profile: options.profile || this.config.profile,
      limits: { ...this.config.limits, ...(options.limits || {}) },
      maxOutputBytes: options.maxOutputBytes || this.config.limits.maxOutputBytes,
      ...options,
    };
  }
  emit(event, payload) { try { return this.events?.dispatch?.(event, payload) ?? this.events?.emit?.(event, payload); } catch { return false; } }
  close() { if (this.closed) return; this.closed = true; this.runtime.close(); }
  async [Symbol.asyncDispose]() { this.close(); }
}



function normalizeRange(value, options) {
  if (!value) return null;
  if (typeof value === 'string') return parseHighlightLines(value, options);
  if (value instanceof LineRangeSet) return value;
  if (typeof value[Symbol.iterator] === 'function') {
    const intervals = [];
    for (const line of value) {
      const number = Number(line);
      if (Number.isSafeInteger(number) && number > 0) intervals.push([number, number]);
    }
    return new LineRangeSet(intervals, options);
  }
  if (typeof value.has === 'function') return value;
  return null;
}
function shiftRange(range, offset, options) {
  if (!range || !offset) return range || null;
  if (typeof range.shift === 'function') return range.shift(offset);
  if (typeof range[Symbol.iterator] !== 'function') return range;
  const intervals = [];
  for (const line of range) {
    const number = Number(line);
    if (Number.isSafeInteger(number) && number > 0) intervals.push([number + offset, number + offset]);
  }
  return new LineRangeSet(intervals, options);
}
function normalizeLineAnnotations(value, options = {}) {
  if (!value) return null;
  let source = value;
  if (typeof value === 'string') {
    try { source = JSON.parse(value); }
    catch (cause) { throw new TypeError(`Line annotations must be valid JSON: ${cause.message}`); }
  }
  const entries = source instanceof Map ? [...source.entries()] : Object.entries(source || {});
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
function shiftLineAnnotations(value, offset) {
  if (!value || !offset) return value || null;
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([line, annotation]) => [String(Number(line) + offset), annotation])));
}
function rangeHostAttribute(name, value) {
  if (!value) return '';
  let rendered = typeof value === 'string' ? value : '';
  if (!rendered && value instanceof LineRangeSet) rendered = value.toString();
  if (!rendered && typeof value[Symbol.iterator] === 'function') {
    try { rendered = new LineRangeSet([...value].map((line) => [Number(line), Number(line)])).toString(); } catch {}
  }
  if (!rendered && value.toString && value.toString !== Object.prototype.toString) rendered = value.toString();
  return rendered && rendered !== '[object Set]' && rendered !== '[object Object]' ? `${name}="${escapeAttribute(rendered)}"` : '';
}

function signatureContext(source, plan, result) {
  return {
    source: String(source ?? ''),
    language: result.language,
    result,
    renderOptions: plan.renderOptions,
  };
}
function resolveSyncSignature(signer, source, plan, result) {
  const value = typeof signer === 'function' ? signer(signatureContext(source, plan, result)) : signer;
  if (value && typeof value.then === 'function') {
    throw new TypeError('Asynchronous SSR signature functions require renderCodeBlockAsync() or composeCodeBlockAsync().');
  }
  return value;
}
async function resolveAsyncSignature(signer, source, plan, result) {
  return typeof signer === 'function' ? await signer(signatureContext(source, plan, result)) : signer;
}

function normalizeConfig(input) {
  return Object.freeze({
    enabled: input.enabled !== false,
    profile: input.profile || 'enterprise',
    defaultLanguage: input.defaultLanguage || 'rawpress',
    defaultTheme: input.defaultTheme || 'rawnode-auto',
    freezeInProduction: input.freezeInProduction !== false,
    limits: Object.freeze({ maxSourceBytes: 8 * 1024 * 1024, maxLines: 250_000, maxTokens: 1_000_000, maxOutputBytes: 32 * 1024 * 1024, maxHighlightRanges: 2_048, maxHighlightSpan: 250_000, deadlineMs: 15_000, ...(input.limits || {}) }),
    cache: Object.freeze({ enabled: true, maxItems: 2_048, maxBytes: 64 * 1024 * 1024, ...(input.cache || {}) }),
    worker: Object.freeze({ enabled: true, thresholdBytes: 64 * 1024, timeoutMs: 30_000, maxQueued: 256, ...(input.worker || {}) }),
    ssr: Object.freeze({ enabled: true, trusted: false, includeFallback: true, ...(input.ssr || {}) }),
    observability: Object.freeze({ enabled: true, prefix: 'rawnode_code_highlighter', slowMs: 25, historyLimit: 256, ...(input.observability || {}) }),
    studio: Object.freeze({ enabled: true, ...(input.studio || {}) }),
  });
}
function safeResolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key) ?? null; } catch { return null; } }
function attributes(values) { return Object.entries(values).map(([key, value]) => `${key}="${escapeAttribute(value)}"`).join(' '); }
function summary(result, totalMs) { return { language: result.language, sourceBytes: result.sourceBytes, durationMs: result.durationMs, totalMs, cache: result.cache, fallback: result.fallback }; }
function redactConfig(config) { return { ...config }; }

export default CodeHighlighterManager;

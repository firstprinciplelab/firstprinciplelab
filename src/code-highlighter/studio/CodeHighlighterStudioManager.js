'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { byteLength, fnv1a64 } from '../../../resources/assets/js/highlighter/core/safe.js';

export class CodeHighlighterStudioManager {
  constructor(options = {}) {
    this.manager = options.manager || null;
    this.root = path.resolve(options.root || process.cwd());
    this.historyLimit = Math.max(10, Number(options.historyLimit) || 256);
    this.history = [];
  }

  inspect(source, language = 'rawpress', options = {}) {
    this.assertManager();
    const result = this.manager.tokenizeDetailed(source, language, { ...options, throwOnError: options.throwOnError !== false });
    const scopes = Object.create(null);
    for (const token of result.tokens) scopes[token.type] = (scopes[token.type] || 0) + 1;
    return this.record('inspect', Object.freeze({ language: result.language, sourceBytes: result.sourceBytes, sourceHash: result.sourceHash, durationMs: result.durationMs, tokens: result.tokens, tokenCounts: Object.freeze(scopes) }));
  }

  compare(source, language = 'js', options = {}) {
    this.assertManager();
    const compatibility = this.manager.highlightDetailed(source, language, { ...options, profile: 'compat', cache: false });
    const enterprise = this.manager.highlightDetailed(source, options.enterpriseLanguage || language, { ...options, profile: 'enterprise', cache: false });
    return this.record('compare', Object.freeze({
      language,
      identical: compatibility.html === enterprise.html,
      compatibility: summarize(compatibility),
      enterprise: summarize(enterprise),
      compatibilityHtml: options.includeHtml ? compatibility.html : undefined,
      enterpriseHtml: options.includeHtml ? enterprise.html : undefined,
    }));
  }

  themeMatrix(source, language = 'rawpress', options = {}) {
    this.assertManager();
    const html = this.manager.highlight(source, language, { ...options, detailed: false });
    return this.record('theme-matrix', Object.freeze({
      sourceHash: fnv1a64(source), language, html,
      themes: Object.freeze(this.manager.themes().map((theme) => Object.freeze({ ...theme, valid: !!this.manager.theme(theme.key) }))),
    }));
  }

  validateTheme(theme, options = {}) { this.assertManager(); return this.record('theme-validation', this.manager.validateTheme(theme, options)); }
  auditTheme(theme, options = {}) { this.assertManager(); return this.record('theme-contrast', this.manager.auditTheme(theme, options)); }
  importTheme(name, input, options = {}) { this.assertManager(); return this.record('theme-import', this.manager.importTheme(name, input, options)); }

  validateGrammar(name, options = {}) {
    this.assertManager();
    const definition = this.manager.runtime.registry.get(name);
    if (!definition) return this.record('grammar-validation', Object.freeze({ ok: false, language: name, issues: [{ level: 'error', code: 'LANGUAGE_NOT_FOUND' }] }));
    const fixtures = options.fixtures || ['', 'x', '<a href=/foo>', '"unterminated', '{', '\0', 'é中'];
    const issues = [];
    for (const source of fixtures) {
      try {
        const result = this.manager.tokenizeDetailed(source, name, { throwOnError: true, cache: false });
        const reconstructed = result.tokens.map((token) => token.value).join('');
        if (reconstructed !== source) issues.push({ level: 'error', code: 'SOURCE_CONSERVATION', sourceHash: fnv1a64(source) });
      } catch (error) { issues.push({ level: 'error', code: error.code || 'TOKENIZER_ERROR', message: error.message, sourceHash: fnv1a64(source) }); }
    }
    return this.record('grammar-validation', Object.freeze({ ok: !issues.length, language: name, version: definition.version, fixtures: fixtures.length, issues: Object.freeze(issues) }));
  }

  async inspectFile(file, options = {}) {
    const absolute = resolveWithin(this.root, file);
    const source = await readFile(absolute, 'utf8');
    const detection = this.manager.detect(source, { filename: absolute });
    return this.inspect(source, options.language || detection.language, { ...options, file: path.relative(this.root, absolute).replaceAll('\\', '/'), detection });
  }

  benchmark(options = {}) { this.assertManager(); return this.record('benchmark', this.manager.benchmark(options)); }
  doctor(options = {}) { this.assertManager(); return this.manager.doctor(options); }
  snapshot() { return Object.freeze({ root: this.root, historyLimit: this.historyLimit, history: Object.freeze([...this.history]), manager: this.manager?.health?.() || null }); }
  clear() { this.history.length = 0; }

  record(kind, value) {
    const entry = Object.freeze({ id: `${Date.now().toString(36)}-${this.history.length.toString(36)}`, kind, at: Date.now(), value });
    this.history.push(entry); if (this.history.length > this.historyLimit) this.history.splice(0, this.history.length - this.historyLimit); return value;
  }
  assertManager() { if (!this.manager) throw new TypeError('CodeHighlighterStudioManager requires a manager.'); }
}
function summarize(result) { return Object.freeze({ language: result.language, sourceBytes: result.sourceBytes, durationMs: result.durationMs, cache: result.cache, fallback: result.fallback, outputBytes: byteLength(result.html) }); }
function resolveWithin(root, file) { const absolute = path.resolve(root, String(file)); const relative = path.relative(root, absolute); if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Studio file resolves outside the application root.'); return absolute; }
export default CodeHighlighterStudioManager;

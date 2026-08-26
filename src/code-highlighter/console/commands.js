'use strict';

import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

class BaseCommand {
  constructor(app) { this.app = app; }
  manager() { return resolve(this.app, 'code-highlighter'); }
}

export class CodeHighlighterDoctorCommand extends BaseCommand {
  signature = 'highlighter:doctor {--strict}';
  description = 'Inspect RawNode Code Highlighter health, contracts, limits, grammars, themes, and SSR readiness.';
  async handle(options = {}) { const report = await this.manager().doctor({ emit: true }); if (options.strict && !report.ok) throw Object.assign(new Error('Code-highlighter doctor failed.'), { code: 'HIGHLIGHTER_DOCTOR_FAILED', report }); return report; }
}
export class CodeHighlighterLanguagesCommand extends BaseCommand {
  signature = 'highlighter:languages {--json}'; description = 'List registered code-highlighter languages, aliases, versions, extensions, and worker capabilities.';
  async handle() { return this.manager().languages(); }
}
export class CodeHighlighterThemesCommand extends BaseCommand {
  signature = 'highlighter:themes {--json}'; description = 'List normalized code-highlighter themes and schemes.';
  async handle() { return this.manager().themes(); }
}
export class CodeHighlighterThemeValidateCommand extends BaseCommand {
  signature = 'highlighter:theme:validate {file} {--strict}'; description = 'Validate a JSON RawNode or VS Code-style code theme.';
  async handle(file, options = {}) { const absolute = within(rootOf(this.app), file); const theme = JSON.parse(await readFile(absolute, 'utf8')); return this.manager().validateTheme(theme, { strict: options.strict === true }); }
}
export class CodeHighlighterThemeContrastCommand extends BaseCommand {
  signature = 'highlighter:theme:contrast {theme=rawnode-auto}'; description = 'Audit a registered code theme for resolvable foreground/background contrast.';
  async handle(theme = 'rawnode-auto', options = {}) { return this.manager().auditTheme(theme || 'rawnode-auto', options); }
}
export class CodeHighlighterThemeImportCommand extends BaseCommand {
  signature = 'highlighter:theme:import {file} {name?} {--strict} {--register}'; description = 'Convert a VS Code theme JSON file into the RawNode theme contract.';
  async handle(file, name = null, options = {}) {
    const absolute = within(rootOf(this.app), file); const source = JSON.parse(await readFile(absolute, 'utf8'));
    const key = safeName(name || source.name || path.basename(absolute, path.extname(absolute)));
    return this.manager().importTheme(key, source, { strict: options.strict === true, register: options.register === true });
  }
}
export class CodeHighlighterGrammarValidateCommand extends BaseCommand {
  signature = 'highlighter:grammar:validate {language}'; description = 'Verify tokenizer completion, source conservation, limits, and malformed-input behavior.';
  async handle(language, options = {}) { return this.manager().studio.validateGrammar(language, options); }
}
export class CodeHighlighterBenchCommand extends BaseCommand {
  signature = 'highlighter:bench {--iterations=1000} {--language=js}'; description = 'Run the zero-dependency code-highlighter microbenchmark.';
  async handle(options = {}) { return this.manager().benchmark({ iterations: Number(options.iterations) || 1_000, language: options.language || 'js' }); }
}
export class CodeHighlighterSnapshotCommand extends BaseCommand {
  signature = 'highlighter:snapshot'; description = 'Display code-highlighter configuration, cache, metrics, diagnostics, registries, and Studio state.';
  async handle() { return this.manager().snapshot(); }
}
export class CodeHighlighterSsrVerifyCommand extends BaseCommand {
  signature = 'highlighter:ssr:verify {file} {--language=auto}'; description = 'Render a source file through the SSR contract and verify metadata generation.';
  async handle(file, options = {}) { const absolute = within(rootOf(this.app), file); const source = await readFile(absolute, 'utf8'); const language = options.language === 'auto' || !options.language ? this.manager().detect(source, { filename: absolute }).language : options.language; const html = this.manager().renderCodeBlock(source, { language, file: path.basename(absolute), lineNumbers: true }); return { ok: /data-rn-highlight-source-hash=/.test(html), language, sourceBytes: Buffer.byteLength(source), htmlBytes: Buffer.byteLength(html) }; }
}
export class CodeHighlighterMakeLanguageCommand extends BaseCommand {
  signature = 'make:highlighter-language {name} {--force}'; description = 'Generate a source-conserving RawNode code-highlighter language pack.';
  async handle(name, options = {}) {
    const slug = safeName(name); const root = rootOf(this.app); const file = path.join(root, 'resources/assets/js/highlighter/languages', `${slug}.js`); await mkdir(path.dirname(file), { recursive: true });
    const source = `'use strict';\n\n/** Generated RawNode language pack. Every source character must appear in exactly one token. */\nexport function tokenize${pascal(slug)}(source) {\n  const code = String(source ?? '');\n  return code ? [{ type: 'text', value: code }] : [];\n}\n\nexport default tokenize${pascal(slug)};\n`;
    if (!options.force) { try { await readFile(file); throw Object.assign(new Error(`File already exists: ${file}`), { code: 'FILE_EXISTS' }); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
    await writeFile(file, source, 'utf8'); return { ok: true, file: path.relative(root, file).replaceAll('\\', '/') };
  }
}
export class CodeHighlighterMakeThemeCommand extends BaseCommand {
  signature = 'make:highlighter-theme {name} {--force}'; description = 'Generate a complete RawNode code-highlighter theme definition.';
  async handle(name, options = {}) {
    const slug = safeName(name); const root = rootOf(this.app); const file = path.join(root, 'resources/assets/js/highlighter/themes', `${slug}.json`); await mkdir(path.dirname(file), { recursive: true });
    const base = this.manager().theme('rawnode-emerald'); const source = `${JSON.stringify({ name: pascal(slug), scheme: base.scheme, font: base.font, colors: base.colors }, null, 2)}\n`;
    if (!options.force) { try { await readFile(file); throw Object.assign(new Error(`File already exists: ${file}`), { code: 'FILE_EXISTS' }); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
    await writeFile(file, source, 'utf8'); return { ok: true, file: path.relative(root, file).replaceAll('\\', '/') };
  }
}

export const CODE_HIGHLIGHTER_COMMANDS = Object.freeze([
  CodeHighlighterDoctorCommand, CodeHighlighterLanguagesCommand, CodeHighlighterThemesCommand,
  CodeHighlighterThemeValidateCommand, CodeHighlighterThemeContrastCommand, CodeHighlighterThemeImportCommand,
  CodeHighlighterGrammarValidateCommand, CodeHighlighterBenchCommand,
  CodeHighlighterSnapshotCommand, CodeHighlighterSsrVerifyCommand, CodeHighlighterMakeLanguageCommand,
  CodeHighlighterMakeThemeCommand,
]);

function resolve(app, key) { try { return app?.resolve?.(key) ?? app?.container?.resolve?.(key); } catch { return null; } }
function rootOf(app) { return path.resolve(app?.rootPath || app?.basePath || process.cwd()); }
function within(root, file) { const absolute = path.resolve(root, String(file)); const relative = path.relative(root, absolute); if (relative.startsWith('..') || path.isAbsolute(relative)) throw new Error('Path resolves outside application root.'); return absolute; }
function safeName(value) { const name = String(value || '').trim().replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/[^a-z0-9]+/gi, '-').replace(/^-+|-+$/g, '').toLowerCase(); if (!name) throw new TypeError('A valid name is required.'); return name; }
function pascal(value) { return String(value).split(/[-_.]+/).filter(Boolean).map((part) => part[0].toUpperCase() + part.slice(1)).join(''); }

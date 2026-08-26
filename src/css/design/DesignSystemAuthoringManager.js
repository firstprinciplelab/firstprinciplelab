'use strict';
import { createHash } from 'node:crypto';
import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { TokenRegistry } from './TokenRegistry.js';
import { ThemeRegistry } from './ThemeRegistry.js';
import { AtomicCssCompiler } from './AtomicCssCompiler.js';
import { RecipeRegistry } from './RecipeRegistry.js';
import { DesignSystemSchemaValidator } from './DesignSystemSchemaValidator.js';

function stable(value) { if (Array.isArray(value)) return value.map(stable); if (!value || typeof value !== 'object') return value; return Object.fromEntries(Object.keys(value).sort().map((key) => [key, stable(value[key])])); }
function stringify(value, spacing = 2) { return JSON.stringify(stable(value), null, spacing); }
function digest(value) { return createHash('sha256').update(stringify(value, 0)).digest('hex'); }
function inside(root, file) { const relative = path.relative(root, file); return relative === '' || (!relative.startsWith('..') && !path.isAbsolute(relative)); }
function tokenRefs(value, out = []) { if (typeof value === 'string') { for (const match of value.matchAll(/\$([A-Za-z0-9._-]+)/g)) out.push(match[1]); return out; } if (Array.isArray(value)) { for (const item of value) tokenRefs(item, out); return out; } if (value && typeof value === 'object') for (const child of Object.values(value)) tokenRefs(child, out); return out; }

export class DesignSystemAuthoringManager {
  constructor(options = {}) { this.manager = options.manager; this.root = path.resolve(options.root || this.manager?.root || process.cwd()); this.path = options.path || 'resources/design-system/rawnode-css.json'; this.maxBytes = Math.max(1024, Number(options.maxBytes || 8 * 1024 * 1024)); this.allowWrite = options.allowWrite !== false; this.schema = options.schemaValidator || new DesignSystemSchemaValidator(); }

  document() {
    const css = this.manager;
    return Object.freeze({ schemaVersion: 1, name: 'RawNode Design System', tokens: css.tokens.snapshot(), themes: css.themes.snapshot(), recipes: css.recipes.snapshot(), identity: digest({ tokens: css.tokens.snapshot(), themes: css.themes.snapshot(), recipes: css.recipes.snapshot() }) });
  }

  validate(input = {}) {
    const document = normalize(input); const issues = [...this.schema.validate(document).issues]; const tokenNames = new Set(Object.keys(document.tokens));
    for (const [theme, definition] of Object.entries(document.themes)) for (const ref of tokenRefs(definition.values || definition)) if (!tokenNames.has(ref)) issues.push({ level: 'warning', code: 'CSS_DESIGN_TOKEN_REFERENCE_MISSING', theme, token: ref });
    for (const [recipe, definition] of Object.entries(document.recipes)) for (const ref of tokenRefs(definition)) if (!tokenNames.has(ref)) issues.push({ level: 'warning', code: 'CSS_DESIGN_RECIPE_TOKEN_REFERENCE_MISSING', recipe, token: ref });
    const bytes = Buffer.byteLength(stringify(document, 0)); if (bytes > this.maxBytes) issues.push({ level: 'error', code: 'CSS_DESIGN_DOCUMENT_BYTES', bytes, maxBytes: this.maxBytes });
    return Object.freeze({ ok: !issues.some((issue) => issue.level === 'error'), bytes, issues: Object.freeze(issues) });
  }

  preview(input = {}) {
    const document = normalize(input); const report = this.validate(document); if (!report.ok) return Object.freeze({ ok: false, report });
    const prefix = this.manager?.configuration?.get?.('tokens.prefix', 'rn') || 'rn';
    const tokens = new TokenRegistry({ prefix, maxTokens: this.manager?.configuration?.get?.('limits.maxTokens', 100000) || 100000 }); tokens.defineMany(document.tokens);
    const themes = new ThemeRegistry({ tokens, attribute: this.manager?.configuration?.get?.('themes.attribute', 'data-rn-theme') || 'data-rn-theme', maxThemes: this.manager?.configuration?.get?.('limits.maxThemes', 1000) || 1000 });
    for (const [name, value] of Object.entries(document.themes)) themes.define(name, value.values || value, value.options || {});
    const atomic = new AtomicCssCompiler({ prefix: this.manager?.configuration?.get?.('atomic.prefix', 'rn-a') || 'rn-a', layer: this.manager?.configuration?.get?.('atomic.layer', 'rawnode.utilities') || 'rawnode.utilities', tokenResolver: (name) => tokens.ref(name) });
    const recipes = new RecipeRegistry({ atomic, maxRecipes: this.manager?.configuration?.get?.('limits.maxRecipes', 10000) || 10000 }); for (const [name, definition] of Object.entries(document.recipes)) recipes.define(name, definition);
    return Object.freeze({ ok: true, report, identity: digest(document), cssText: [tokens.toCss(this.manager?.configuration?.get?.('rootSelector', ':root') || ':root'), themes.allCss(), atomic.cssText()].filter(Boolean).join('\n'), tokens: tokens.snapshot(), themes: themes.snapshot(), recipes: recipes.snapshot() });
  }

  diff(input = {}) { const next = normalize(input); const current = normalize(this.document()); return Object.freeze({ changed: stringify(current, 0) !== stringify(next, 0), current: digest(current), next: digest(next), counts: { tokens: Object.keys(next.tokens).length, themes: Object.keys(next.themes).length, recipes: Object.keys(next.recipes).length } }); }
  export(input = {}, options = {}) { const document = normalize(input); if (options.format === 'esm') return `export default ${stringify(document, 2)};\n`; return `${stringify(document, 2)}\n`; }
  async write(input = {}, options = {}) { if (!this.allowWrite) throw Object.assign(new Error('Design-system writes are disabled.'), { code: 'CSS_DESIGN_WRITE_DISABLED' }); const target = path.resolve(this.root, options.path || this.path); if (!inside(this.root, target)) throw Object.assign(new Error('Design-system path is outside the application root.'), { code: 'CSS_DESIGN_PATH_OUTSIDE_ROOT' }); const text = this.export(input, { format: options.format }); if (Buffer.byteLength(text) > this.maxBytes) throw Object.assign(new RangeError('Design-system document exceeds byte limit.'), { code: 'CSS_DESIGN_DOCUMENT_BYTES' }); await mkdir(path.dirname(target), { recursive: true }); const temporary = `${target}.${process.pid}.${Date.now()}.tmp`; await writeFile(temporary, text, { mode: 0o600 }); await rename(temporary, target); return Object.freeze({ ok: true, path: target, bytes: Buffer.byteLength(text), identity: digest(normalize(input)) }); }
}

function normalize(input = {}) {
  const tokens = input.tokens?.tokens ? Object.fromEntries(input.tokens.tokens.map((entry) => [entry.name, entry.value])) : (input.tokens && !Array.isArray(input.tokens) ? structuredClone(input.tokens) : {});
  const themes = input.themes?.themes ? Object.fromEntries(input.themes.themes.map((entry) => [entry.name, { values: entry.values || entry.resolved || {}, options: { extends: entry.extends || null } }])) : (input.themes && !Array.isArray(input.themes) ? structuredClone(input.themes) : {});
  const recipes = input.recipes?.recipes ? Object.fromEntries(input.recipes.recipes.map((entry) => [entry.name || entry.id, entry.definition || entry])) : (input.recipes && !Array.isArray(input.recipes) ? structuredClone(input.recipes) : {});
  return { schemaVersion: 1, name: input.name || 'RawNode Design System', schema: structuredClone(input.schema || {}), contracts: structuredClone(input.contracts || {}), tokens, themes, recipes };
}

export default DesignSystemAuthoringManager;

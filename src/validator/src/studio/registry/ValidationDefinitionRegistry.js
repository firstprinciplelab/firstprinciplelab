'use strict';

const path = require('node:path');
const { readdir, stat } = require('node:fs/promises');
const { pathToFileURL } = require('node:url');
const { cloneSafe, inside, resolveInside } = require('../../platform/support');

const SUPPORTED_KINDS = new Set(['validation-schema', 'validation-story', 'validation-rule']);

async function walk(root, options = {}, output = []) {
  let entries;
  try { entries = await readdir(root, { withFileTypes: true }); }
  catch (error) { if (error?.code === 'ENOENT') return output; throw error; }
  for (const entry of entries.sort((left, right) => left.name.localeCompare(right.name))) {
    if (output.length >= options.maxFiles) break;
    const absolute = path.join(root, entry.name);
    if (entry.isDirectory()) {
      if (options.recursive !== false) await walk(absolute, options, output);
    } else if (entry.isFile() && options.extensions.has(path.extname(entry.name).toLowerCase())) output.push(absolute);
  }
  return output;
}

function definitionFrom(module) {
  const candidates = [module?.default, ...Object.values(module || {})];
  for (const candidate of candidates) {
    if (candidate && typeof candidate.describe === 'function') {
      try {
        const value = candidate.describe();
        if (SUPPORTED_KINDS.has(value?.kind)) return value;
      } catch {}
    }
  }
  return null;
}

class ValidationDefinitionRegistry {
  constructor(options = {}) {
    this.root = path.resolve(options.root || process.cwd());
    this.paths = (options.paths || [
      'app/Validation/Schemas',
      'app/Validation/Rules',
      'app/Validation/Stories',
    ]).map((entry) => resolveInside(this.root, entry, 'Validation discovery path'));
    this.maxDefinitions = Math.max(1, Number(options.maxDefinitions || 10_000));
    this.maxFiles = Math.max(1, Number(options.maxFiles || 30_000));
    this.recursive = options.recursive !== false;
    this.extensions = new Set(options.extensions || ['.js', '.mjs', '.cjs']);
    this.values = new Map();
    this.generation = 0;
    this.discovered = false;
    this.frozen = false;
    this.issues = [];
  }

  register(input, options = {}) {
    if (this.frozen) throw Object.assign(new Error('Validation definition registry is frozen.'), { code: 'VALIDATION_REGISTRY_FROZEN' });
    const value = typeof input?.describe === 'function' ? input.describe() : input;
    if (!value?.kind || !value?.id || !SUPPORTED_KINDS.has(value.kind)) throw new TypeError('Validation definition requires a supported kind and stable id.');
    const key = `${value.kind}:${value.id}`;
    if (this.values.has(key) && options.replace !== true) throw Object.assign(new Error(`Validation definition [${key}] already exists.`), { code: 'VALIDATION_DEFINITION_DUPLICATE' });
    if (!this.values.has(key) && this.values.size >= this.maxDefinitions) throw new RangeError(`Validation definitions exceed ${this.maxDefinitions}.`);
    this.values.set(key, value);
    this.generation++;
    return value;
  }

  registerSchema(id, schema, options = {}) {
    return this.register(Object.freeze({
      kind: 'validation-schema', id: String(id), version: String(options.version || '1.0.0'),
      description: String(options.description || ''), schema, messages: cloneSafe(options.messages || {}),
      attributes: cloneSafe(options.attributes || {}), tags: Object.freeze([...(options.tags || [])]),
      targets: Object.freeze([...(options.targets || ['node', 'browser'])]),
      browser: Object.freeze({ expose: options.browser?.expose !== false, mode: options.browser?.mode || 'hybrid', sensitiveFields: Object.freeze([...(options.browser?.sensitiveFields || [])]), metadata: cloneSafe(options.browser?.metadata || {}) }),
      metadata: cloneSafe(options.metadata || {}), source: options.source || null,
    }), options);
  }

  registerStory(id, schema, data, options = {}) {
    return this.register(Object.freeze({
      kind: 'validation-story', id: String(id), schema: String(schema), description: String(options.description || ''),
      data: Object.freeze(cloneSafe(data || {})), context: Object.freeze(cloneSafe(options.context || {})),
      expected: Object.freeze(cloneSafe(options.expected || {})), tags: Object.freeze([...(options.tags || [])]), source: options.source || null,
    }), options);
  }

  get(id, kind = null) {
    if (kind) return this.values.get(`${kind}:${id}`) || null;
    const matches = this.all().filter((entry) => entry.id === String(id));
    return matches.length === 1 ? matches[0] : null;
  }
  schema(id) { return this.get(id, 'validation-schema'); }
  story(id) { return this.get(id, 'validation-story'); }
  rule(id) { return this.get(id, 'validation-rule'); }
  has(id, kind = null) { return this.get(id, kind) !== null; }
  all(kind = null) { return [...this.values.values()].filter((entry) => !kind || entry.kind === kind).sort((left, right) => `${left.kind}:${left.id}`.localeCompare(`${right.kind}:${right.id}`)); }
  schemas() { return this.all('validation-schema'); }
  stories() { return this.all('validation-story'); }
  rules() { return this.all('validation-rule'); }

  async discover(options = {}) {
    const issues = [];
    for (const root of this.paths) {
      if (!inside(this.root, root)) throw new Error('Validation discovery path escaped application root.');
      for (const file of await walk(root, { maxFiles: this.maxFiles, recursive: this.recursive, extensions: this.extensions })) {
        try {
          const information = await stat(file);
          if (!information.isFile()) continue;
          const url = pathToFileURL(file);
          if (options.refresh === true) url.searchParams.set('rawnode_validator_refresh', `${Date.now()}-${this.generation}`);
          const module = await import(url.href);
          const definition = definitionFrom(module);
          if (!definition) continue;
          this.register(definition, { replace: options.replace === true });
        } catch (error) {
          issues.push({ code: 'VALIDATOR_DEFINITION_LOAD_FAILED', severity: 'error', file: path.relative(this.root, file).replaceAll('\\', '/'), message: error?.message || String(error) });
          if (options.failFast === true) throw error;
        }
      }
    }
    this.discovered = true;
    this.issues = issues;
    return { ok: !issues.some((issue) => issue.severity === 'error'), definitions: this.values.size, issues };
  }

  freeze() { this.frozen = true; return this; }
  snapshot() { return { generation: this.generation, discovered: this.discovered, frozen: this.frozen, counts: { schemas: this.schemas().length, stories: this.stories().length, rules: this.rules().length }, definitions: this.all().map((entry) => ({ kind: entry.kind, id: entry.id, version: entry.version || null, description: entry.description || '', tags: [...(entry.tags || [])] })), issues: cloneSafe(this.issues) }; }
}

module.exports = { ValidationDefinitionRegistry };

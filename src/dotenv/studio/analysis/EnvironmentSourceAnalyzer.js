'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { exists, fileMode, parseEnvText, rootOf, within } from '../support/index.js';

export const DEFAULT_SOURCE_PLAN = Object.freeze([
  Object.freeze({ id: 'bootstrap', role: 'bootstrap', priority: 10, path: '.env' }),
  Object.freeze({ id: 'fragments', role: 'fragment', priority: 20, directory: '.env.d' }),
  Object.freeze({ id: 'environment', role: 'environment', priority: 30, template: '.env.environments/{environment}.env' }),
  Object.freeze({ id: 'local', role: 'local', priority: 40, path: '.env.local' }),
  Object.freeze({ id: 'environment-local', role: 'environment-local', priority: 50, template: '.env.{environment}.local' }),
  Object.freeze({ id: 'secret', role: 'secret', priority: 60, path: '.env.secrets.local' }),
  Object.freeze({ id: 'process', role: 'process', priority: 70, virtual: true }),
]);

function sourceRoleFor(relative) {
  const value = relative.replaceAll('\\', '/');
  if (value === '.env') return 'bootstrap';
  if (value.startsWith('.env.d/')) return 'fragment';
  if (value.startsWith('.env.environments/')) return 'environment';
  if (/^\.env\.[^.]+\.local$/.test(value)) return 'environment-local';
  if (value === '.env.local') return 'local';
  if (value.includes('secret')) return 'secret';
  return 'file';
}

export class EnvironmentSourceAnalyzer {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = rootOf(this.app, options.root);
    this.environment = String(options.environment || process.env.APP_ENV || process.env.NODE_ENV || 'development');
    this.maxFragments = Math.max(1, Number(options.maxFragments) || 256);
  }

  async sourcePlan(manager = null) {
    const providerPlan = manager?.sourcePlan?.({ full: true }) || manager?.sourcePlan?.() || null;
    if (providerPlan?.sources) return providerPlan;
    const sources = [];
    for (const item of DEFAULT_SOURCE_PLAN) {
      if (item.virtual) { sources.push({ ...item, exists: true, relativePath: null }); continue; }
      if (item.directory) {
        const directory = within(this.root, item.directory);
        try {
          const { readdir } = await import('node:fs/promises');
          const entries = (await readdir(directory, { withFileTypes: true })).filter((entry) => entry.isFile() && entry.name.endsWith('.env')).sort((a, b) => a.name.localeCompare(b.name)).slice(0, this.maxFragments);
          entries.forEach((entry, index) => sources.push({ id: `${item.id}:${entry.name}`, role: item.role, priority: item.priority + index / 1_000, relativePath: `${item.directory}/${entry.name}`, path: path.join(directory, entry.name), exists: true }));
        } catch {}
        continue;
      }
      const relativePath = (item.template || item.path).replace('{environment}', this.environment);
      const absolute = within(this.root, relativePath);
      sources.push({ ...item, relativePath, path: absolute, exists: await exists(absolute) });
    }
    return Object.freeze({ version: 1, environment: this.environment, sources: Object.freeze(sources.sort((a, b) => a.priority - b.priority)) });
  }

  async inspect(plan) {
    const reports = [];
    for (const source of plan?.sources || []) {
      if (!source.path || source.virtual || source.exists === false) continue;
      const text = await readFile(source.path, 'utf8');
      const parsed = parseEnvText(text, source.relativePath || source.path);
      reports.push(Object.freeze({
        id: source.id,
        role: source.role || sourceRoleFor(source.relativePath || source.path),
        relativePath: source.relativePath || path.relative(this.root, source.path).replaceAll('\\', '/'),
        priority: source.priority,
        mode: await fileMode(source.path),
        keys: Object.freeze(parsed.entries.map((entry) => Object.freeze({ key: entry.key, line: entry.line, secretLike: entry.secretLike, valueHash: entry.valueHash }))),
        duplicates: Object.freeze(parsed.duplicates),
      }));
    }
    return Object.freeze(reports);
  }

  async analyze(registry, manager = null) {
    const plan = await this.sourcePlan(manager);
    const sources = await this.inspect(plan);
    const declared = new Map(registry.variables().map((variable) => [variable.key, variable]));
    const ownership = [];
    const unknown = [];
    const misplaced = [];
    const duplicates = [];
    const seen = new Map();
    for (const source of sources) {
      duplicates.push(...source.duplicates);
      for (const item of source.keys) {
        const variable = declared.get(item.key);
        ownership.push(Object.freeze({ key: item.key, module: variable?.module || null, source: source.relativePath, role: source.role, line: item.line }));
        if (!variable) unknown.push(Object.freeze({ key: item.key, source: source.relativePath, role: source.role, line: item.line }));
        else if (variable.allowedSources?.length && !variable.allowedSources.includes(source.role)) misplaced.push(Object.freeze({ key: item.key, module: variable.module, source: source.relativePath, role: source.role, allowedSources: variable.allowedSources }));
        const previous = seen.get(item.key);
        if (previous && previous.source === source.relativePath) duplicates.push(Object.freeze({ key: item.key, previousLine: previous.line, line: item.line, source: source.relativePath }));
        seen.set(item.key, { source: source.relativePath, line: item.line });
      }
    }
    return Object.freeze({ plan, sources, ownership: Object.freeze(ownership), unknown: Object.freeze(unknown), misplaced: Object.freeze(misplaced), duplicates: Object.freeze(duplicates), conflicts: Object.freeze(registry.conflicts()) });
  }
}

export default EnvironmentSourceAnalyzer;

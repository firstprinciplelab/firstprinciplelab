'use strict';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import {
  exists,
  fileMode,
  parseEnvText,
  rootOf,
  within,
} from '../support/index.js';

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

function normalizeCoverageMode(value) {
  return String(value || 'managed').trim().toLowerCase() === 'complete'
    ? 'complete'
    : 'managed';
}

function occurrence(source, item) {
  return Object.freeze({
    source: source.relativePath,
    role: source.role,
    line: item.line,
  });
}

function aggregate(map, key, seed, item) {
  let record = map.get(key);

  if (!record) {
    record = {
      ...seed,
      key,
      occurrences: [],
      sources: new Set(),
      roles: new Set(),
    };
    map.set(key, record);
  }

  record.occurrences.push(item);
  record.sources.add(item.source);
  record.roles.add(item.role);

  return record;
}

function freezeAggregate(map) {
  return Object.freeze(
    [...map.values()]
      .sort((left, right) => left.key.localeCompare(right.key))
      .map((record) => Object.freeze({
        ...record,
        count: record.occurrences.length,
        occurrences: Object.freeze(record.occurrences),
        sources: Object.freeze([...record.sources].sort()),
        roles: Object.freeze([...record.roles].sort()),
      })),
  );
}

function claimedModuleFor(key, modules) {
  for (const module of modules) {
    if (module.prefix && key.startsWith(module.prefix)) return module;
  }
  return null;
}

export class EnvironmentSourceAnalyzer {
  constructor(options = {}) {
    this.app = options.app || null;
    this.root = rootOf(this.app, options.root);
    this.environment = String(
      options.environment
      || process.env.APP_ENV
      || process.env.NODE_ENV
      || 'development',
    );
    this.maxFragments = Math.max(1, Number(options.maxFragments) || 256);
    this.coverageMode = normalizeCoverageMode(options.coverageMode);
  }

  async sourcePlan(manager = null) {
    const providerPlan = manager?.sourcePlan?.({ full: true })
      || manager?.sourcePlan?.()
      || null;

    if (providerPlan?.sources) return providerPlan;

    const sources = [];

    for (const item of DEFAULT_SOURCE_PLAN) {
      if (item.virtual) {
        sources.push({ ...item, exists: true, relativePath: null });
        continue;
      }

      if (item.directory) {
        const directory = within(this.root, item.directory);

        try {
          const { readdir } = await import('node:fs/promises');
          const entries = (
            await readdir(directory, { withFileTypes: true })
          )
            .filter((entry) => entry.isFile() && entry.name.endsWith('.env'))
            .sort((left, right) => left.name.localeCompare(right.name))
            .slice(0, this.maxFragments);

          entries.forEach((entry, index) => sources.push({
            id: `${item.id}:${entry.name}`,
            role: item.role,
            priority: item.priority + index / 1_000,
            relativePath: `${item.directory}/${entry.name}`,
            path: path.join(directory, entry.name),
            exists: true,
          }));
        } catch {
          // A missing optional fragment directory is intentionally ignored.
        }

        continue;
      }

      const relativePath = (item.template || item.path)
        .replace('{environment}', this.environment);
      const absolute = within(this.root, relativePath);

      sources.push({
        ...item,
        relativePath,
        path: absolute,
        exists: await exists(absolute),
      });
    }

    return Object.freeze({
      version: 1,
      environment: this.environment,
      sources: Object.freeze(
        sources.sort((left, right) => left.priority - right.priority),
      ),
    });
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
        relativePath: source.relativePath
          || path.relative(this.root, source.path).replaceAll('\\', '/'),
        priority: source.priority,
        mode: await fileMode(source.path),
        keys: Object.freeze(parsed.entries.map((entry) => Object.freeze({
          key: entry.key,
          line: entry.line,
          secretLike: entry.secretLike,
          valueHash: entry.valueHash,
        }))),
        duplicates: Object.freeze(parsed.duplicates),
      }));
    }

    return Object.freeze(reports);
  }

  async analyze(registry, manager = null, options = {}) {
    const coverageMode = normalizeCoverageMode(
      options.coverageMode || this.coverageMode,
    );
    const plan = await this.sourcePlan(manager);
    const sources = await this.inspect(plan);
    const variables = registry.variables();
    const declared = new Map(
      variables.map((variable) => [variable.key, variable]),
    );
    const modules = registry
      .list()
      .filter((module) => module.prefix)
      .sort((left, right) => right.prefix.length - left.prefix.length);

    const ownership = [];
    const unknown = new Map();
    const unmodeled = new Map();
    const unmanaged = new Map();
    const misplaced = new Map();
    const duplicateRecords = [];
    const uniqueSourceKeys = new Set();
    const declaredSourceKeys = new Set();
    let declaredOccurrences = 0;

    for (const source of sources) {
      duplicateRecords.push(...source.duplicates.map((duplicate) => ({
        ...duplicate,
        source: duplicate.source || source.relativePath,
      })));

      for (const item of source.keys) {
        uniqueSourceKeys.add(item.key);

        const variable = declared.get(item.key) || null;
        const claimed = variable
          ? registry.get(variable.module)
          : claimedModuleFor(item.key, modules);
        const currentOccurrence = occurrence(source, item);

        ownership.push(Object.freeze({
          key: item.key,
          module: variable?.module || claimed?.id || null,
          source: source.relativePath,
          role: source.role,
          line: item.line,
          declared: Boolean(variable),
          coverage: claimed?.coverage || null,
        }));

        if (variable) {
          declaredOccurrences += 1;
          declaredSourceKeys.add(item.key);

          if (
            variable.allowedSources?.length
            && !variable.allowedSources.includes(source.role)
          ) {
            const aggregateKey = `${item.key}\u0000${source.role}`;
            aggregate(
              misplaced,
              aggregateKey,
              {
                variableKey: item.key,
                module: variable.module,
                classification: variable.classification,
                allowedSources: Object.freeze([...variable.allowedSources]),
              },
              currentOccurrence,
            );
          }

          continue;
        }

        if (coverageMode === 'complete') {
          aggregate(
            unknown,
            item.key,
            {
              module: claimed?.id || null,
              prefix: claimed?.prefix || null,
              coverage: claimed?.coverage || null,
              reason: 'complete-environment-coverage',
            },
            currentOccurrence,
          );
          continue;
        }

        if (claimed?.coverage === 'complete') {
          aggregate(
            unknown,
            item.key,
            {
              module: claimed.id,
              prefix: claimed.prefix,
              coverage: claimed.coverage,
              reason: 'complete-module-prefix',
            },
            currentOccurrence,
          );
          continue;
        }

        if (claimed) {
          aggregate(
            unmodeled,
            item.key,
            {
              module: claimed.id,
              prefix: claimed.prefix,
              coverage: claimed.coverage || 'partial',
              reason: 'partial-module-prefix',
            },
            currentOccurrence,
          );
          continue;
        }

        aggregate(
          unmanaged,
          item.key,
          {
            module: null,
            prefix: null,
            coverage: null,
            reason: 'unclaimed-prefix',
          },
          currentOccurrence,
        );
      }
    }

    const frozenUnknown = freezeAggregate(unknown);
    const frozenUnmodeled = freezeAggregate(unmodeled);
    const frozenUnmanaged = freezeAggregate(unmanaged);
    const frozenMisplaced = Object.freeze(
      [...misplaced.values()]
        .sort((left, right) => (
          left.variableKey.localeCompare(right.variableKey)
          || left.roles.values().next().value.localeCompare(
            right.roles.values().next().value,
          )
        ))
        .map((record) => Object.freeze({
          key: record.variableKey,
          module: record.module,
          classification: record.classification,
          allowedSources: record.allowedSources,
          count: record.occurrences.length,
          occurrences: Object.freeze(record.occurrences),
          sources: Object.freeze([...record.sources].sort()),
          roles: Object.freeze([...record.roles].sort()),
        })),
    );

    const completeModules = modules
      .filter((module) => module.coverage === 'complete')
      .map((module) => module.id)
      .sort();
    const partialModules = modules
      .filter((module) => module.coverage !== 'complete')
      .map((module) => module.id)
      .sort();

    const coverage = Object.freeze({
      mode: coverageMode,
      definitions: registry.list().length,
      declaredVariables: variables.length,
      sourceKeys: uniqueSourceKeys.size,
      declaredOccurrences,
      declaredSourceKeys: declaredSourceKeys.size,
      completeModules: Object.freeze(completeModules),
      partialModules: Object.freeze(partialModules),
      unknownKeys: frozenUnknown.length,
      unmodeledKeys: frozenUnmodeled.length,
      unmanagedKeys: frozenUnmanaged.length,
      declaredKeyRatio: uniqueSourceKeys.size > 0
        ? Number((declaredSourceKeys.size / uniqueSourceKeys.size).toFixed(6))
        : 1,
    });

    return Object.freeze({
      plan,
      sources,
      ownership: Object.freeze(ownership),
      unknown: frozenUnknown,
      unmodeled: frozenUnmodeled,
      unmanaged: frozenUnmanaged,
      misplaced: frozenMisplaced,
      duplicates: Object.freeze(duplicateRecords),
      conflicts: Object.freeze(registry.conflicts()),
      coverage,
    });
  }
}

export default EnvironmentSourceAnalyzer;

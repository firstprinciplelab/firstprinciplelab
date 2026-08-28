'use strict';

import { CORE_COMMAND_DEFINITIONS } from './core.js';
import { MODULE_COMMAND_DEFINITIONS } from './modules.js';
import { commandName, commandToken, describeKeySpec } from './key-specs.js';
import { evaluateCommandRule } from './definition.js';

export const REDIS_COMMAND_CATALOGUE_VERSION = '1.0.0';
export const REDIS_COMMAND_CATALOGUE_SOURCE = 'rawnode-redis@2026-08-28/batch-1';

const definitions = [...CORE_COMMAND_DEFINITIONS, ...MODULE_COMMAND_DEFINITIONS];
const byName = new Map();

for (const definition of definitions) {
  if (byName.has(definition.name)) {
    throw new Error(`Duplicate Redis command catalogue definition: ${definition.name}`);
  }
  byName.set(definition.name, definition);
  for (const alias of definition.aliases || []) {
    if (byName.has(alias)) throw new Error(`Duplicate Redis command catalogue alias: ${alias}`);
    byName.set(alias, definition);
  }
}

export function getCommandCatalogueEntry(input) {
  const name = Array.isArray(input) ? commandName(input) : commandToken(input);
  return byName.get(name) || null;
}

export function hasCommandCatalogueEntry(input) {
  return getCommandCatalogueEntry(input) !== null;
}

export function listCommandCatalogueEntries(options = {}) {
  const moduleName = options.module ? String(options.module) : null;
  return definitions.filter((entry) => !moduleName || entry.module === moduleName);
}

export function resolveCommandAccess(entry, args) {
  if (!entry) return 'unknown';
  return evaluateCommandRule(entry.access, args, 'write');
}

export function resolveExecutionDomain(entry, args) {
  if (!entry) return 'shared';
  return evaluateCommandRule(entry.executionDomain, args, 'shared');
}

export function resolveBlocking(entry, args) {
  if (!entry) return false;
  return evaluateCommandRule(entry.blocking, args, false) === true;
}

export function resolveDangerous(entry, args) {
  if (!entry) return false;
  return evaluateCommandRule(entry.dangerous, args, false) === true;
}

export function resolveIdempotency(entry, args) {
  if (!entry) return 'unknown';
  return evaluateCommandRule(entry.idempotency, args, 'unknown');
}

export function commandCatalogueSnapshot() {
  return Object.freeze({
    schemaVersion: 1,
    version: REDIS_COMMAND_CATALOGUE_VERSION,
    source: REDIS_COMMAND_CATALOGUE_SOURCE,
    count: definitions.length,
    commands: Object.freeze(definitions.map((entry) => Object.freeze({
      name: entry.name,
      aliases: Object.freeze([...(entry.aliases || [])]),
      module: entry.module,
      introduced: entry.introduced,
      access: typeof entry.access === 'function' ? 'dynamic' : entry.access,
      executionDomain: typeof entry.executionDomain === 'function' ? 'dynamic' : entry.executionDomain,
      keySpec: describeKeySpec(entry.keySpec),
      clusterMode: entry.clusterMode,
      blocking: typeof entry.blocking === 'function' ? 'dynamic' : entry.blocking,
      dangerous: typeof entry.dangerous === 'function' ? 'dynamic' : entry.dangerous,
      idempotency: typeof entry.idempotency === 'function' ? 'dynamic' : entry.idempotency,
      retryClass: entry.retryClass,
      pipelineSafe: entry.pipelineSafe,
      transactionSafe: entry.transactionSafe,
      redaction: entry.redaction ? Object.freeze({ ...entry.redaction }) : null,
    }))),
  });
}

export const REDIS_COMMAND_CATALOGUE = Object.freeze({
  version: REDIS_COMMAND_CATALOGUE_VERSION,
  source: REDIS_COMMAND_CATALOGUE_SOURCE,
  count: definitions.length,
  get: getCommandCatalogueEntry,
  has: hasCommandCatalogueEntry,
  list: listCommandCatalogueEntries,
  snapshot: commandCatalogueSnapshot,
});

export default REDIS_COMMAND_CATALOGUE;

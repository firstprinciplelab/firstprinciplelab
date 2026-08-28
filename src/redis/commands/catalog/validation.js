'use strict';

import { COMMAND_ACCESS, EXECUTION_DOMAINS, IDEMPOTENCY } from './definition.js';
import { listCommandCatalogueEntries } from './catalogue.js';
import { validateKeySpec } from './key-specs.js';
import { validateRedactionSpec } from './redaction-specs.js';

const ACCESS = new Set(Object.values(COMMAND_ACCESS));
const DOMAINS = new Set(Object.values(EXECUTION_DOMAINS));
const IDEMPOTENCY_VALUES = new Set(Object.values(IDEMPOTENCY));

export function validateCommandCatalogue(options = {}) {
  const issues = [];
  const names = new Set();
  const aliases = new Set();

  for (const entry of listCommandCatalogueEntries()) {
    if (names.has(entry.name)) issues.push(issue('REDIS_CATALOGUE_DUPLICATE_COMMAND', entry.name));
    names.add(entry.name);

    for (const alias of entry.aliases || []) {
      if (names.has(alias) || aliases.has(alias)) issues.push(issue('REDIS_CATALOGUE_DUPLICATE_ALIAS', entry.name, { alias }));
      aliases.add(alias);
    }

    if (typeof entry.access !== 'function' && !ACCESS.has(entry.access)) {
      issues.push(issue('REDIS_CATALOGUE_ACCESS_INVALID', entry.name, { access: entry.access }));
    }
    if (typeof entry.executionDomain !== 'function' && !DOMAINS.has(entry.executionDomain)) {
      issues.push(issue('REDIS_CATALOGUE_EXECUTION_DOMAIN_INVALID', entry.name, { executionDomain: entry.executionDomain }));
    }
    if (typeof entry.idempotency !== 'function' && !IDEMPOTENCY_VALUES.has(entry.idempotency)) {
      issues.push(issue('REDIS_CATALOGUE_IDEMPOTENCY_INVALID', entry.name, { idempotency: entry.idempotency }));
    }

    for (const current of validateKeySpec(entry.keySpec)) issues.push({ ...current, command: entry.name });
    for (const current of validateRedactionSpec(entry.redaction)) issues.push({ ...current, command: entry.name });
  }

  const errors = issues.filter((entry) => entry.severity === 'error');
  const report = Object.freeze({
    ok: errors.length === 0,
    commandCount: names.size,
    aliasCount: aliases.size,
    issueCount: issues.length,
    issues: Object.freeze(issues),
  });

  if (!report.ok && options.throw !== false) {
    const error = new Error(`Redis command catalogue validation failed with ${errors.length} error${errors.length === 1 ? '' : 's'}.`);
    error.name = 'RedisCommandCatalogueError';
    error.code = 'REDIS_CATALOGUE_INVALID';
    error.report = report;
    throw error;
  }
  return report;
}

function issue(code, command, details = {}) {
  return Object.freeze({ code, severity: 'error', command, ...details });
}

export default validateCommandCatalogue;

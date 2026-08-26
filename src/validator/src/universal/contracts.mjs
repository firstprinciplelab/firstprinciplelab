'use strict';

export const UNIVERSAL_SCHEMA_VERSION = 1;
export const UNIVERSAL_PROTOCOL_VERSION = 1;

export const VALIDATION_TARGET = Object.freeze({
  UNIVERSAL: 'universal',
  NODE: 'node',
  BROWSER: 'browser',
  WORKER: 'worker',
  SERVER: 'server',
});

export const RULE_CAPABILITY = Object.freeze({
  PORTABLE: 'portable',
  BROWSER: 'browser',
  NODE: 'node',
  WORKER: 'worker',
  DATABASE: 'database',
  NETWORK: 'network',
  DOM: 'dom',
  STREAM: 'stream',
  SERVER_AUTHORITATIVE: 'server-authoritative',
  CLIENT_ADVISORY: 'client-advisory',
});

export const RULE_PHASE = Object.freeze({
  PREPARE: 10,
  PRESENCE: 20,
  COERCE: 30,
  NORMALIZE: 35,
  TYPE: 40,
  CONSTRAINT: 50,
  RELATIONAL: 60,
  NESTED: 70,
  ASYNC: 80,
  TRANSFORM: 90,
});

export const ISSUE_SEVERITY = Object.freeze({ ERROR: 'error', WARNING: 'warning', INFO: 'info' });
export const VALIDATION_MODE = Object.freeze({ LOCAL: 'local', HYBRID: 'hybrid', AUTHORITATIVE: 'authoritative', PROGRESSIVE: 'progressive' });
export const RESULT_AUTHORITY = Object.freeze({ PROVISIONAL: 'provisional', AUTHORITATIVE: 'authoritative', MIXED: 'mixed' });

export function capabilitySet(value = []) {
  const list = Array.isArray(value) ? value : value == null ? [] : [value];
  return Object.freeze([...new Set(list.map(String).filter(Boolean))].sort());
}

export function supportsTarget(definition, target = VALIDATION_TARGET.UNIVERSAL) {
  const targets = new Set(definition?.targets || []);
  if (!targets.size || targets.has(VALIDATION_TARGET.UNIVERSAL)) return true;
  return targets.has(target);
}

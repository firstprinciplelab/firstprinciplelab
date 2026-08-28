'use strict';

// Compatibility facade over the canonical command catalogue. Existing imports
// remain stable while metadata, key routing and redaction share one authority.

import { Buffer } from 'node:buffer';
import { RedisCommandPolicyError } from '../public/errors.js';
import {
  EXECUTION_DOMAINS,
  IDEMPOTENCY,
  getCommandCatalogueEntry,
  listCommandCatalogueEntries,
  resolveBlocking,
  resolveCommandAccess,
  resolveDangerous,
  resolveExecutionDomain,
  resolveIdempotency,
} from './catalog/index.js';

export function normalizeCommandName(input) {
  const value = Array.isArray(input) ? input[0] : input;
  if (Buffer.isBuffer(value)) return value.toString('utf8').toUpperCase();
  if (value instanceof Uint8Array) return Buffer.from(value).toString('utf8').toUpperCase();
  return String(value || '').trim().toUpperCase();
}

export function getCommandMetadata(input) {
  const args = Array.isArray(input) ? input : [input];
  const name = normalizeCommandName(input);
  const entry = getCommandCatalogueEntry(args);

  if (!entry) {
    return Object.freeze({
      name,
      known: false,
      module: null,
      access: 'unknown',
      executionDomain: EXECUTION_DOMAINS.SHARED,
      readOnly: false,
      write: true,
      blocking: false,
      dangerous: false,
      connectionScoped: false,
      pipelineSafe: true,
      transactionSafe: true,
      idempotency: IDEMPOTENCY.UNKNOWN,
      idempotent: false,
      nonIdempotent: false,
      retryClass: 'non-idempotent-write',
    });
  }

  const access = resolveCommandAccess(entry, args);
  const executionDomain = resolveExecutionDomain(entry, args);
  const blocking = resolveBlocking(entry, args);
  const dangerous = resolveDangerous(entry, args);
  const idempotency = resolveIdempotency(entry, args);
  const readOnly = access === 'read';
  const write = ['write', 'mixed', 'admin', 'connection'].includes(access);
  const connectionScoped = [
    EXECUTION_DOMAINS.TRANSACTION,
    EXECUTION_DOMAINS.SUBSCRIBER,
    EXECUTION_DOMAINS.MONITOR,
    EXECUTION_DOMAINS.BOOTSTRAP,
    EXECUTION_DOMAINS.TRACKING,
    EXECUTION_DOMAINS.CLUSTER_INTERNAL,
  ].includes(executionDomain);
  const idempotent = idempotency === IDEMPOTENCY.READ || idempotency === IDEMPOTENCY.IDEMPOTENT_WRITE;
  const nonIdempotent = idempotency === IDEMPOTENCY.NON_IDEMPOTENT_WRITE;
  const retryClass = entry.retryClass || (
    readOnly ? 'read' : (idempotent ? 'idempotent-write' : 'non-idempotent-write')
  );

  return Object.freeze({
    name,
    known: true,
    module: entry.module,
    access,
    executionDomain,
    clusterMode: entry.clusterMode,
    readOnly,
    write,
    blocking,
    dangerous,
    connectionScoped,
    pipelineSafe: entry.pipelineSafe ?? (executionDomain === EXECUTION_DOMAINS.SHARED && !blocking),
    transactionSafe: entry.transactionSafe ?? ![
      EXECUTION_DOMAINS.SUBSCRIBER,
      EXECUTION_DOMAINS.MONITOR,
      EXECUTION_DOMAINS.BOOTSTRAP,
      EXECUTION_DOMAINS.CLUSTER_INTERNAL,
    ].includes(executionDomain),
    idempotency,
    idempotent,
    nonIdempotent,
    retryClass,
  });
}

export function assertCommandAllowed(args, policy = {}) {
  const meta = getCommandMetadata(args);
  const unknownPolicy = policy.unknownMetadata || (policy.mode === 'strict' ? 'fallback' : 'fallback');
  if (!meta.known && unknownPolicy === 'reject') {
    throw new RedisCommandPolicyError(`Redis command ${meta.name || '(unknown)'} is not present in the canonical command catalogue.`, {
      code: 'REDIS_COMMAND_METADATA_UNKNOWN',
      command: meta.name,
      delivery: 'not_admitted',
      details: { policy: unknownPolicy },
    });
  }

  const dangerousPolicy = policy.dangerous || (policy.mode === 'strict' ? 'deny' : 'allow');
  if (meta.dangerous && dangerousPolicy !== 'allow') {
    throw new RedisCommandPolicyError(`Redis command ${meta.name} is denied by the active command policy.`, {
      code: 'REDIS_COMMAND_DENIED',
      command: meta.name,
      delivery: 'not_admitted',
      details: { policy: dangerousPolicy },
    });
  }
  return meta;
}

export function canRetryAfter(error, metadata) {
  if (!metadata) return false;
  if (error?.ambiguous) return metadata.readOnly;
  return metadata.readOnly || metadata.idempotent;
}

function setFor(predicate) {
  return new Set(listCommandCatalogueEntries().filter(predicate).map((entry) => entry.name));
}

export const commandSets = Object.freeze({
  readOnly: setFor((entry) => entry.access === 'read'),
  blocking: setFor((entry) => entry.blocking === true || typeof entry.blocking === 'function'),
  connectionScoped: setFor((entry) => {
    const domain = entry.executionDomain;
    return typeof domain === 'function' || [
      EXECUTION_DOMAINS.TRANSACTION,
      EXECUTION_DOMAINS.SUBSCRIBER,
      EXECUTION_DOMAINS.MONITOR,
      EXECUTION_DOMAINS.BOOTSTRAP,
      EXECUTION_DOMAINS.TRACKING,
      EXECUTION_DOMAINS.CLUSTER_INTERNAL,
    ].includes(domain);
  }),
  dangerous: setFor((entry) => entry.dangerous === true || typeof entry.dangerous === 'function'),
});

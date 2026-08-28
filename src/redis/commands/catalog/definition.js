'use strict';

export const COMMAND_ACCESS = Object.freeze({
  READ: 'read',
  WRITE: 'write',
  MIXED: 'mixed',
  NEUTRAL: 'neutral',
  ADMIN: 'admin',
  CONNECTION: 'connection',
});

export const EXECUTION_DOMAINS = Object.freeze({
  SHARED: 'shared',
  BLOCKING: 'blocking',
  TRANSACTION: 'transaction',
  SUBSCRIBER: 'subscriber',
  MONITOR: 'monitor',
  BOOTSTRAP: 'bootstrap',
  TRACKING: 'tracking',
  CLUSTER_INTERNAL: 'cluster-internal',
  ADMIN: 'admin',
});

export const IDEMPOTENCY = Object.freeze({
  READ: 'read',
  IDEMPOTENT_WRITE: 'idempotent-write',
  NON_IDEMPOTENT_WRITE: 'non-idempotent-write',
  CONDITIONAL: 'conditional',
  UNKNOWN: 'unknown',
});

export function normalizeDefinitionName(value) {
  return String(value || '').trim().toUpperCase();
}

export function createCommandDefinition(name, input = {}) {
  const normalized = normalizeDefinitionName(name);
  if (!normalized) throw new TypeError('Redis command definitions require a name.');
  return Object.freeze({
    name: normalized,
    aliases: Object.freeze([...(input.aliases || [])].map(normalizeDefinitionName).filter(Boolean)),
    module: input.module || 'core',
    introduced: input.introduced || null,
    access: input.access || COMMAND_ACCESS.WRITE,
    executionDomain: input.executionDomain || EXECUTION_DOMAINS.SHARED,
    keySpec: input.keySpec || null,
    clusterMode: input.clusterMode || (input.keySpec?.type === 'none' ? 'keyless' : 'routable'),
    blocking: input.blocking ?? false,
    dangerous: input.dangerous ?? false,
    idempotency: input.idempotency || IDEMPOTENCY.UNKNOWN,
    retryClass: input.retryClass || null,
    pipelineSafe: input.pipelineSafe,
    transactionSafe: input.transactionSafe,
    redaction: input.redaction || null,
    documentation: input.documentation || null,
  });
}

export function evaluateCommandRule(value, args, fallback = false) {
  return typeof value === 'function' ? value(args) : (value ?? fallback);
}

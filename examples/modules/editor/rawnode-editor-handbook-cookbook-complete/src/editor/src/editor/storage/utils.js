'use strict';

export function isDuplicateKeyError(error) {
  const code = Number(error?.code || error?.codeNumber);
  return code === 11000 || code === 11001 || /duplicate\s+key|E11000/i.test(error?.message || '');
}

export function isTransactionUnavailable(error) {
  const message = String(error?.message || '');
  return /transactions? (?:are )?not supported|replica set|No transaction|does not support sessions|transaction numbers are only allowed/i.test(message);
}

export function contextScope(options = {}, field = 'tenant_id') {
  const out = Object.create(null);
  const tenantId = options.tenantId ?? options.context?.tenantId;
  if (tenantId != null && tenantId !== '') out[field] = String(tenantId);
  const workspaceId = options.workspaceId ?? options.context?.workspaceId;
  if (workspaceId != null && workspaceId !== '') out.workspace_id = String(workspaceId);
  return out;
}

export function iso(value, fallback = new Date().toISOString()) {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value.toISOString();
  if (typeof value === 'string' && value) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return fallback;
}

'use strict';
import { deepFreeze, digest, kebab, strings } from '../support/index.js';
import { SdspaVariableContract } from './SdspaVariableContract.js';

export function staticValue(Target, key, fallback = undefined) {
  try { return Target?.[key] === undefined ? fallback : Target[key]; } catch { return fallback; }
}
export function normalizeIdentity(Target, source = {}, kind = 'definition') {
  const name = String(source.name || staticValue(Target, 'name') || Target?.name || kind);
  const id = String(source.id || staticValue(Target, 'id') || kebab(name));
  return { id, name, version: String(source.version || staticValue(Target, 'version') || '1.0.0'), kind };
}
export function normalizeVariables(value, options = {}) { return SdspaVariableContract.from(value || {}, options); }
export function normalizedBase(Target, source = {}, kind = 'definition') {
  const identity = normalizeIdentity(Target, source, kind);
  const metadata = deepFreeze({ ...(staticValue(Target, 'metadata', {}) || {}), ...(source.metadata || source.meta || {}) });
  const base = {
    ...identity,
    description: String(source.description || staticValue(Target, 'description') || ''),
    tags: deepFreeze(strings(source.tags || staticValue(Target, 'tags', []))),
    enabled: source.enabled ?? staticValue(Target, 'enabled', true),
    metadata,
  };
  return deepFreeze({ ...base, fingerprint: digest(base) });
}
export function serializeFunction(value) { return typeof value === 'function' ? `[function:${value.name || 'anonymous'}]` : value; }

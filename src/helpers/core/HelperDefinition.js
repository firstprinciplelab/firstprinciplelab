'use strict';

import { deepFreeze, uniqueStrings } from '../support/safe.js';
import { HelperConfigurationError } from '../errors/HelperError.js';

export const HELPER_KINDS = Object.freeze([
  'pure',
  'contextual',
  'service',
  'operation',
  'fluent',
]);
export const HELPER_SCOPES = Object.freeze([
  'global',
  'application',
  'tenant',
  'invocation',
  'request',
  'connection',
  'message',
  'job',
]);
export const HELPER_TARGETS = Object.freeze([
  'server',
  'view',
  'browser',
  'worker',
  'console',
]);
export const HELPER_SIDE_EFFECTS = Object.freeze([
  'none',
  'memory',
  'filesystem',
  'network',
  'process',
  'random',
]);
export const HELPER_CACHE_POLICIES = Object.freeze([
  'none',
  'application',
  'invocation',
  'tenant',
  'request',
  'connection',
  'message',
  'job',
]);

const NAME = /^[A-Za-z_$][A-Za-z0-9_$.-]{0,127}$/;

export class HelperDefinition {
  constructor(input = {}) {
    if (input instanceof HelperDefinition) return input;

    const name = String(input.name || '').trim();
    if (!NAME.test(name)) {
      throw new HelperConfigurationError(`Invalid helper name '${name}'.`, {
        code: 'HELPER_NAME_INVALID',
        details: { name },
      });
    }
    if (typeof input.handler !== 'function') {
      throw new HelperConfigurationError(`Helper '${name}' requires a handler function.`, {
        code: 'HELPER_HANDLER_REQUIRED',
        helper: name,
      });
    }

    const kind = String(input.kind || 'pure');
    const scope = String(
      input.scope || (kind === 'pure' || kind === 'fluent' ? 'global' : 'invocation'),
    );
    if (!HELPER_KINDS.includes(kind)) {
      throw new HelperConfigurationError(
        `Helper '${name}' has unsupported kind '${kind}'.`,
        { code: 'HELPER_KIND_INVALID', helper: name },
      );
    }
    if (!HELPER_SCOPES.includes(scope)) {
      throw new HelperConfigurationError(
        `Helper '${name}' has unsupported scope '${scope}'.`,
        { code: 'HELPER_SCOPE_INVALID', helper: name },
      );
    }

    const targets = uniqueStrings(input.targets?.length ? input.targets : ['server']);
    for (const target of targets) {
      if (!HELPER_TARGETS.includes(target)) {
        throw new HelperConfigurationError(
          `Helper '${name}' has unsupported target '${target}'.`,
          { code: 'HELPER_TARGET_INVALID', helper: name },
        );
      }
    }

    const sideEffects = uniqueStrings(
      input.sideEffects?.length ? input.sideEffects : ['none'],
    );
    for (const effect of sideEffects) {
      if (!HELPER_SIDE_EFFECTS.includes(effect)) {
        throw new HelperConfigurationError(
          `Helper '${name}' has unsupported side effect '${effect}'.`,
          { code: 'HELPER_SIDE_EFFECT_INVALID', helper: name },
        );
      }
    }

    const aliases = uniqueStrings(input.aliases).filter((alias) => {
      if (!NAME.test(alias)) {
        throw new HelperConfigurationError(
          `Invalid alias '${alias}' for helper '${name}'.`,
          { code: 'HELPER_ALIAS_INVALID', helper: name },
        );
      }
      return alias !== name;
    });

    const cachePolicy = String(input.cachePolicy || 'none');
    if (!HELPER_CACHE_POLICIES.includes(cachePolicy)) {
      throw new HelperConfigurationError(
        `Helper '${name}' has unsupported cache policy '${cachePolicy}'.`,
        {
          code: 'HELPER_CACHE_POLICY_INVALID',
          helper: name,
          details: { supported: HELPER_CACHE_POLICIES },
        },
      );
    }
    if (input.cacheKey != null && typeof input.cacheKey !== 'function') {
      throw new HelperConfigurationError(
        `Helper '${name}' cacheKey must be a function.`,
        { code: 'HELPER_CACHE_KEY_INVALID', helper: name },
      );
    }

    this.name = name;
    this.aliases = aliases;
    this.owner = String(input.owner || 'rawnode-helpers').trim() || 'rawnode-helpers';
    this.version = String(input.version || '1.0.0');
    this.kind = kind;
    this.scope = scope;
    this.targets = targets;
    this.async = input.async === true;
    this.contextRequired = input.contextRequired
      ?? (!['pure', 'fluent'].includes(kind) && scope !== 'global');
    this.sideEffects = sideEffects;
    this.capabilities = uniqueStrings(input.capabilities);
    this.optionalCapabilities = uniqueStrings(input.optionalCapabilities);
    this.dependencies = uniqueStrings(input.dependencies);
    this.tags = uniqueStrings(input.tags);
    this.sensitive = input.sensitive === true;
    this.hotPath = input.hotPath === true;
    this.retrySafe = input.retrySafe === true;
    this.idempotent = input.idempotent === true || this.retrySafe;
    this.cachePolicy = cachePolicy;
    this.cacheKey = input.cacheKey || null;
    this.deprecated = input.deprecated ? deepFreeze({ ...input.deprecated }) : null;
    this.description = String(input.description || '');
    this.handler = input.handler;
    this.expose = typeof input.expose === 'function' ? input.expose : null;
    this.metadata = deepFreeze({ ...(input.metadata || {}) });
    Object.freeze(this);
  }

  toJSON() {
    return Object.freeze({
      name: this.name,
      aliases: [...this.aliases],
      owner: this.owner,
      version: this.version,
      kind: this.kind,
      scope: this.scope,
      targets: [...this.targets],
      async: this.async,
      contextRequired: this.contextRequired,
      sideEffects: [...this.sideEffects],
      capabilities: [...this.capabilities],
      optionalCapabilities: [...this.optionalCapabilities],
      dependencies: [...this.dependencies],
      tags: [...this.tags],
      sensitive: this.sensitive,
      hotPath: this.hotPath,
      retrySafe: this.retrySafe,
      idempotent: this.idempotent,
      cachePolicy: this.cachePolicy,
      cacheKeyed: this.cacheKey !== null,
      deprecated: this.deprecated,
      description: this.description,
      metadata: this.metadata,
    });
  }
}

export function defineHelper(name, handler, options = {}) {
  return name && typeof name === 'object'
    ? new HelperDefinition(name)
    : new HelperDefinition({ ...options, name, handler });
}

export default HelperDefinition;

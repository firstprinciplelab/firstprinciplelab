'use strict';

import {
  deepFreeze,
  interpolate,
  isPlainObject,
  valueBytes,
} from '../support/index.js';
import { CacheDefinitionError } from '../errors/CacheStudioError.js';
import { CacheVariableContract } from './CacheVariableContract.js';

const SCOPES = new Set([
  'request',
  'process',
  'tenant',
  'user',
  'resource',
  'distributed',
  'system',
]);
const CONSISTENCY = new Set([
  'eventual',
  'read-your-writes',
  'write-through',
  'l2-required',
  'atomic-per-key',
]);
const DURABILITY = new Set([
  'best-effort',
  'memory-only',
  'l2-required',
]);
const FAILURE = new Set(['open', 'closed']);

export class CacheDefinition {
  static id = null;
  static version = '1.0.0';
  static store = 'app';
  static scope = 'resource';
  static namespace = null;
  static keyTemplate = '{id}';
  static variables = Object.freeze({});
  static tags = Object.freeze([]);
  static ttl = '5m';
  static swr = null;
  static jitter = null;
  static consistency = 'read-your-writes';
  static durability = 'best-effort';
  static failurePolicy = 'open';
  static codec = null;
  static l2 = true;
  static redisRequired = false;
  static lock = null;
  static requiresEncryption = false;
  static maxValueBytes = 16 * 1024 * 1024;
  static maxKeyBytes = 1_024;
  static sensitive = Object.freeze([]);
  static invalidateOn = Object.freeze([]);
  static dependencies = Object.freeze([]);
  static cardinality = Object.freeze({ bounded: true });
  static sourceOfTruth = null;

  static describe() {
    const id = String(this.id || this.name || '').trim();
    if (!id) {
      throw new CacheDefinitionError(
        'CacheDefinition requires a stable id.',
        { code: 'CACHE_DEFINITION_ID_REQUIRED' },
      );
    }
    const scope = String(this.scope || 'resource');
    if (!SCOPES.has(scope)) {
      throw new CacheDefinitionError(`Unsupported cache scope [${scope}].`);
    }
    const consistency = String(this.consistency || 'read-your-writes');
    if (!CONSISTENCY.has(consistency)) {
      throw new CacheDefinitionError(
        `Unsupported cache consistency [${consistency}].`,
      );
    }
    const durability = String(this.durability || 'best-effort');
    if (!DURABILITY.has(durability)) {
      throw new CacheDefinitionError(
        `Unsupported cache durability [${durability}].`,
      );
    }
    const failurePolicy = String(this.failurePolicy || 'open');
    if (!FAILURE.has(failurePolicy)) {
      throw new CacheDefinitionError(
        `Unsupported cache failure policy [${failurePolicy}].`,
      );
    }
    const variableContract = new CacheVariableContract(
      this.variables || {},
      { unknown: 'error' },
    );
    const contract = {
      kind: 'cache',
      id,
      version: String(this.version || '1.0.0'),
      className: this.name,
      store: String(this.store || 'app'),
      scope,
      namespace: this.namespace == null ? id : String(this.namespace),
      keyTemplate: String(this.keyTemplate || '{id}'),
      variables: variableContract.describe(),
      tags: Object.freeze(normalizeList(this.tags)),
      ttl: this.ttl,
      swr: isPlainObject(this.swr)
        ? deepFreeze({ ...this.swr })
        : this.swr,
      jitter: this.jitter,
      consistency,
      durability,
      failurePolicy,
      codec: this.codec == null ? null : String(this.codec),
      l2: this.l2 !== false,
      redisRequired: this.redisRequired === true
        || ['l2-required', 'atomic-per-key'].includes(consistency)
        || durability === 'l2-required',
      lock: isPlainObject(this.lock)
        ? deepFreeze({ ...this.lock })
        : this.lock,
      requiresEncryption: this.requiresEncryption === true,
      maxValueBytes: Math.max(1, Number(this.maxValueBytes) || 16 * 1024 * 1024),
      maxKeyBytes: Math.max(1, Number(this.maxKeyBytes) || 1_024),
      sensitive: Object.freeze(normalizeList(this.sensitive)),
      invalidateOn: Object.freeze(normalizeList(this.invalidateOn)),
      dependencies: Object.freeze(normalizeList(this.dependencies)),
      cardinality: deepFreeze({ bounded: true, ...(this.cardinality || {}) }),
      sourceOfTruth: this.sourceOfTruth == null
        ? null
        : String(this.sourceOfTruth),
    };
    return deepFreeze(contract);
  }

  static variableContract() {
    return new CacheVariableContract(this.variables || {}, { unknown: 'error' });
  }

  static compileVariables(input = {}) {
    return this.variableContract().compile(input);
  }

  static key(variables) {
    const contract = this.describe();
    const key = interpolate(contract.keyTemplate, variables);
    const bytes = Buffer.byteLength(key);
    if (bytes > contract.maxKeyBytes) {
      throw new RangeError(
        `Cache definition [${contract.id}] key is ${bytes} bytes; limit is ${contract.maxKeyBytes}.`,
      );
    }
    return key;
  }

  static tagsFor(variables) {
    return Object.freeze(
      this.describe().tags.map((tag) => interpolate(tag, variables)),
    );
  }

  static namespaceFor(variables) {
    return interpolate(this.describe().namespace, variables);
  }

  static repository(app, variables, options = {}) {
    const contract = this.describe();
    let repository = typeof app?.cacheRepository === 'function'
      ? app.cacheRepository(contract.store)
      : app?.resolve?.('cache.repository');
    if (!repository) {
      throw new CacheDefinitionError(
        'CacheDefinition cannot resolve cache.repository.',
        { code: 'CACHE_DEFINITION_REPOSITORY_UNAVAILABLE' },
      );
    }
    if (typeof repository.store === 'function') {
      repository = repository.store(contract.store);
    }
    repository = repository
      .namespace(this.namespaceFor(variables))
      .tags(this.tagsFor(variables))
      .ttl(options.ttl ?? contract.ttl)
      .swr(options.swr ?? contract.swr)
      .jitter(options.jitter ?? contract.jitter)
      .consistency(options.consistency ?? contract.consistency)
      .durability(options.durability ?? contract.durability);
    if (contract.codec) repository = repository.codec(contract.codec);
    repository = contract.failurePolicy === 'closed'
      ? repository.failClosed()
      : repository.failOpen();
    if (contract.l2 === false || options.l2 === false) {
      repository = repository.onlyL1();
    }
    if (options.signal) repository = repository.signal(options.signal);
    if (options.timeout != null) repository = repository.timeout(options.timeout);
    const tenant = options.tenant
      ?? variables.tenantId
      ?? variables.tenant_id;
    if (tenant != null) repository = repository.tenant(tenant);
    return repository;
  }

  static async load() {
    throw new CacheDefinitionError(
      `${this.name}.load() must be implemented.`,
      { code: 'CACHE_DEFINITION_LOADER_REQUIRED' },
    );
  }

  static async remember(app, input = {}, options = {}) {
    const contract = this.describe();
    const variables = this.compileVariables(input);
    const repository = this.repository(app, variables, options);
    const key = this.key(variables);
    return repository.remember(
      key,
      {
        ttl: options.ttl ?? contract.ttl,
        swr: options.swr ?? contract.swr,
        jitter: options.jitter ?? contract.jitter,
        consistency: options.consistency ?? contract.consistency,
        durability: options.durability ?? contract.durability,
        lock: options.lock ?? contract.lock,
        staleIfError: options.staleIfError !== false,
        cacheUndefined: options.cacheUndefined === true,
        signal: options.signal,
      },
      async ({ signal, lease, cache }) => {
        signal?.throwIfAborted?.();
        lease?.assertOwned?.();
        const value = await this.load({
          app,
          variables,
          repository: cache || repository,
          signal,
          lease,
          options,
        });
        const bytes = valueBytes(value);
        if (bytes > contract.maxValueBytes) {
          throw new RangeError(
            `Cache definition [${contract.id}] produced ${bytes} bytes; limit is ${contract.maxValueBytes}.`,
          );
        }
        lease?.assertOwned?.();
        return value;
      },
    );
  }

  static async forget(app, input = {}, options = {}) {
    const variables = this.compileVariables(input);
    return this.repository(app, variables, options)
      .forget(this.key(variables));
  }

  static async flush(app, input = {}, options = {}) {
    const variables = this.compileVariables(input);
    const repository = this.repository(app, variables, options);
    const tags = this.tagsFor(variables);
    return tags.length
      ? repository.flushTags(tags)
      : repository.flushNamespace(this.namespaceFor(variables));
  }
}

function normalizeList(value) {
  const input = value == null ? [] : Array.isArray(value) ? value : [value];
  return [...new Set(
    input.flat(Infinity)
      .map((entry) => String(entry).trim())
      .filter(Boolean),
  )];
}

export default CacheDefinition;

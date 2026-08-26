'use strict';

import { kebab, pascal } from '../support/index.js';

export function templateContext(name, options = {}) {
  const className = pascal(name);
  const base = className.replace(
    /(?:Cache|Key|Warmer|Observer|Policy|Integration|Event|Listener|Test)$/,
    '',
  ) || className;
  const id = kebab(base);
  const tenant = options.tenant === true || options.scope === 'tenant';
  const user = options.user === true || options.scope === 'user';
  return Object.freeze({
    name,
    className,
    base,
    id,
    variable: base
      ? base[0].toLowerCase() + base.slice(1)
      : 'cache',
    store: options.store || 'app',
    scope: options.scope || (tenant ? 'tenant' : user ? 'user' : 'resource'),
    ttl: options.ttl || '5m',
    swr: options.swr === false ? null : options.swr || '1m',
    jitter: options.jitter === false ? null : options.jitter || '5%',
    consistency: options.consistency || 'read-your-writes',
    failurePolicy: options.failurePolicy || 'open',
    l2: options.l2 !== false,
    redisRequired: options.redisRequired === true,
    requiresEncryption: options.requiresEncryption === true,
    tenant,
    user,
  });
}

function variables(ctx) {
  const lines = [];
  if (ctx.tenant) {
    lines.push(`    tenantId: Object.freeze({ type: 'string', required: true, maxBytes: 128, sensitive: true }),`);
  }
  if (ctx.user) {
    lines.push(`    userId: Object.freeze({ type: 'string', required: true, maxBytes: 128 }),`);
  }
  lines.push(`    id: Object.freeze({ type: 'string', required: true, maxBytes: 256 }),`);
  return lines.join('\n');
}

function tags(ctx) {
  return [
    `'${ctx.id}'`,
    ...(ctx.tenant ? [`'tenant:{tenantId}'`] : []),
    ...(ctx.user ? [`'user:{userId}'`] : []),
    `'${ctx.id}:{id}'`,
  ].join(',\n    ');
}

export function definitionTemplate(ctx) {
  const namespace = ctx.tenant
    ? `${ctx.id}:tenant:{tenantId}`
    : ctx.user
      ? `${ctx.id}:user:{userId}`
      : ctx.id;
  const keyTemplate = ctx.user
    ? '{userId}:{id}'
    : '{id}';
  return `'use strict';

import { CacheDefinition } from '#cache/studio/index.js';

export default class ${ctx.base}Cache extends CacheDefinition {
  static id = '${ctx.id}';
  static version = '1.0.0';
  static store = '${ctx.store}';
  static scope = '${ctx.scope}';
  static namespace = '${namespace}';
  static keyTemplate = '${keyTemplate}';

  static variables = Object.freeze({
${variables(ctx)}
  });

  static tags = Object.freeze([
    ${tags(ctx)},
  ]);

  static ttl = '${ctx.ttl}';
  static swr = ${ctx.swr ? `Object.freeze({ staleFor: '${ctx.swr}', staleIfError: true })` : 'null'};
  static jitter = ${ctx.jitter ? `'${ctx.jitter}'` : 'null'};
  static consistency = '${ctx.consistency}';
  static durability = 'best-effort';
  static failurePolicy = '${ctx.failurePolicy}';
  static l2 = ${ctx.l2};
  static redisRequired = ${ctx.redisRequired};
  static requiresEncryption = ${ctx.requiresEncryption};
  static maxValueBytes = 1024 * 1024;
  static cardinality = Object.freeze({
    bounded: true,
    maximum: 100000,
    variables: Object.freeze(['id']),
  });

  static lock = Object.freeze({
    ttl: '10s',
    wait: '300ms',
    staleIfLocked: true,
  });

  static invalidateOn = Object.freeze([
    '${ctx.id}:updated',
    '${ctx.id}:deleted',
  ]);

  static async load({ app, variables, signal }) {
    signal?.throwIfAborted?.();
    const loader = app.resolve?.('${ctx.id}.cache-loader');
    if (typeof loader !== 'function') {
      throw new Error('${ctx.id}.cache-loader must be registered.');
    }
    return await loader(variables, { signal });
  }
}
`;
}

export function keyTemplate(ctx) {
  return `'use strict';

import { CacheKeyDefinition } from '#cache/studio/index.js';

export default class ${ctx.base}Key extends CacheKeyDefinition {
  static id = '${ctx.id}';
  static template = '${ctx.user ? '{userId}:{id}' : '{id}'}';
  static variables = Object.freeze({
${variables(ctx)}
  });
}
`;
}

export function warmerTemplate(ctx) {
  return `'use strict';

import { CacheWarmerDefinition } from '#cache/studio/index.js';

export default class ${ctx.base}Warmer extends CacheWarmerDefinition {
  static id = '${ctx.id}';
  static cache = '${ctx.id}';
  static concurrency = 8;
  static maxItems = 10000;
  static timeoutMs = 60000;

  static async entries({ app, signal }) {
    signal?.throwIfAborted?.();
    const source = app.resolve?.('${ctx.id}.warmer-source');
    if (typeof source !== 'function') return [];
    return await source({ signal });
  }
}
`;
}

export function observerTemplate(ctx) {
  return `'use strict';

import { CacheObserverDefinition } from '#cache/studio/index.js';

export default class ${ctx.base}Observer extends CacheObserverDefinition {
  static id = '${ctx.id}';
  static events = Object.freeze([
    '${ctx.id}:updated',
    '${ctx.id}:deleted',
  ]);
  static caches = Object.freeze(['${ctx.id}']);
  static afterCommit = true;

  static async handle({ app, event, reason = 'domain-event' }) {
    const payload = event?.payload || event || {};
    const Cache = await app.cacheDefinition?.('${ctx.id}');
    if (!Cache) return { ok: false, reason: 'definition-unavailable' };
    const variables = {
${ctx.tenant ? "      tenantId: payload.tenantId || payload.tenant_id," : ''}
${ctx.user ? "      userId: payload.userId || payload.user_id," : ''}
      id: payload.id || payload.${ctx.variable}Id || payload.${ctx.variable}_id,
    };
    return await app.cacheStudio().definitionOperations.invalidate(
      '${ctx.id}',
      variables,
      { apply: true, allowMutation: true, reason },
    );
  }
}
`;
}

export function policyTemplate(ctx) {
  return `'use strict';

import { CachePolicyDefinition } from '#cache/studio/index.js';

export default class ${ctx.base}Policy extends CachePolicyDefinition {
  static id = '${ctx.id}';
  static decisions = Object.freeze({
    maximumValueBytes: 1024 * 1024,
    maximumCardinality: 100000,
    allowStale: true,
    requirePostCommitInvalidation: true,
    allowSensitiveData: ${ctx.requiresEncryption},
  });
}
`;
}

export function integrationTemplate(ctx) {
  return `'use strict';

import { CacheIntegrationDefinition } from '#cache/studio/index.js';

export default class ${ctx.base}Integration extends CacheIntegrationDefinition {
  static id = '${ctx.id}';
  static owner = 'cache';
  static sourceOfTruth = '${ctx.id}.repository';
  static definitions = Object.freeze(['${ctx.id}']);
  static events = Object.freeze([
    '${ctx.id}:updated',
    '${ctx.id}:deleted',
  ]);
  static transactional = true;
}
`;
}

export function eventTemplate(ctx) {
  return `'use strict';

export default class ${ctx.base}CacheInvalidated {
  static name = 'cache:${ctx.id}:invalidated';
  constructor(payload = {}) {
    this.payload = Object.freeze({ ...payload });
    this.occurredAt = new Date().toISOString();
    Object.freeze(this);
  }
}
`;
}

export function listenerTemplate(ctx) {
  return `'use strict';

export default class Invalidate${ctx.base}Cache {
  static dependencies = ['app'];
  constructor(app) { this.app = app; }
  async handle(event) {
    const observer = this.app.cacheStudio().registry.require('${ctx.id}', 'observer');
    return await observer.target.handle({ app: this.app, event });
  }
}
`;
}

export function storeTemplate(ctx) {
  return `'use strict';

import { CacheStoreDefinition } from '#cache/studio/index.js';

export default class ${ctx.base}Store extends CacheStoreDefinition {
  static id = '${ctx.id}';
  static driver = 'memory';
  static tiered = ${ctx.l2};
  static redisRequired = ${ctx.redisRequired};
  static consistency = '${ctx.consistency}';
  static limits = Object.freeze({
    stdTTL: '${ctx.ttl}',
    maxItems: 100000,
    maxSize: 64 * 1024 * 1024,
    policy: 'lru',
    ttlEngine: 'timing-wheel',
    serialization: Object.freeze({ unsupported: 'throw', checksum: true }),
  });
}
`;
}

export function storyTemplate(ctx, story = 'default') {
  return `'use strict';

export const subject = '${ctx.id}';
export const name = '${story}';

export default Object.freeze({
  subject,
  story: name,
  value: Object.freeze({
    variables: Object.freeze({
${ctx.tenant ? "      tenantId: 'tenant-1'," : ''}
${ctx.user ? "      userId: 'user-1'," : ''}
      id: 'example-1',
    }),
    expected: Object.freeze({
      state: '${story}',
      source: 'synthetic',
    }),
  }),
  faults: Object.freeze({}),
});
`;
}

export function testTemplate(ctx) {
  return `'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import ${ctx.base}Cache from '#app/Cache/Definitions/${ctx.base}Cache.js';

test('${ctx.base} cache definition compiles', () => {
  const definition = ${ctx.base}Cache.describe();
  assert.equal(definition.id, '${ctx.id}');
  assert.equal(definition.store, '${ctx.store}');
});
`;
}


export function presetTemplate(ctx) {
  return `'use strict';

export default Object.freeze({
  id: '${ctx.id}',
  store: '${ctx.store}',
  scope: '${ctx.scope}',
  ttl: '${ctx.ttl}',
  swr: ${ctx.swr ? `'${ctx.swr}'` : 'null'},
  jitter: ${ctx.jitter ? `'${ctx.jitter}'` : 'null'},
  consistency: '${ctx.consistency}',
  failurePolicy: '${ctx.failurePolicy}',
  l2: ${ctx.l2},
});
`;
}

export function systemTemplate(ctx) {
  return `'use strict';

import { CacheIntegrationDefinition } from '#cache/studio/index.js';

export default class ${ctx.base}SystemCache extends CacheIntegrationDefinition {
  static id = '${ctx.id}';
  static owner = 'cache-studio';
  static sourceOfTruth = 'rawnode';
  static definitions = Object.freeze([]);
  static events = Object.freeze([]);
  static transactional = false;
}
`;
}

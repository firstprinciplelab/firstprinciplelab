'use strict';

import { CacheDefinition } from '#cache/studio/index.js';

export default class AuthorizationCache extends CacheDefinition {
  static id = 'authorization';
  static store = 'secure';
  static scope = 'user';
  static namespace = 'authorization:{tenantId}';
  static keyTemplate = '{userId}:{guard}:{policyVersion}';
  static variables = Object.freeze({
    tenantId: Object.freeze({ type: 'string', required: true, maxBytes: 128, sensitive: true }),
    userId: Object.freeze({ type: 'string', required: true, maxBytes: 128, sensitive: true }),
    guard: Object.freeze({ type: 'string', required: true, maxBytes: 32 }),
    policyVersion: Object.freeze({ type: 'string', required: true, maxBytes: 64 }),
  });
  static tags = Object.freeze(['authorization', 'tenant:{tenantId}', 'user:{userId}']);
  static ttl = '2m';
  static swr = null;
  static consistency = 'l2-required';
  static durability = 'l2-required';
  static failurePolicy = 'closed';
  static l2 = true;
  static requiresEncryption = true;
  static sensitive = Object.freeze(['tenantId', 'userId', 'abilities']);
  static invalidateOn = Object.freeze([
    'user:authorization-changed',
    'role:updated',
    'permission:updated',
    'session:revoked',
  ]);
  static cardinality = Object.freeze({ bounded: true, maximum: 5_000_000 });
  static sourceOfTruth = 'auth:gate';

  static async load({ app, variables, signal }) {
    signal?.throwIfAborted?.();
    const gate = app.resolve('gate');
    const abilities = await gate.abilitiesFor(variables.userId, {
      tenantId: variables.tenantId,
      guard: variables.guard,
      signal,
    });
    return Object.freeze({ abilities: Object.freeze([...abilities]), version: variables.policyVersion });
  }
}

'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { PermissionMatcher } from '../../src/access/PermissionMatcher.js';
import { RoleHierarchy } from '../../src/access/RoleHierarchy.js';
import { AccessManager } from '../../src/access/AccessManager.js';
import { AccessDecision } from '../../src/access/AccessDecision.js';

class FakeResolver {
  constructor(map) { this.map = map; }
  async resolve() { return this.map; }
  find(map, ability, effect) {
    const matcher = new PermissionMatcher({ enabled: true });
    const exact = effect === 'deny' ? map.denyExact.get(ability) : map.allowExact.get(ability);
    if (exact) return exact;
    const list = effect === 'deny' ? map.denyWildcards : map.allowWildcards;
    return matcher.firstMatch(list, ability, effect);
  }
}

function map({ allow = [], deny = [] } = {}) {
  return {
    allowExact: new Map(allow.filter((x) => !x.includes('*')).map((name) => [name, { name, effect: 'allow' }])),
    denyExact: new Map(deny.filter((x) => !x.includes('*')).map((name) => [name, { name, effect: 'deny' }])),
    allowWildcards: allow.filter((x) => x.includes('*')).map((name) => ({ name, effect: 'allow' })),
    denyWildcards: deny.filter((x) => x.includes('*')).map((name) => ({ name, effect: 'deny' })),
    allowConditions: [],
    denyConditions: [],
    roleNames: [],
    assignedRoles: [],
  };
}

test('wildcard matcher supports single segment, globstar, braces, and tenant patterns', () => {
  const matcher = new PermissionMatcher({ enabled: true });
  assert.equal(matcher.matches('posts.*', 'posts.create'), true);
  assert.equal(matcher.matches('posts.*', 'posts.comments.create'), false);
  assert.equal(matcher.matches('system.**', 'system.admin.users.delete'), true);
  assert.equal(matcher.matches('posts.{create,update}', 'posts.update'), true);
  assert.equal(matcher.matches('tenant:*:billing.view', 'tenant:acme:billing.view'), true);
});

test('role hierarchy expands inherited roles', () => {
  const hierarchy = new RoleHierarchy({ owner: ['admin'], admin: ['manager', 'editor'], manager: ['editor'] });
  assert.deepEqual(Array.from(hierarchy.expand(['owner'])), ['owner', 'admin', 'manager', 'editor']);
  assert.equal(hierarchy.has(['admin'], 'editor'), true);
});

test('deny overrides allow', async () => {
  const manager = new AccessManager({ defaults: { guard: 'web' }, superAdmin: { enabled: false } }, {
    resolver: new FakeResolver(map({ allow: ['posts.*'], deny: ['posts.delete'] })),
    matcher: new PermissionMatcher({ enabled: true }),
    hierarchy: new RoleHierarchy({}),
    policies: { inspect: async () => null },
    assignments: { rolesForModel: async () => [] },
    metrics: { decision() {}, timing() {}, inc() {} },
    audit: { decision: async () => null },
  });
  const user = { id: 'u1', constructor: { name: 'User' } };
  assert.equal(await manager.can(user, 'posts.create'), true);
  assert.equal(await manager.can(user, 'posts.delete'), false);
});

test('unknown permission denies by default', async () => {
  const manager = new AccessManager({ defaults: { guard: 'web' }, superAdmin: { enabled: false } }, {
    resolver: new FakeResolver(map()),
    matcher: new PermissionMatcher({ enabled: true }),
    hierarchy: new RoleHierarchy({}),
    policies: { inspect: async () => null },
    assignments: { rolesForModel: async () => [] },
    metrics: { decision() {}, timing() {}, inc() {} },
    audit: { decision: async () => null },
  });
  const decision = await manager.inspect({ id: 'u1', constructor: { name: 'User' } }, 'billing.refund');
  assert.equal(decision instanceof AccessDecision, true);
  assert.equal(decision.allowed, false);
  assert.equal(decision.reason, 'unknown_permission');
});

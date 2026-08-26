'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { MicroserviceServiceProvider } from '../../src/microservice/index.js';

class HttpServerServiceProvider {
  static priority = 15;
}

class UnifiedServerServiceProvider {
  static providerId = 'rawnode.unified.server';
  static priority = 90;
  static optionalDependsOn = ['HttpServerServiceProvider'];
  static after = UnifiedServerServiceProvider.optionalDependsOn;
}

class SecurityServiceProvider {
  static priority = 110;
  static optionalDependsOn = ['UnifiedServerServiceProvider'];
}

function providerId(provider) {
  return provider.providerId || provider.id || provider.name;
}

function orderedProviders(providers) {
  const definitions = providers.map((provider, index) => ({
    provider,
    id: providerId(provider),
    name: provider.name,
    priority: Number(provider.priority || 0),
    index,
    dependsOn: [...(provider.dependsOn || [])],
    optionalDependsOn: [...(provider.optionalDependsOn || [])],
    after: [...(provider.after || [])],
    before: [...(provider.before || [])],
  }));
  const lookup = new Map();
  for (const definition of definitions) {
    lookup.set(definition.id, definition);
    lookup.set(definition.name, definition);
    lookup.set(definition.provider, definition);
  }
  const resolve = (reference) => lookup.get(reference)
    || lookup.get(typeof reference === 'function' ? providerId(reference) : reference)
    || null;
  const outgoing = new Map(definitions.map((definition) => [definition, new Set()]));
  const indegree = new Map(definitions.map((definition) => [definition, 0]));
  const edge = (from, to) => {
    if (!from || !to || from === to || outgoing.get(from).has(to)) return;
    outgoing.get(from).add(to);
    indegree.set(to, indegree.get(to) + 1);
  };
  for (const definition of definitions) {
    for (const reference of definition.dependsOn) edge(resolve(reference), definition);
    for (const reference of definition.optionalDependsOn) edge(resolve(reference), definition);
    for (const reference of definition.after) edge(resolve(reference), definition);
    for (const reference of definition.before) edge(definition, resolve(reference));
  }
  const ready = definitions
    .filter((definition) => indegree.get(definition) === 0)
    .sort((left, right) => left.priority - right.priority || left.index - right.index);
  const ordered = [];
  while (ready.length) {
    const current = ready.shift();
    ordered.push(current);
    for (const target of outgoing.get(current)) {
      const next = indegree.get(target) - 1;
      indegree.set(target, next);
      if (next === 0) {
        ready.push(target);
        ready.sort((left, right) => left.priority - right.priority || left.index - right.index);
      }
    }
  }
  return {
    cyclic: ordered.length !== definitions.length,
    order: ordered.map((definition) => definition.id),
  };
}

test('microservice provider graph remains acyclic across HTTP, Unified, and Security', () => {
  const result = orderedProviders([
    HttpServerServiceProvider,
    UnifiedServerServiceProvider,
    SecurityServiceProvider,
    MicroserviceServiceProvider,
  ]);

  assert.equal(result.cyclic, false);
  assert.ok(result.order.indexOf('rawnode.microservice.fabric') < result.order.indexOf('HttpServerServiceProvider'));
  assert.ok(result.order.indexOf('HttpServerServiceProvider') < result.order.indexOf('rawnode.unified.server'));
  assert.ok(result.order.indexOf('rawnode.unified.server') < result.order.indexOf('SecurityServiceProvider'));
  assert.equal(MicroserviceServiceProvider.optionalDependsOn.includes('SecurityServiceProvider'), false);
  assert.equal(MicroserviceServiceProvider.optionalIntegrations.includes('SecurityServiceProvider'), true);
});

test('the v1.0.0 Security ordering edge reproduces the reported cycle', () => {
  class LegacyMicroserviceServiceProvider extends MicroserviceServiceProvider {
    static providerId = 'rawnode.microservice.fabric.legacy-cycle-probe';
    static optionalDependsOn = [
      ...MicroserviceServiceProvider.optionalDependsOn,
      'SecurityServiceProvider',
    ];
    static after = LegacyMicroserviceServiceProvider.optionalDependsOn;
  }

  const result = orderedProviders([
    HttpServerServiceProvider,
    UnifiedServerServiceProvider,
    SecurityServiceProvider,
    LegacyMicroserviceServiceProvider,
  ]);

  assert.equal(result.cyclic, true);
});

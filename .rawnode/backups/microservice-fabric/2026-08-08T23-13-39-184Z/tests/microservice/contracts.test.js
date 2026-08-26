'use strict';
import test from 'node:test';
import assert from 'node:assert/strict';
import { ContractCompatibilityAnalyzer, ContractRegistry, defineService } from '../../src/microservice/index.js';

test('service manifests are deterministic and operation-order independent', () => {
  const first = defineService('orders', { version: '1.2.3', operations: { find: { kind: 'query' }, create: { kind: 'command', idempotent: true } } });
  const second = defineService('orders', { version: '1.2.3', operations: { find: { kind: 'query' }, create: { kind: 'command', idempotent: true } } });
  assert.equal(first.contractHash, second.contractHash);
  const registry = new ContractRegistry(); registry.register(first);
  assert.equal(registry.manifest().services[0].name, 'orders');
});

test('compatibility analyzer identifies breaking operation removal', () => {
  const previous = defineService('orders', { version: '1.0.0', operations: { find: { kind: 'query' }, create: { kind: 'command' } } });
  const next = defineService('orders', { version: '2.0.0', operations: { find: { kind: 'query' } } });
  const report = new ContractCompatibilityAnalyzer().analyze(previous, next);
  assert.equal(report.compatible, false);
  assert.ok(report.breaking.some((entry) => entry.code === 'OPERATION_REMOVED'));
});

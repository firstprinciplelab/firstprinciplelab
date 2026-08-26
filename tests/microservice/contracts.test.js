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

test('compatibility analyzer protects delivery, authorization, schema, and error contracts', () => {
  const previous = defineService('payments', {
    version: '1.4.0',
    operations: {
      authorize: {
        kind: 'command',
        version: '1.1.0',
        idempotent: true,
        delivery: 'request-ack',
        authorization: { permission: 'payments.authorize', tenantRequired: true },
        input: {
          type: 'object',
          required: ['amount'],
          properties: { amount: { type: 'number' }, currency: { type: 'string', enum: ['USD', 'EUR'] } },
        },
        output: {
          type: 'object',
          required: ['authorizationId'],
          properties: { authorizationId: { type: 'string' }, status: { type: 'string' } },
        },
        errors: [{ code: 'PAYMENT_DECLINED', status: 422 }],
      },
    },
  });
  const next = defineService('payments', {
    version: '1.5.0',
    operations: {
      authorize: {
        kind: 'command',
        version: '1.2.0',
        idempotent: true,
        delivery: 'best-effort',
        authorization: { tenantRequired: false },
        input: {
          type: 'object',
          required: ['amount', 'merchantId'],
          properties: { amount: { type: 'string' }, merchantId: { type: 'string' }, currency: { type: 'string', enum: ['USD'] } },
        },
        output: {
          type: 'object',
          properties: { status: { type: 'string' } },
        },
        errors: [],
      },
    },
  });

  const report = new ContractCompatibilityAnalyzer().analyze(previous, next, { policy: 'major' });
  const codes = new Set(report.breaking.map((entry) => entry.code));
  for (const code of [
    'OPERATION_DELIVERY_CHANGED',
    'OPERATION_PERMISSION_REMOVED',
    'OPERATION_TENANT_REQUIREMENT_REMOVED',
    'OPERATION_INPUT_REQUIRED_FIELD_ADDED',
    'OPERATION_INPUT_TYPE_CHANGED',
    'OPERATION_INPUT_ENUM_NARROWED',
    'OPERATION_OUTPUT_REQUIRED_FIELD_REMOVED',
    'OPERATION_OUTPUT_PROPERTY_REMOVED',
    'OPERATION_ERROR_REMOVED',
  ]) assert.ok(codes.has(code), `expected compatibility issue ${code}`);
  assert.equal(report.compatible, false);
});

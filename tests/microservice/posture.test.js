'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  MicroserviceConfiguration,
  MicroserviceManager,
} from '../../src/microservice/index.js';

test('production profile declares distributed control-plane requirements', () => {
  const config = new MicroserviceConfiguration({
    profile: 'production',
    security: {
      enabled: true,
      requireSignatures: true,
      key: 'a'.repeat(32),
    },
  });
  assert.equal(config.profile.requireDistributedRegistry, true);
  assert.equal(config.profile.requireDurableInbox, true);
  assert.equal(config.profile.requireDurableIdempotency, true);
  assert.equal(config.profile.requireDurableWorkflowStore, true);
  assert.equal(config.profile.requireDurableDeadLetters, true);
});

test('production manager rejects process-local discovery', () => {
  assert.throws(
    () => new MicroserviceManager({
      configuration: {
        profile: 'production',
        definitionFiles: [],
        security: {
          enabled: true,
          requireSignatures: true,
          key: 'b'.repeat(32),
        },
        discovery: { driver: 'memory' },
        idempotency: { driver: 'memory' },
        inbox: { driver: 'memory' },
        workflows: { driver: 'memory' },
        deadLetters: { driver: 'memory' },
      },
    }),
    { code: 'MICROSERVICE_DISTRIBUTED_REGISTRY_REQUIRED' },
  );
});

'use strict';

import assert from 'node:assert/strict';
import test from 'node:test';
import RawNodeServiceResolver from '../../app/Identity/Commissioning/RawNodeServiceResolver.js';

test('resolver finds direct RawNode application accessors', async () => {
  const database = { collection() {} };
  const hash = { verify() {} };
  const app = {
    db() { return database; },
    hash() { return hash; },
  };

  const resolver = new RawNodeServiceResolver();
  const dbBinding = await resolver.resolve({ app }, 'database', { required: true });
  const hashBinding = await resolver.resolve({ app }, 'hash', { required: true });

  assert.equal(dbBinding.service, database);
  assert.equal(hashBinding.service, hash);
});

test('resolver finds services through a container', async () => {
  const access = { authorize() {} };
  const app = {
    container: {
      make(name) {
        return name === 'access' ? access : undefined;
      },
    },
  };

  const resolver = new RawNodeServiceResolver();
  const binding = await resolver.resolve({ app }, 'access', { required: true });

  assert.equal(binding.service, access);
  assert.equal(binding.source, 'make');
});

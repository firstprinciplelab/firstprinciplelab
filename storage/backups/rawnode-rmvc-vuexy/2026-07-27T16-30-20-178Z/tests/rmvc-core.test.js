'use strict';

// Run this file after installing the example into the RawNode project root:
//   node --test tests/rmvc-core.test.js

import test from 'node:test';
import assert from 'node:assert/strict';

import {
  Controller,
  Model,
  RadixRouter,
  createStore,
} from '../resources/assets/js/reactive/core/mvc.js';

test('RadixRouter preserves static precedence and named URL generation', async () => {
  const router = new RadixRouter({ duplicate: 'error' });
  router.add('GET', '/users/settings', () => 'settings', { name: 'users.settings' });
  router.add('GET', '/users/:id(\\d+)', () => 'user', { name: 'users.show' });

  const settings = await router.lookup('GET', '/users/settings');
  const user = await router.lookup('GET', '/users/42');

  assert.equal(settings.handler(), 'settings');
  assert.equal(user.handler(), 'user');
  assert.equal(user.params.id, '42');
  assert.equal(router.url('users.show', { id: 42 }), '/users/42');
});

test('Store transaction restores the previous snapshot after failure', async () => {
  const store = createStore({
    profile: 'enterprise',
    defaults: { theme: 'light' },
    app: { persist: false, broadcast: false },
    models: { persist: false, broadcast: false },
    vault: false,
  });

  await assert.rejects(store.transaction(async () => {
    store.set('theme', 'dark');
    store.set('density', 'compact');
    throw new Error('rollback');
  }));

  assert.equal(store.get('theme'), 'light');
  assert.equal(store.has('density'), false);
  await store.close();
});

test('Model deduplicates concurrent reads and preserves identity', async () => {
  const store = createStore({
    profile: 'enterprise',
    app: { persist: false, broadcast: false },
    models: { persist: false, broadcast: false },
    vault: false,
  });

  class Project extends Model {
    static endpoint = '/api/projects';
    static routeKeyName = 'slug';
  }

  let requests = 0;
  Project.useStore(store).identity({ enabled: true, maxItems: 100 });
  Project.useFetcher(async () => {
    requests++;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { data: { id: '1', slug: 'rawnode', name: 'RawNode' } };
  });

  const [left, right] = await Promise.all([
    Project.find('rawnode'),
    Project.find('rawnode'),
  ]);

  assert.equal(requests, 1);
  assert.equal(left, right);
  assert.equal(left.name, 'RawNode');

  await Project.close();
  await store.close();
});

test('Controller action cleanup is idempotent', async () => {
  let cleanupCalls = 0;

  class DemoController extends Controller {
    async index(ctx) {
      ctx.onCleanup(() => { cleanupCalls++; });
    }
  }

  const controller = new DemoController({
    store: createStore({
      app: { persist: false, broadcast: false },
      models: { persist: false, broadcast: false },
      vault: false,
    }),
  });

  const response = {
    locals: {},
    json() {},
  };

  const cleanup = await controller.index(
    new Request('http://rawnode.local/demo'),
    response,
  );

  await cleanup();
  await cleanup();

  assert.equal(cleanupCalls, 1);
  await controller.store.close();
  await controller.close();
});

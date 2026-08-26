'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { createFaker, FakerSafetyError, field } from '../src/index.js';

test('custom generators receive rich context and can be listed/unregistered', () => {
  const faker = createFaker({ seed: 'custom' });
  try {
    faker.extend('tenant.invoice', ({ faker: instance, tenant }, prefix) => `${prefix}-${tenant || 'global'}-${instance.random.string(6)}`, {
      description: 'Tenant invoice id',
      tags: ['billing'],
    });
    const scoped = faker.scope('acme');
    // clone copies extensions
    const value = scoped.custom.generate('tenant.invoice', 'INV');
    assert.match(value, /^INV-acme-/);
    assert.equal(scoped.custom.list()[0].description, 'Tenant invoice id');
    assert.equal(scoped.custom.unregister('tenant.invoice'), true);
    assert.equal(scoped.custom.has('tenant.invoice'), false);
    scoped.close();
  } finally { faker.close(); }
});

test('sensitive custom generators require explicit opt-in', () => {
  const faker = createFaker({ seed: 'safety' });
  try {
    faker.custom.register('sensitive.demo', () => 'synthetic-secret', { sensitive: true });
    assert.throws(() => faker.custom.generate('sensitive.demo'), FakerSafetyError);
    const enabled = faker.allowSensitive();
    assert.equal(enabled.custom.generate('sensitive.demo'), 'synthetic-secret');
    enabled.close();
  } finally { faker.close(); }
});

test('locale fallback and tenant-scoped overlays work', () => {
  const faker = createFaker({ seed: 'locale', locale: 'es-MX' });
  try {
    assert.ok(['Carlos', 'Maria', 'Jose', 'Ana', 'Luis'].includes(faker.name.firstName()));
    faker.extendLocale('es', { names: { firstNames: ['Empresa'] } }, { namespace: 'acme' });
    const scoped = faker.scope('acme', { locale: 'es' });
    assert.equal(scoped.name.firstName(), 'Empresa');
    assert.notEqual(faker.name.firstName(), 'Empresa');
    scoped.close();
  } finally { faker.close(); }
});

test('clone and fork preserve custom generators, domains, schemas, factories, and scenarios', async () => {
  const base = createFaker({ seed: 'copy-registries' });

  base.extend('tenant.code', ({ faker }) => `T-${faker.random.string(6)}`);
  base.registerDomain('support', (instance) => ({ ticket: () => `S-${instance.random.string(8)}` }));
  base.schema.define('TenantRecord', { id: field.uuid(), code: field.string(({ faker }) => faker.custom.generate('tenant.code')) });
  base.factory.define('TenantRecord', ({ faker }) => ({ id: faker.uuid(), ticket: faker.support.ticket() }));
  base.scenario.register('tenant.bootstrap', ({ faker }) => ({ code: faker.custom.generate('tenant.code') }));

  for (const child of [base.clone({ seed: 'clone' }), base.fork('worker')]) {
    assert.equal(child.custom.has('tenant.code'), true);
    assert.equal(typeof child.support.ticket(), 'string');
    assert.equal(child.schema.has('TenantRecord'), true);
    assert.equal(child.factory.has('TenantRecord'), true);
    assert.equal(child.scenario.has('tenant.bootstrap'), true);
    assert.equal(typeof (await child.scenario.run('tenant.bootstrap')).code, 'string');
    child.close();
  }

  base.close();
});

test('event compatibility facade uses bounded explicit replay', () => {
  const faker = createFaker({
    seed: 'event-facade',
    events: { historyAllow: ['tenant:**'], historyLimit: 2, maxHistoryEvents: 2 },
  });

  faker.publish('tenant:one', { value: 1 });
  faker.publish('tenant:one', { value: 2 });
  faker.publish('tenant:one', { value: 3 });

  const replayed = [];
  const off = faker.subscribe('tenant:one', (value) => replayed.push(value.value), { replay: true });
  faker.publish('tenant:one', { value: 4 });
  off();

  assert.deepEqual(replayed, [2, 3, 4]);
  assert.equal(faker.events.stats().historyEntries <= 2, true);
  faker.close();
});

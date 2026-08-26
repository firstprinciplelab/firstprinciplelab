'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import CreateSessionsCollection from '../../database/migrations/20260626000000_create_sessions_collection.js';
import UpgradeSessionsEnterprise from '../../database/migrations/20260727000000_upgrade_sessions_enterprise.js';
import CreateSessionRegistryCollection from '../../database/migrations/20260727000100_create_session_registry_collection.js';
import CreateSessionRevocationEpochsCollection from '../../database/migrations/20260727000200_create_session_revocation_epochs_collection.js';

function fakeSchema() {
  const calls = [];
  const collection = { index(specification, options = {}) { calls.push(['index', specification, options]); } };
  return {
    calls,
    async create(name, callback) { calls.push(['create', name]); callback(collection); },
    async ensureCollection(name) { calls.push(['ensureCollection', name]); },
    async table(name, callback, options = {}) { calls.push(['table', name, options]); callback(collection); },
    async drop(name) { calls.push(['drop', name]); },
    async dropIndexIfExists(collectionName, indexName) { calls.push(['dropIndexIfExists', collectionName, indexName]); },
  };
}

test('fresh session migration accepts an injected Schema service', async () => {
  const Schema = fakeSchema();
  const migration = new CreateSessionsCollection(Schema);
  await migration.up();
  assert.ok(Schema.calls.some((call) => call[0] === 'create' && call[1] === 'sessions'));
  assert.ok(Schema.calls.some((call) => call[0] === 'index' && call[2]?.name === 'sessions_idle_expiry'));
  await migration.down();
  assert.ok(Schema.calls.some((call) => call[0] === 'drop' && call[1] === 'sessions'));
});

test('enterprise migrations remain additive and injectable', async () => {
  for (const Migration of [UpgradeSessionsEnterprise, CreateSessionRegistryCollection, CreateSessionRevocationEpochsCollection]) {
    const Schema = fakeSchema();
    const migration = new Migration(Schema);
    await migration.up();
    assert.ok(Schema.calls.some((call) => call[0] === 'ensureCollection'));
    assert.ok(Schema.calls.some((call) => call[0] === 'index'));
    await migration.down();
  }
});

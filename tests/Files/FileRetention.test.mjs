import test from 'node:test';
import assert from 'node:assert/strict';
import FileRetentionService from '../../app/Files/Services/FileRetentionService.js';

test('retention service enters RETAINED before deletion', async () => {
  const transitions = [];
  let version = { id: 'version-1', state: 'REVOKED', storageKey: 'key-1' };
  const service = new FileRetentionService({
    repository: {
      getVersion: async () => version,
      getAsset: async () => ({ id: 'asset-1', version: 1, scopeId: 'eng-1' }),
      updateAsset: async () => true,
      appendAudit: async () => true,
    },
    store: { delete: async () => true, deleteQuarantine: async () => true },
    workflow: {
      transition: async (_id, transition) => {
        transitions.push(transition);
        version = { ...version, state: transition === 'retain' ? 'RETAINED' : 'DELETED' };
        return { transition };
      },
    },
  });
  await service.apply({
    asset: { id: 'asset-1' }, version,
  }, { id: 'operator', organizationId: 'fpl-main' }, 'Retention period expired under approved policy.');
  assert.deepEqual(transitions, ['retain', 'delete']);
});

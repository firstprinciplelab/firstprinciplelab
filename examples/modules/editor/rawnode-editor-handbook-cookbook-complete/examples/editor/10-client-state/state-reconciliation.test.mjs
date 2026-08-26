'use strict';

import test from 'node:test';
import assert from 'node:assert/strict';
import { RawEditorState, setTitleOperation, updateBlockOperation } from 'rawnode/editor/client';

const base = {
  id: 'state-doc',
  type: 'document',
  schemaVersion: 1,
  version: 0,
  title: 'Base',
  status: 'draft',
  tenantId: null,
  workspaceId: null,
  meta: {},
  blocks: [{ id: 'p', type: 'paragraph', children: [{ text: 'Before' }] }],
  createdAt: '2026-07-31T00:00:00.000Z',
  updatedAt: '2026-07-31T00:00:00.000Z',
};

test('RawEditorState reconciles optimistic, acknowledged, retryable-rejected, discarded, and remote operations', () => {
  const state = new RawEditorState(base);
  let emissions = 0;
  const unsubscribe = state.subscribe(() => { emissions += 1; });

  const title = { ...setTitleOperation(state.get(), 'Optimistic title'), id: 'state-title' };
  state.enqueue(title);
  assert.equal(state.get().title, 'Optimistic title');
  state.markSending(title.id);
  state.acknowledge(title.id, { document: { ...base, title: 'Optimistic title', version: 1 }, version: 1 });
  assert.equal(state.serverVersion(), 1);

  const update = { ...updateBlockOperation(state.get(), 'p', { children: [{ text: 'Pending' }] }), id: 'state-update' };
  state.enqueue(update);
  const rejected = state.reject(update.id, Object.assign(new Error('Rejected'), { code: 'EDITOR_FORBIDDEN' }));
  assert.equal(rejected.status, 'queued');
  assert.equal(state.pendingOperations().length, 1);
  assert.equal(state.snapshot().status.error.code, 'EDITOR_FORBIDDEN');
  state.discard(update.id);
  assert.equal(state.pendingOperations().length, 0);

  state.applyRemote({ id: 'remote-title', type: 'set_title', baseVersion: 1, title: 'Remote' }, 2);
  assert.equal(state.get().title, 'Remote');
  assert.equal(state.hasSeen('remote-title'), true);
  assert.ok(emissions >= 5);
  unsubscribe();
});

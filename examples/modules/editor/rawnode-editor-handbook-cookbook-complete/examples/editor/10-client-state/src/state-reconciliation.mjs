'use strict';

import {
  RawEditorState,
  setTitleOperation,
  updateBlockOperation,
} from 'rawnode/editor/client';
import { pathToFileURL } from 'node:url';

export function reconcileState() {
  const base = {
    id: 'state-doc', type: 'document', schemaVersion: 1, version: 0,
    title: 'Base', status: 'draft', tenantId: null, workspaceId: null,
    meta: {}, blocks: [{ id: 'p', type: 'paragraph', children: [{ text: 'Before' }] }],
    createdAt: '2026-07-31T00:00:00.000Z', updatedAt: '2026-07-31T00:00:00.000Z',
  };
  const state = new RawEditorState(base);
  const title = { ...setTitleOperation(state.get(), 'Optimistic title'), id: 'state-title' };
  state.enqueue(title);
  state.markSending(title.id);
  state.acknowledge(title.id, { document: { ...base, title: 'Optimistic title', version: 1 }, version: 1 });
  const update = { ...updateBlockOperation(state.get(), 'p', { children: [{ text: 'Pending' }] }), id: 'state-update' };
  state.enqueue(update);
  return state.snapshot();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.stdout.write(`${JSON.stringify(reconcileState(), null, 2)}\n`);
}
